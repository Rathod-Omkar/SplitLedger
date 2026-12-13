import { pool } from '../../db/pool.js';

const USER_PUBLIC_COLUMNS = `
  id, name, email,
  (password_hash IS NOT NULL) AS "hasPassword",
  (google_sub IS NOT NULL) AS "hasGoogle",
  created_at
`;

export async function createUser({ name, email, passwordHash = null, googleSub = null }, db = pool) {
  const { rows } = await db.query(
    `INSERT INTO users (name, email, password_hash, google_sub)
     VALUES ($1, $2, $3, $4)
     RETURNING ${USER_PUBLIC_COLUMNS}`,
    [name, email, passwordHash, googleSub]
  );
  return rows[0];
}

export async function findUserByEmail(email, db = pool) {
  const { rows } = await db.query(
    `SELECT id, name, email, password_hash, google_sub, created_at
     FROM users
     WHERE lower(email) = lower($1)`,
    [email]
  );
  return rows[0] || null;
}

export async function findUserByGoogleSub(googleSub, db = pool) {
  const { rows } = await db.query(
    `SELECT id, name, email, password_hash, google_sub, created_at
     FROM users
     WHERE google_sub = $1`,
    [googleSub]
  );
  return rows[0] || null;
}

export async function linkGoogleSub({ userId, googleSub }, db = pool) {
  const { rows } = await db.query(
    `UPDATE users
     SET google_sub = $2
     WHERE id = $1
     RETURNING ${USER_PUBLIC_COLUMNS}`,
    [userId, googleSub]
  );
  return rows[0];
}

export async function findUserById(id, db = pool) {
  const { rows } = await db.query(
    `SELECT ${USER_PUBLIC_COLUMNS}
     FROM users
     WHERE id = $1`,
    [id]
  );
  return rows[0] || null;
}

export async function findUserAuthById(id, db = pool) {
  const { rows } = await db.query(
    `SELECT id, name, email, password_hash, google_sub, created_at
     FROM users
     WHERE id = $1`,
    [id]
  );
  return rows[0] || null;
}

export async function updateUserNameAndGroupMembers({ userId, name }, tx) {
  const { rows } = await tx.query(
    `UPDATE users
     SET name = $2
     WHERE id = $1
     RETURNING ${USER_PUBLIC_COLUMNS}`,
    [userId, name]
  );
  await tx.query(
    `UPDATE group_members
     SET display_name = $2
     WHERE user_id = $1`,
    [userId, name]
  );
  return rows[0] || null;
}

export async function updateUserPasswordHash({ userId, passwordHash }, db = pool) {
  await db.query(
    `UPDATE users
     SET password_hash = $2
     WHERE id = $1`,
    [userId, passwordHash]
  );
}
