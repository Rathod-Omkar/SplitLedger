import { pool } from '../../db/pool.js';

export async function createUser({ name, email, passwordHash = null, googleSub = null }, db = pool) {
  const { rows } = await db.query(
    `INSERT INTO users (name, email, password_hash, google_sub)
     VALUES ($1, $2, $3, $4)
     RETURNING id, name, email, created_at`,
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
    `SELECT id, name, email, google_sub, created_at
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
     RETURNING id, name, email, created_at`,
    [userId, googleSub]
  );
  return rows[0];
}

export async function findUserById(id, db = pool) {
  const { rows } = await db.query(
    `SELECT id, name, email, created_at
     FROM users
     WHERE id = $1`,
    [id]
  );
  return rows[0] || null;
}
