import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key';

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL || 'postgresql://postgres@localhost:5432/split_expense_test';

async function registerAndGetCookie(baseUrl, name) {
  const email = `${name}.${crypto.randomUUID()}@example.com`;
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password: 'password123' }),
  });
  const body = await res.json();
  const cookie = res.headers.get('set-cookie').split(';')[0];
  return { user: body.user, cookie, email };
}

describe('Groups API (PostgreSQL test DB & accountless members)', () => {
  let db;
  let server;
  let baseUrl;

  before(async () => {
    db = createPool(TEST_DB_URL);
    const app = createApp(db);
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.end();
  });

  it('creates a group with creator as admin and blocks non-members', async () => {
    const alice = await registerAndGetCookie(baseUrl, 'alice');
    const outsider = await registerAndGetCookie(baseUrl, 'outsider');

    const createRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ name: 'Goa Trip' }),
    });
    assert.equal(createRes.status, 201);
    const { group } = await createRes.json();
    assert.equal(group.name, 'Goa Trip');
    assert.equal(group.role, 'admin');
    assert.ok(group.member_id);

    const outsiderRes = await fetch(`${baseUrl}/api/groups/${group.id}`, {
      headers: { Cookie: outsider.cookie },
    });
    assert.equal(outsiderRes.status, 403);
  });

  it('allows admin to add accountless friends by name and registered users by email', async () => {
    const alice = await registerAndGetCookie(baseUrl, 'alice');
    const bob = await registerAndGetCookie(baseUrl, 'bob');
    const charlie = await registerAndGetCookie(baseUrl, 'charlie');

    const createRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ name: 'Flat 402' }),
    });
    const { group } = await createRes.json();

    // Admin adds two accountless friends by displayName
    const addFriend1 = await fetch(`${baseUrl}/api/groups/${group.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ displayName: 'Rohan' }),
    });
    assert.equal(addFriend1.status, 201);
    const { member: rohan } = await addFriend1.json();
    assert.equal(rohan.user_id, null);
    assert.equal(rohan.display_name, 'Rohan');

    const addFriend2 = await fetch(`${baseUrl}/api/groups/${group.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ displayName: 'Meera' }),
    });
    assert.equal(addFriend2.status, 201);

    // Admin adds Bob by email
    const addBobRes = await fetch(`${baseUrl}/api/groups/${group.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ email: bob.email }),
    });
    assert.equal(addBobRes.status, 201);

    // Duplicate registered user fails with 409
    const dupBobRes = await fetch(`${baseUrl}/api/groups/${group.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ email: bob.email }),
    });
    assert.equal(dupBobRes.status, 409);

    // Bob (member, not admin) cannot add Charlie
    const bobAddRes = await fetch(`${baseUrl}/api/groups/${group.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: bob.cookie },
      body: JSON.stringify({ email: charlie.email }),
    });
    assert.equal(bobAddRes.status, 403);
  });
});
