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

async function startTestServer(db, opts) {
  const app = createApp(db, opts);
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

describe('Google Sign-In API (ID token verification & account linking)', () => {
  let db;
  let server;
  let baseUrl;
  let tokenMap;

  before(async () => {
    db = createPool(TEST_DB_URL);
    tokenMap = new Map();
    ({ server, baseUrl } = await startTestServer(db, {
      verifyGoogleIdToken: async (idToken) => {
        const payload = tokenMap.get(idToken);
        if (!payload) {
          throw new Error('Invalid token');
        }
        return payload;
      },
    }));
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.end();
  });

  it('creates a Google-only user with password_hash = NULL, ignores spoofed email in body, and sets JWT cookie', async () => {
    const email = uniqueEmail('guser');
    const sub = `google-sub-${crypto.randomUUID()}`;
    tokenMap.set('tok-new', { sub, email, name: 'Google User' });

    // Even if browser sends a spoofed email, server uses verified token's email
    const res = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: 'tok-new', email: 'attacker@evil.com' }),
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.user.email, email.toLowerCase());
    assert.ok(res.headers.get('set-cookie')?.includes('HttpOnly'));

    const row = await db.query(
      'SELECT password_hash, google_sub FROM users WHERE id = $1',
      [body.user.id]
    );
    assert.equal(row.rows[0].password_hash, null);
    assert.equal(row.rows[0].google_sub, sub);

    // Password login on Google-only account returns 401 cleanly
    const pwRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'any-password' }),
    });
    assert.equal(pwRes.status, 401);

    // Returning Google user is matched by google_sub (even if email in token changed)
    tokenMap.set('tok-return', { sub, email: uniqueEmail('renamed'), name: 'Google User' });
    const retRes = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: 'tok-return' }),
    });
    assert.equal(retRes.status, 200);
    const retBody = await retRes.json();
    assert.equal(retBody.user.id, body.user.id);
  });

  it('requires existing password before linking Google to a password account', async () => {
    const email = uniqueEmail('pwuser');
    const sub = `google-sub-${crypto.randomUUID()}`;
    tokenMap.set('tok-link', { sub, email, name: 'PW User' });

    await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'PW User', email, password: 'password123' }),
    });

    // Without password -> 409 LINK_ACCOUNT_PASSWORD_REQUIRED
    const noPwRes = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: 'tok-link' }),
    });
    assert.equal(noPwRes.status, 409);
    assert.equal((await noPwRes.json()).error.code, 'LINK_ACCOUNT_PASSWORD_REQUIRED');

    // Wrong password -> 401
    const wrongPwRes = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: 'tok-link', password: 'wrong-password' }),
    });
    assert.equal(wrongPwRes.status, 401);

    // Correct password -> links google_sub and logs in
    const okRes = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: 'tok-link', password: 'password123' }),
    });
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.user.email, email.toLowerCase());

    const row = await db.query('SELECT google_sub FROM users WHERE id = $1', [okBody.user.id]);
    assert.equal(row.rows[0].google_sub, sub);
  });

  it('rejects invalid Google ID token with 401', async () => {
    const res = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: 'bad-token' }),
    });
    assert.equal(res.status, 401);
  });

  it('returns 404 ACCOUNT_NOT_FOUND on Google login when user has not signed up yet', async () => {
    const email = uniqueEmail('nosignup');
    const sub = `google-sub-${crypto.randomUUID()}`;
    tokenMap.set('tok-nosignup', { sub, email, name: 'No Signup' });

    const res = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: 'tok-nosignup', mode: 'login' }),
    });
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.error.code, 'ACCOUNT_NOT_FOUND');
  });

  it('updates own profile name across groups, ignores spoofed userId, and changes password', async () => {
    const email = uniqueEmail('prof');
    const otherEmail = uniqueEmail('other');

    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Old Name', email, password: 'password123' }),
    });
    const regBody = await regRes.json();
    assert.equal(regBody.user.hasPassword, true);
    assert.equal(regBody.user.hasGoogle, false);
    const cookie = extractSetCookie(regRes);

    const otherRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Other User', email: otherEmail, password: 'password123' }),
    });
    const otherUser = (await otherRes.json()).user;

    // Create a group so we can verify group_members.display_name updates too
    const grpRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'Profile Sync Group' }),
    });
    const { group } = await grpRes.json();

    // Update name (also pass spoofed userId and email -> both ignored)
    const patchRes = await fetch(`${baseUrl}/api/auth/profile`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        userId: otherUser.id,
        email: 'hacked@example.com',
        name: 'New Name',
      }),
    });
    assert.equal(patchRes.status, 200);
    const patchBody = await patchRes.json();
    assert.equal(patchBody.user.id, regBody.user.id);
    assert.equal(patchBody.user.name, 'New Name');
    assert.equal(patchBody.user.email, email.toLowerCase());

    // Other user's name is untouched
    const otherCheck = await db.query('SELECT name FROM users WHERE id = $1', [otherUser.id]);
    assert.equal(otherCheck.rows[0].name, 'Other User');

    // Group member display_name updated
    const grpDetailRes = await fetch(`${baseUrl}/api/groups/${group.id}`, {
      headers: { Cookie: cookie },
    });
    const grpDetail = await grpDetailRes.json();
    assert.equal(grpDetail.members[0].display_name, 'New Name');

    // Change password: wrong current password -> 401
    const badCurr = await fetch(`${baseUrl}/api/auth/password`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        currentPassword: 'wrong-password',
        newPassword: 'newpassword123',
        confirmPassword: 'newpassword123',
      }),
    });
    assert.equal(badCurr.status, 401);

    // Mismatched confirm -> 400
    const mismatch = await fetch(`${baseUrl}/api/auth/password`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        currentPassword: 'password123',
        newPassword: 'newpassword123',
        confirmPassword: 'different123',
      }),
    });
    assert.equal(mismatch.status, 400);

    // Valid password change -> 200 and new password works on login
    const okPw = await fetch(`${baseUrl}/api/auth/password`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        currentPassword: 'password123',
        newPassword: 'newpassword123',
        confirmPassword: 'newpassword123',
      }),
    });
    assert.equal(okPw.status, 200);

    const loginNew = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'newpassword123' }),
    });
    assert.equal(loginNew.status, 200);
  });

  it('blocks password change for Google-only accounts and reports hasPassword: false', async () => {
    const email = uniqueEmail('gonly');
    const sub = `google-sub-${crypto.randomUUID()}`;
    tokenMap.set('tok-gonly', { sub, email, name: 'Google Only' });

    const gRes = await fetch(`${baseUrl}/api/auth/google`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: 'tok-gonly' }),
    });
    const gBody = await gRes.json();
    assert.equal(gBody.user.hasPassword, false);
    assert.equal(gBody.user.hasGoogle, true);
    const cookie = extractSetCookie(gRes);

    const pwRes = await fetch(`${baseUrl}/api/auth/password`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({
        currentPassword: 'anything',
        newPassword: 'newpassword123',
        confirmPassword: 'newpassword123',
      }),
    });
    assert.equal(pwRes.status, 400);
    assert.equal((await pwRes.json()).error.code, 'NO_PASSWORD_AUTH');
  });
});
