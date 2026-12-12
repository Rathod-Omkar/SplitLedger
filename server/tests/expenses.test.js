import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import { splitEquallyPaise } from '../src/utils/money.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret-key';

const TEST_DB_URL =
  process.env.TEST_DATABASE_URL || 'postgresql://postgres@localhost:5432/split_expense_test';

async function registerUser(baseUrl, name) {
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

describe('Expenses API & Money Rules (PostgreSQL test DB)', () => {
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

  it('splits paise equally with exact remainder distribution', () => {
    assert.deepEqual(splitEquallyPaise(10000, 3), [3334, 3333, 3333]);
    assert.deepEqual(splitEquallyPaise(100, 3), [34, 33, 33]);
  });

  it('records expense paid by an accountless friend + handles idempotency', async () => {
    const alice = await registerUser(baseUrl, 'alice');

    const groupRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ name: 'Dinner Group' }),
    });
    const { group } = await groupRes.json();

    const rohanRes = await fetch(`${baseUrl}/api/groups/${group.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ displayName: 'Rohan' }),
    });
    const { member: rohan } = await rohanRes.json();

    const meeraRes = await fetch(`${baseUrl}/api/groups/${group.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ displayName: 'Meera' }),
    });
    const { member: meera } = await meeraRes.json();

    // Rohan (accountless friend) paid Rs 100 (10000 paise) split 3 ways
    const idempotencyKey = crypto.randomUUID();
    const shares = splitEquallyPaise(10000, 3);
    const payload = {
      description: 'Pizza Night',
      totalPaise: 10000,
      paidByMemberId: rohan.id,
      idempotencyKey,
      splits: [
        { memberId: group.member_id, sharePaise: shares[0] },
        { memberId: rohan.id, sharePaise: shares[1] },
        { memberId: meera.id, sharePaise: shares[2] },
      ],
    };

    const res1 = await fetch(`${baseUrl}/api/groups/${group.id}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify(payload),
    });
    assert.equal(res1.status, 201);
    const { expense: exp1 } = await res1.json();

    // Ledger entries for this group must sum to 0
    const sumRes = await db.query(
      'SELECT SUM(amount_paise)::bigint AS total FROM ledger_entries WHERE group_id = $1',
      [group.id]
    );
    assert.equal(Number(sumRes.rows[0].total), 0);

    // Duplicate idempotencyKey returns existing expense (200) without duplicating ledger entries
    const res2 = await fetch(`${baseUrl}/api/groups/${group.id}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify(payload),
    });
    assert.equal(res2.status, 200);
    const { expense: exp2 } = await res2.json();
    assert.equal(exp2.id, exp1.id);

    const countRes = await db.query(
      'SELECT COUNT(*)::int AS cnt FROM ledger_entries WHERE expense_id = $1',
      [exp1.id]
    );
    assert.equal(countRes.rows[0].cnt, 4);
  });

  it('rejects mismatched splits and blocks non-members', async () => {
    const alice = await registerUser(baseUrl, 'alice');
    const outsider = await registerUser(baseUrl, 'outsider');

    const groupRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ name: 'Solo Check' }),
    });
    const { group } = await groupRes.json();

    const badSplitRes = await fetch(`${baseUrl}/api/groups/${group.id}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({
        description: 'Bad math',
        totalPaise: 5000,
        paidByMemberId: group.member_id,
        idempotencyKey: crypto.randomUUID(),
        splits: [{ memberId: group.member_id, sharePaise: 4999 }],
      }),
    });
    assert.equal(badSplitRes.status, 400);

    const outsiderRes = await fetch(`${baseUrl}/api/groups/${group.id}/expenses`, {
      headers: { Cookie: outsider.cookie },
    });
    assert.equal(outsiderRes.status, 403);
  });
});
