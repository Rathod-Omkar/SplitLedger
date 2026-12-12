import { pool } from '../../db/pool.js';

export async function getGroupBalancesFromLedger(groupId, db = pool) {
  const { rows } = await db.query(
    `SELECT u.id AS user_id,
            u.name,
            COALESCE(SUM(le.amount_paise), 0)::bigint AS net_paise
     FROM group_members gm
     JOIN users u ON u.id = gm.user_id
     LEFT JOIN ledger_entries le
       ON le.group_id = gm.group_id AND le.user_id = gm.user_id
     WHERE gm.group_id = $1
     GROUP BY u.id, u.name, gm.left_at
     HAVING gm.left_at IS NULL OR COALESCE(SUM(le.amount_paise), 0) <> 0
     ORDER BY net_paise DESC, u.name ASC`,
    [groupId]
  );
  return rows;
}

export async function insertSettlementIfNew(
  { groupId, fromUserId, toUserId, amountPaise, idempotencyKey, createdBy },
  db = pool
) {
  const { rows } = await db.query(
    `INSERT INTO settlements (group_id, from_user_id, to_user_id, amount_paise, idempotency_key, created_by)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (group_id, idempotency_key) DO NOTHING
     RETURNING id, group_id, from_user_id, to_user_id, amount_paise, idempotency_key, voided_at, created_at`,
    [groupId, fromUserId, toUserId, amountPaise, idempotencyKey, createdBy]
  );
  return rows[0] || null;
}

export async function findSettlementByIdempotencyKey(groupId, idempotencyKey, db = pool) {
  const { rows } = await db.query(
    `SELECT id, group_id, from_user_id, to_user_id, amount_paise, idempotency_key, voided_at, created_at
     FROM settlements
     WHERE group_id = $1 AND idempotency_key = $2`,
    [groupId, idempotencyKey]
  );
  return rows[0] || null;
}

export async function insertSettlementLedgerEntry(
  { groupId, userId, amountPaise, entryType, settlementId },
  db = pool
) {
  const { rows } = await db.query(
    `INSERT INTO ledger_entries (group_id, user_id, amount_paise, entry_type, settlement_id)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, group_id, user_id, amount_paise, entry_type, settlement_id, created_at`,
    [groupId, userId, amountPaise, entryType, settlementId]
  );
  return rows[0];
}

export async function listSettlementsByGroup(groupId, db = pool) {
  const { rows } = await db.query(
    `SELECT s.id, s.group_id, s.from_user_id, uf.name AS from_user_name,
            s.to_user_id, ut.name AS to_user_name,
            s.amount_paise, s.voided_at, s.created_at
     FROM settlements s
     JOIN users uf ON uf.id = s.from_user_id
     JOIN users ut ON ut.id = s.to_user_id
     WHERE s.group_id = $1
     ORDER BY s.created_at DESC, s.id DESC`,
    [groupId]
  );
  return rows;
}
