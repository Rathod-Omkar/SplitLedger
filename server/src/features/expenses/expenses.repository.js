import { pool } from '../../db/pool.js';

export async function insertExpenseIfNew(
  { groupId, paidByMemberId, createdByMemberId, description, totalPaise, idempotencyKey },
  db = pool
) {
  const { rows } = await db.query(
    `INSERT INTO expenses (
       group_id, paid_by_member_id, created_by_member_id, description, total_paise, idempotency_key
     )
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (group_id, idempotency_key) DO NOTHING
     RETURNING id, group_id, paid_by_member_id, created_by_member_id,
               description, total_paise, idempotency_key, voided_at, created_at`,
    [groupId, paidByMemberId, createdByMemberId, description, totalPaise, idempotencyKey]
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
  { groupId, memberId, amountPaise, entryType, expenseId },
  db = pool
) {
  const { rows } = await db.query(
    `INSERT INTO ledger_entries (group_id, member_id, amount_paise, entry_type, expense_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, group_id, member_id, amount_paise, entry_type, expense_id, created_at`,
    [groupId, memberId, amountPaise, entryType, expenseId]
  );
  return rows[0];
}

export async function listExpensesByGroup(groupId, db = pool) {
  const { rows } = await db.query(
    `SELECT e.id, e.group_id, e.paid_by_member_id, gm.display_name AS paid_by_name,
            e.created_by_member_id, e.description, e.total_paise, e.voided_at, e.created_at
     FROM expenses e
     JOIN group_members gm ON gm.id = e.paid_by_member_id
     WHERE e.group_id = $1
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
