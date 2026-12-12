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
    `SELECT g.id, g.name, g.created_by, g.created_at, gm.role, gm.id AS member_id
     FROM groups g
     JOIN group_members gm ON gm.group_id = g.id
     WHERE gm.user_id = $1 AND gm.left_at IS NULL
     ORDER BY g.created_at DESC`,
    [userId]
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
