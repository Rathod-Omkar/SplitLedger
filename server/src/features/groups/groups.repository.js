import { pool } from '../../db/pool.js';

export async function insertGroup({ name, createdBy }, db = pool) {
  const { rows } = await db.query(
    `INSERT INTO groups (name, created_by)
     VALUES ($1, $2)
     RETURNING id, name, created_by, created_at`,
    [name, createdBy]
  );
  return rows[0];
}

export async function insertGroupMember({ groupId, userId = null, displayName, role }, db = pool) {
  const { rows } = await db.query(
    `INSERT INTO group_members (group_id, user_id, display_name, role)
     VALUES ($1, $2, $3, $4)
     RETURNING id, group_id, user_id, display_name, role, joined_at, left_at`,
    [groupId, userId, displayName, role]
  );
  return rows[0];
}

export async function reactivateGroupMember({ groupId, userId }, db = pool) {
  const { rows } = await db.query(
    `UPDATE group_members
     SET left_at = NULL, role = 'member', joined_at = now()
     WHERE group_id = $1 AND user_id = $2
     RETURNING id, group_id, user_id, display_name, role, joined_at, left_at`,
    [groupId, userId]
  );
  return rows[0];
}

export async function findMembership(groupId, userId, db = pool) {
  const { rows } = await db.query(
    `SELECT id, group_id, user_id, display_name, role, joined_at, left_at
     FROM group_members
     WHERE group_id = $1 AND user_id = $2`,
    [groupId, userId]
  );
  return rows[0] || null;
}

export async function listGroupsForUser(userId, db = pool) {
  const { rows } = await db.query(
    `SELECT g.id, g.name, g.created_by, g.created_at, gm.role, gm.id AS member_id,
            COALESCE((
              SELECT SUM(le.amount_paise)
              FROM ledger_entries le
              WHERE le.group_id = g.id AND le.member_id = gm.id
            ), 0)::bigint AS net_paise
     FROM groups g
     JOIN group_members gm ON gm.group_id = g.id
     WHERE gm.user_id = $1 AND gm.left_at IS NULL
     ORDER BY g.created_at DESC`,
    [userId]
  );
  return rows;
}

export async function listRecentActivityForUser(userId, limit = 8, db = pool) {
  const { rows } = await db.query(
    `SELECT e.id AS expense_id,
            e.group_id,
            g.name AS group_name,
            e.description,
            e.total_paise,
            e.paid_by_member_id,
            payer.display_name AS paid_by_name,
            my_gm.id AS my_member_id,
            COALESCE(my_split.share_paise, 0)::bigint AS my_share_paise,
            e.created_at
     FROM group_members my_gm
     JOIN groups g ON g.id = my_gm.group_id
     JOIN expenses e ON e.group_id = g.id
     JOIN group_members payer ON payer.id = e.paid_by_member_id
     LEFT JOIN expense_splits my_split
       ON my_split.expense_id = e.id AND my_split.member_id = my_gm.id
     WHERE my_gm.user_id = $1
       AND my_gm.left_at IS NULL
       AND e.voided_at IS NULL
     ORDER BY e.created_at DESC, e.id DESC
     LIMIT $2`,
    [userId, limit]
  );
  return rows;
}

export async function findGroupById(groupId, db = pool) {
  const { rows } = await db.query(
    `SELECT id, name, created_by, created_at
     FROM groups
     WHERE id = $1`,
    [groupId]
  );
  return rows[0] || null;
}

export async function listActiveMembers(groupId, db = pool) {
  const { rows } = await db.query(
    `SELECT gm.id, gm.group_id, gm.user_id, gm.display_name, u.email, gm.role, gm.joined_at
     FROM group_members gm
     LEFT JOIN users u ON u.id = gm.user_id
     WHERE gm.group_id = $1 AND gm.left_at IS NULL
     ORDER BY gm.joined_at ASC, gm.id ASC`,
    [groupId]
  );
  return rows;
}

export async function lockGroupForUpdate(groupId, db = pool) {
  const { rows } = await db.query(
    `SELECT id, name, created_by, created_at
     FROM groups
     WHERE id = $1
     FOR UPDATE`,
    [groupId]
  );
  return rows[0] || null;
}

export async function enableLedgerDeleteInTx(tx) {
  await tx.query(`SELECT set_config('app.allow_ledger_delete', 'true', true)`);
}

export async function findMemberByIdInGroup(groupId, memberId, db = pool) {
  const { rows } = await db.query(
    `SELECT id, group_id, user_id, display_name, role, joined_at, left_at
     FROM group_members
     WHERE id = $1 AND group_id = $2`,
    [memberId, groupId]
  );
  return rows[0] || null;
}

export async function getMemberBalanceInGroup(groupId, memberId, db = pool) {
  const { rows } = await db.query(
    `SELECT COALESCE(SUM(amount_paise), 0)::bigint AS net_paise
     FROM ledger_entries
     WHERE group_id = $1 AND member_id = $2`,
    [groupId, memberId]
  );
  return Number(rows[0].net_paise);
}

export async function memberHasAnyRecords(groupId, memberId, db = pool) {
  const { rows } = await db.query(
    `SELECT (
       EXISTS (
         SELECT 1 FROM expenses
         WHERE group_id = $1
           AND (paid_by_member_id = $2 OR created_by_member_id = $2 OR voided_by_member_id = $2)
       )
       OR EXISTS (
         SELECT 1 FROM expense_splits
         WHERE group_id = $1 AND member_id = $2
       )
       OR EXISTS (
         SELECT 1 FROM settlements
         WHERE group_id = $1
           AND (from_member_id = $2 OR to_member_id = $2 OR created_by_member_id = $2 OR voided_by_member_id = $2)
       )
       OR EXISTS (
         SELECT 1 FROM ledger_entries
         WHERE group_id = $1 AND member_id = $2
       )
     ) AS has_records`,
    [groupId, memberId]
  );
  return rows[0].has_records;
}

export async function deleteMemberRow(groupId, memberId, db = pool) {
  await db.query(
    `DELETE FROM group_members
     WHERE id = $1 AND group_id = $2`,
    [memberId, groupId]
  );
}

export async function softRemoveMemberRow(groupId, memberId, db = pool) {
  await db.query(
    `UPDATE group_members
     SET left_at = now()
     WHERE id = $1 AND group_id = $2`,
    [memberId, groupId]
  );
}

export async function deleteGroupAndAllRecords(groupId, tx, onBeforeGroupRowDelete) {
  await tx.query(`DELETE FROM ledger_entries WHERE group_id = $1`, [groupId]);
  await tx.query(`DELETE FROM expense_splits WHERE group_id = $1`, [groupId]);
  await tx.query(`DELETE FROM expenses WHERE group_id = $1`, [groupId]);
  await tx.query(`DELETE FROM settlements WHERE group_id = $1`, [groupId]);
  await tx.query(`DELETE FROM group_members WHERE group_id = $1`, [groupId]);
  if (onBeforeGroupRowDelete) {
    await onBeforeGroupRowDelete(tx);
  }
  await tx.query(`DELETE FROM groups WHERE id = $1`, [groupId]);
}
