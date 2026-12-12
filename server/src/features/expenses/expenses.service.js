import { pool, withTransaction } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';
import { assertSplitsMatchTotal } from '../../utils/money.js';
import { listActiveMembers } from '../groups/groups.repository.js';
import { requireActiveMember } from '../groups/groups.service.js';
import {
  findExpenseByIdempotencyKey,
  insertExpenseIfNew,
  insertExpenseLedgerEntry,
  insertExpenseSplit,
  listExpensesByGroup,
  listSplitsForExpenseIds,
} from './expenses.repository.js';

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

  // Verify payer and all split members are currently active members (left_at IS NULL)
  const activeMembers = await listActiveMembers(groupId, db);
  const activeSet = new Set(activeMembers.map((m) => String(m.id)));

  if (!activeSet.has(String(paidByMemberId))) {
    throw new AppError('Payer must be an active group member', 400, 'INVALID_MEMBER');
  }
  for (const s of splits) {
    if (!activeSet.has(String(s.memberId))) {
      throw new AppError('All split participants must be active group members', 400, 'INVALID_MEMBER');
    }
  }

  return withTransaction(async (tx) => {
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

    const savedSplits = [];
    for (const s of splits) {
      const row = await insertExpenseSplit(
        {
          expenseId: inserted.id,
          groupId,
          memberId: s.memberId,
          sharePaise: s.sharePaise,
        },
        tx
      );
      savedSplits.push(row);
    }

    // Write balanced ledger entries: +total for payer, -share for each non-zero split
    await insertExpenseLedgerEntry(
      {
        groupId,
        memberId: paidByMemberId,
        amountPaise: totalPaise,
        entryType: 'EXPENSE_PAID',
        expenseId: inserted.id,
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
            expenseId: inserted.id,
          },
          tx
        );
      }
    }

    return { expense: { ...inserted, splits: savedSplits }, created: true };
  }, db);
}
