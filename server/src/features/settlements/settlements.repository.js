import { pool } from '../../db/pool.js';

export async function getGroupBalancesFromLedger(groupId, db = pool) {
  const { rows } = await db.query(
    `SELECT gm.id AS member_id,
            gm.display_name,
            gm.user_id,
            COALESCE(SUM(le.amount_paise), 0)::bigint AS net_paise
     FROM group_members gm
     LEFT JOIN ledger_entries le
       ON le.group_id = gm.group_id AND le.member_id = gm.id
     WHERE gm.group_id = $1
     GROUP BY gm.id, gm.display_name, gm.user_id, gm.left_at
     HAVING gm.left_at IS NULL OR COALESCE(SUM(le.amount_paise), 0) <> 0
     ORDER BY net_paise DESC, gm.display_name ASC`,
    [groupId]
  );
  return rows;
}

export async function insertSettlementIfNew(
  { groupId, fromMemberId, toMemberId, amountPaise, idempotencyKey, createdByMemberId },
  db = pool
) {
  const { rows } = await db.query(
    `INSERT INTO settlements (
       group_id, from_member_id, to_member_id, amount_paise, idempotency_key, created_by_member_id
     )
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (group_id, idempotency_key) DO NOTHING
     RETURNING id, group_id, from_member_id, to_member_id,
               amount_paise, idempotency_key, voided_at, created_at`,
    [groupId, fromMemberId, toMemberId, amountPaise, idempotencyKey, createdByMemberId]
  );
  return rows[0] || null;
}

export async function findSettlementByIdempotencyKey(groupId, idempotencyKey, db = pool) {
  const { rows } = await db.query(
    `SELECT id, group_id, from_member_id, to_member_id,
            amount_paise, idempotency_key, voided_at, created_at
     FROM settlements
     WHERE group_id = $1 AND idempotency_key = $2`,
    [groupId, idempotencyKey]
  );
  return rows[0] || null;
}

export async function insertSettlementLedgerEntry(
  { groupId, memberId, amountPaise, entryType, settlementId },
  db = pool
) {
  const { rows } = await db.query(
    `INSERT INTO ledger_entries (group_id, member_id, amount_paise, entry_type, settlement_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, group_id, member_id, amount_paise, entry_type, settlement_id, created_at`,
    [groupId, memberId, amountPaise, entryType, settlementId]
  );
  return rows[0];
}

export async function listSettlementsByGroup(groupId, db = pool) {
  const { rows } = await db.query(
    `SELECT s.id, s.group_id, s.from_member_id, mf.display_name AS from_member_name,
            s.to_member_id, mt.display_name AS to_member_name,
            s.amount_paise, s.voided_at, s.created_at
     FROM settlements s
     JOIN group_members mf ON mf.id = s.from_member_id
     JOIN group_members mt ON mt.id = s.to_member_id
     WHERE s.group_id = $1
     ORDER BY s.created_at DESC, s.id DESC`,
    [groupId]
  );
  return rows;
}

export async function listExpenseDebtsByGroup(groupId, db = pool) {
  const { rows } = await db.query(
    `SELECT e.id AS expense_id,
            e.description,
            e.paid_by_member_id,
            payer.display_name AS paid_by_name,
            es.member_id AS debtor_member_id,
            debtor.display_name AS debtor_name,
            es.share_paise
     FROM expenses e
     JOIN expense_splits es ON es.expense_id = e.id
     JOIN group_members payer ON payer.id = e.paid_by_member_id
     JOIN group_members debtor ON debtor.id = es.member_id
     WHERE e.group_id = $1
       AND e.voided_at IS NULL
       AND es.member_id <> e.paid_by_member_id
       AND es.share_paise > 0
     ORDER BY e.created_at ASC, e.id ASC`,
    [groupId]
  );
  return rows;
}
