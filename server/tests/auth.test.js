import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key';

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL || 'postgresql://postgres@localhost:5432/split_expense_test';

function uniqueEmail(prefix) {
  return `${prefix}.${crypto.randomUUID()}@example.com`;
}

async function startTestServer(db) {
  const app = createApp(db);
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return { server, baseUrl: `http://127.0.0.1:${port}` };
}

function extractSetCookie(res) {
  const raw = res.headers.get('set-cookie');
  if (!raw) return null;
  return raw.split(';')[0];
}

describe('Auth API (PostgreSQL test DB)', () => {
  let db;
  let server;
  let baseUrl;

  before(async () => {
    db = createPool(TEST_DB_URL);
    ({ server, baseUrl } = await startTestServer(db));
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.end();
  });

  it('registers a user, hashes password, sets httpOnly cookie, and returns /me', async () => {
    const rawEmail = uniqueEmail('Alice');
    const lowerEmail = rawEmail.toLowerCase();

    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Alice',
        email: rawEmail,
        password: 'password123',
      }),
    });

    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.user.email, lowerEmail);
    assert.equal(body.user.password_hash, undefined);

    const setCookieHeader = res.headers.get('set-cookie');
    assert.ok(setCookieHeader?.includes('HttpOnly'));
    assert.ok(setCookieHeader?.includes('SameSite=Lax'));

    // Verify stored password is hashed, never plaintext
    const dbRes = await db.query(
      'SELECT id, name, email, password_hash, created_at FROM users WHERE lower(email) = lower($1)',
      [lowerEmail]
    );
    assert.notEqual(dbRes.rows[0].password_hash, 'password123');

    const cookie = extractSetCookie(res);
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookie },
    });
    assert.equal(meRes.status, 200);
    const meBody = await meRes.json();
    assert.equal(meBody.user.email, lowerEmail);
  });

  it('rejects duplicate email registration with 409 (23505)', async () => {
    const email = uniqueEmail('dup');

    await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Alice',
        email,
        password: 'password123',
      }),
    });

    const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Alice 2',
        email: email.toUpperCase(),
        password: 'password123',
      }),
    });

    assert.equal(dupRes.status, 409);
    const body = await dupRes.json();
    assert.equal(body.error.code, 'EMAIL_EXISTS');
  });

  it('rejects wrong password on login and protects /me without cookie', async () => {
    const email = uniqueEmail('bob');

    await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Bob',
        email,
        password: 'password123',
      }),
    });

    const badLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email,
        password: 'wrong-password',
      }),
    });
    assert.equal(badLogin.status, 401);

    const unauthMe = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(unauthMe.status, 401);
  });

  it('clears the cookie on logout', async () => {
    const email = uniqueEmail('charlie');

    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Charlie',
        email,
        password: 'password123',
      }),
    });
    const cookie = extractSetCookie(regRes);

    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: cookie },
    });
    assert.equal(logoutRes.status, 200);
    const cleared = logoutRes.headers.get('set-cookie');
    assert.ok(cleared?.includes('token=;'));
  });
});
