import { pool } from '../../db/pool.js';

export async function insertExpenseIfNew(
  { groupId, paidByMemberId, createdByMemberId, description, totalPaise, idempotencyKey, createdAt = null },
  db = pool
) {
  const { rows } = await db.query(
    `INSERT INTO expenses (
       group_id, paid_by_member_id, created_by_member_id, description, total_paise, idempotency_key, created_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, now()))
     ON CONFLICT (group_id, idempotency_key) DO NOTHING
     RETURNING id, group_id, paid_by_member_id, created_by_member_id,
               description, total_paise, idempotency_key, voided_at, created_at`,
    [groupId, paidByMemberId, createdByMemberId, description, totalPaise, idempotencyKey, createdAt]
  );
  return rows[0] || null;
}

export async function findExpenseById(groupId, expenseId, db = pool) {
  const { rows } = await db.query(
    `SELECT id, group_id, paid_by_member_id, created_by_member_id,
            description, total_paise, idempotency_key, voided_at, voided_by_member_id, created_at
     FROM expenses
     WHERE group_id = $1 AND id = $2`,
    [groupId, expenseId]
  );
  return rows[0] || null;
}

export async function findExpenseByIdempotencyKey(groupId, idempotencyKey, db = pool) {
  const { rows } = await db.query(
    `SELECT id, group_id, paid_by_member_id, created_by_member_id,
            description, total_paise, idempotency_key, voided_at, created_at
     FROM expenses
     WHERE group_id = $1 AND idempotency_key = $2`,
    [groupId, idempotencyKey]
  );
  return rows[0] || null;
}

export async function markExpenseVoided({ groupId, expenseId, voidedByMemberId }, db = pool) {
  const { rows } = await db.query(
    `UPDATE expenses
     SET voided_at = now(), voided_by_member_id = $3
     WHERE group_id = $1 AND id = $2 AND voided_at IS NULL
     RETURNING id, group_id, paid_by_member_id, created_by_member_id,
               description, total_paise, idempotency_key, voided_at, voided_by_member_id, created_at`,
    [groupId, expenseId, voidedByMemberId]
  );
  return rows[0] || null;
}

export async function insertExpenseSplit({ expenseId, groupId, memberId, sharePaise }, db = pool) {
  const { rows } = await db.query(
    `INSERT INTO expense_splits (expense_id, group_id, member_id, share_paise)
     VALUES ($1, $2, $3, $4)
     RETURNING id, expense_id, group_id, member_id, share_paise`,
    [expenseId, groupId, memberId, sharePaise]
  );
  return rows[0];
}

export async function insertExpenseLedgerEntry(
  { groupId, memberId, amountPaise, entryType, expenseId, reversedEntryId = null },
  db = pool
) {
  const { rows } = await db.query(
    `INSERT INTO ledger_entries (group_id, member_id, amount_paise, entry_type, expense_id, reversed_entry_id)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id, group_id, member_id, amount_paise, entry_type, expense_id, reversed_entry_id, created_at`,
    [groupId, memberId, amountPaise, entryType, expenseId, reversedEntryId]
  );
  return rows[0];
}

export async function listOriginalLedgerEntriesForExpense(expenseId, db = pool) {
  const { rows } = await db.query(
    `SELECT id, group_id, member_id, amount_paise, entry_type
     FROM ledger_entries
     WHERE expense_id = $1 AND entry_type <> 'REVERSAL'
     ORDER BY id ASC`,
    [expenseId]
  );
  return rows;
}

export async function listExpensesByGroup(groupId, db = pool) {
  const { rows } = await db.query(
    `SELECT e.id, e.group_id, e.paid_by_member_id, gm.display_name AS paid_by_name,
            e.created_by_member_id, e.description, e.total_paise, e.voided_at, e.created_at
     FROM expenses e
     JOIN group_members gm ON gm.id = e.paid_by_member_id
     WHERE e.group_id = $1 AND e.voided_at IS NULL
     ORDER BY e.created_at DESC, e.id DESC`,
    [groupId]
  );
  return rows;
}

export async function listSplitsForExpenseIds(expenseIds, db = pool) {
  if (expenseIds.length === 0) return [];
  const { rows } = await db.query(
    `SELECT es.expense_id, es.member_id, gm.display_name AS member_name, es.share_paise
     FROM expense_splits es
     JOIN group_members gm ON gm.id = es.member_id
     WHERE es.expense_id = ANY($1::bigint[])
     ORDER BY es.id ASC`,
    [expenseIds]
  );
  return rows;
}
