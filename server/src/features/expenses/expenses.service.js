import { pool, withTransaction } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';
import { assertSplitsMatchTotal } from '../../utils/money.js';
import { listActiveMembers, lockGroupForUpdate } from '../groups/groups.repository.js';
import { requireActiveMember } from '../groups/groups.service.js';
import {
  findExpenseById,
  findExpenseByIdempotencyKey,
  insertExpenseIfNew,
  insertExpenseLedgerEntry,
  insertExpenseSplit,
  listExpensesByGroup,
  listOriginalLedgerEntriesForExpense,
  listSplitsForExpenseIds,
  markExpenseVoided,
} from './expenses.repository.js';

function assertExpenseId(rawId) {
  if (!/^\d+$/.test(String(rawId))) {
    throw new AppError('Invalid expense ID', 400, 'VALIDATION_ERROR');
  }
  return rawId;
}

function assertExpenseEditableBy(membership, expense) {
  const isAdmin = membership.role === 'admin';
  const isCreator = String(expense.created_by_member_id) === String(membership.id);
  if (!isAdmin && !isCreator) {
    throw new AppError('Only the group admin or expense creator can modify this expense', 403, 'FORBIDDEN');
  }
}

function assertActiveParticipants(activeSet, paidByMemberId, splits, label = 'expense') {
  if (!activeSet.has(String(paidByMemberId))) {
    throw new AppError(
      `Cannot modify ${label}: payer is not an active group member`,
      409,
      'REMOVED_MEMBER_IN_EXPENSE'
    );
  }
  for (const s of splits) {
    const mId = s.memberId ?? s.member_id;
    if (!activeSet.has(String(mId))) {
      throw new AppError(
        `Cannot modify ${label}: a participant was removed from the group`,
        409,
        'REMOVED_MEMBER_IN_EXPENSE'
      );
    }
  }
}

async function voidExpenseWithReversals(tx, { groupId, expenseId, voidedByMemberId }) {
  const voided = await markExpenseVoided({ groupId, expenseId, voidedByMemberId }, tx);
  if (!voided) return null;

  const originals = await listOriginalLedgerEntriesForExpense(expenseId, tx);
  for (const orig of originals) {
    await insertExpenseLedgerEntry(
      {
        groupId,
        memberId: orig.member_id,
        amountPaise: -Number(orig.amount_paise),
        entryType: 'REVERSAL',
        expenseId,
        reversedEntryId: orig.id,
      },
      tx
    );
  }
  return voided;
}

async function writeExpenseSplitsAndLedger(tx, { groupId, expenseId, paidByMemberId, totalPaise, splits }) {
  const savedSplits = [];
  for (const s of splits) {
    const row = await insertExpenseSplit(
      {
        expenseId,
        groupId,
        memberId: s.memberId,
        sharePaise: s.sharePaise,
      },
      tx
    );
    savedSplits.push(row);
  }

  await insertExpenseLedgerEntry(
    {
      groupId,
      memberId: paidByMemberId,
      amountPaise: totalPaise,
      entryType: 'EXPENSE_PAID',
      expenseId,
    },
    tx
  );

  for (const s of splits) {
    if (s.sharePaise > 0) {
      await insertExpenseLedgerEntry(
        {
          groupId,
          memberId: s.memberId,
          amountPaise: -s.sharePaise,
          entryType: 'EXPENSE_SHARE',
          expenseId,
        },
        tx
      );
    }
  }

  return savedSplits;
}

export async function getGroupExpenses({ groupId, userId }, db = pool) {
  await requireActiveMember(groupId, userId, db);
  const expenses = await listExpensesByGroup(groupId, db);
  const splits = await listSplitsForExpenseIds(
    expenses.map((e) => e.id),
    db
  );

  const splitsByExpense = new Map();
  for (const s of splits) {
    const key = String(s.expense_id);
    if (!splitsByExpense.has(key)) splitsByExpense.set(key, []);
    splitsByExpense.get(key).push(s);
  }

  return expenses.map((e) => ({
    ...e,
    splits: splitsByExpense.get(String(e.id)) || [],
  }));
}

export async function createExpense(
  { groupId, userId, description, totalPaise, paidByMemberId, splits, idempotencyKey },
  db = pool
) {
  const requesterMembership = await requireActiveMember(groupId, userId, db);

  if (!description || typeof description !== 'string' || !description.trim()) {
    throw new AppError('Description is required', 400, 'VALIDATION_ERROR');
  }
  if (!idempotencyKey || typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
    throw new AppError('idempotencyKey is required', 400, 'VALIDATION_ERROR');
  }

  assertSplitsMatchTotal(totalPaise, splits);

  return withTransaction(async (tx) => {
    await lockGroupForUpdate(groupId, tx);

    const activeMembers = await listActiveMembers(groupId, tx);
    const activeSet = new Set(activeMembers.map((m) => String(m.id)));

    if (!activeSet.has(String(paidByMemberId))) {
      throw new AppError('Payer must be an active group member', 400, 'INVALID_MEMBER');
    }
    for (const s of splits) {
      if (!activeSet.has(String(s.memberId))) {
        throw new AppError('All split participants must be active group members', 400, 'INVALID_MEMBER');
      }
    }

    const inserted = await insertExpenseIfNew(
      {
        groupId,
        paidByMemberId,
        createdByMemberId: requesterMembership.id,
        description: description.trim(),
        totalPaise,
        idempotencyKey: idempotencyKey.trim(),
      },
      tx
    );

    if (!inserted) {
      const existing = await findExpenseByIdempotencyKey(groupId, idempotencyKey.trim(), tx);
      const existingSplits = await listSplitsForExpenseIds([existing.id], tx);
      return { expense: { ...existing, splits: existingSplits }, created: false };
    }

    const savedSplits = await writeExpenseSplitsAndLedger(tx, {
      groupId,
      expenseId: inserted.id,
      paidByMemberId,
      totalPaise,
      splits,
    });

    return { expense: { ...inserted, splits: savedSplits }, created: true };
  }, db);
}

export async function deleteExpense({ groupId, expenseId, userId }, db = pool) {
  const validExpenseId = assertExpenseId(expenseId);

  return withTransaction(async (tx) => {
    await lockGroupForUpdate(groupId, tx);
    const requesterMembership = await requireActiveMember(groupId, userId, tx);

    const expense = await findExpenseById(groupId, validExpenseId, tx);
    if (!expense) {
      throw new AppError('Expense not found', 404, 'NOT_FOUND');
    }

    assertExpenseEditableBy(requesterMembership, expense);

    // Voiding twice must change nothing
    if (expense.voided_at !== null) {
      return { expense, voided: false };
    }

    const activeMembers = await listActiveMembers(groupId, tx);
    const activeSet = new Set(activeMembers.map((m) => String(m.id)));
    const oldSplits = await listSplitsForExpenseIds([expense.id], tx);
    assertActiveParticipants(activeSet, expense.paid_by_member_id, oldSplits, 'expense');

    const voided = await voidExpenseWithReversals(tx, {
      groupId,
      expenseId: expense.id,
      voidedByMemberId: requesterMembership.id,
    });

    return { expense: voided, voided: true };
  }, db);
}

export async function editExpense(
  { groupId, expenseId, userId, description, totalPaise, paidByMemberId, splits, idempotencyKey },
  db = pool
) {
  const validExpenseId = assertExpenseId(expenseId);

  if (!description || typeof description !== 'string' || !description.trim()) {
    throw new AppError('Description is required', 400, 'VALIDATION_ERROR');
  }
  if (!idempotencyKey || typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
    throw new AppError('idempotencyKey is required', 400, 'VALIDATION_ERROR');
  }

  assertSplitsMatchTotal(totalPaise, splits);

  return withTransaction(async (tx) => {
    await lockGroupForUpdate(groupId, tx);
    const requesterMembership = await requireActiveMember(groupId, userId, tx);

    // Submitting an edit twice with the same idempotencyKey must change nothing
    const existingByKey = await findExpenseByIdempotencyKey(groupId, idempotencyKey.trim(), tx);
    if (existingByKey) {
      const existingSplits = await listSplitsForExpenseIds([existingByKey.id], tx);
      return { expense: { ...existingByKey, splits: existingSplits }, updated: false };
    }

    const oldExpense = await findExpenseById(groupId, validExpenseId, tx);
    if (!oldExpense) {
      throw new AppError('Expense not found', 404, 'NOT_FOUND');
    }
    if (oldExpense.voided_at !== null) {
      throw new AppError('Cannot edit a deleted expense', 409, 'ALREADY_VOIDED');
    }

    assertExpenseEditableBy(requesterMembership, oldExpense);

    const activeMembers = await listActiveMembers(groupId, tx);
    const activeSet = new Set(activeMembers.map((m) => String(m.id)));
    const oldSplits = await listSplitsForExpenseIds([oldExpense.id], tx);

    // Block if either the old expense or the new values include a removed member
    assertActiveParticipants(activeSet, oldExpense.paid_by_member_id, oldSplits, 'expense');
    assertActiveParticipants(activeSet, paidByMemberId, splits, 'expense');

    await voidExpenseWithReversals(tx, {
      groupId,
      expenseId: oldExpense.id,
      voidedByMemberId: requesterMembership.id,
    });

    const newExpense = await insertExpenseIfNew(
      {
        groupId,
        paidByMemberId,
        createdByMemberId: oldExpense.created_by_member_id,
        description: description.trim(),
        totalPaise,
        idempotencyKey: idempotencyKey.trim(),
        createdAt: oldExpense.created_at,
      },
      tx
    );

    const savedSplits = await writeExpenseSplitsAndLedger(tx, {
      groupId,
      expenseId: newExpense.id,
      paidByMemberId,
      totalPaise,
      splits,
    });

    return { expense: { ...newExpense, splits: savedSplits }, updated: true };
  }, db);
}
