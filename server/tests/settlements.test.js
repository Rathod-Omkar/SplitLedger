import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';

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

describe('Settlements API (PostgreSQL test DB & idempotency)', () => {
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

  it('settles balances to zero, preserves zero-sum ledger, and handles idempotency', async () => {
    const alice = await registerUser(baseUrl, 'alice');

    const groupRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ name: 'Roommates' }),
    });
    const { group } = await groupRes.json();

    const bobRes = await fetch(`${baseUrl}/api/groups/${group.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ displayName: 'Bob' }),
    });
    const { member: bob } = await bobRes.json();

    // Alice pays Rs 100 (10000 paise) split equally -> Alice +5000, Bob -5000
    await fetch(`${baseUrl}/api/groups/${group.id}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({
        description: 'Internet Bill',
        totalPaise: 10000,
        paidByMemberId: group.member_id,
        idempotencyKey: crypto.randomUUID(),
        splits: [
          { memberId: group.member_id, sharePaise: 5000 },
          { memberId: bob.id, sharePaise: 5000 },
        ],
      }),
    });

    const settleKey = crypto.randomUUID();
    const settlePayload = {
      fromMemberId: bob.id,
      toMemberId: group.member_id,
      amountPaise: 5000,
      idempotencyKey: settleKey,
    };

    const s1 = await fetch(`${baseUrl}/api/groups/${group.id}/settlements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify(settlePayload),
    });
    assert.equal(s1.status, 201);
    const { settlement: st1 } = await s1.json();

    // Balances are now 0 for both
    const balRes = await fetch(`${baseUrl}/api/groups/${group.id}/balances`, {
      headers: { Cookie: alice.cookie },
    });
    const { balances } = await balRes.json();
    assert.ok(balances.every((b) => b.netPaise === 0));

    // Duplicate idempotencyKey returns 200 and does not duplicate ledger entries
    const s2 = await fetch(`${baseUrl}/api/groups/${group.id}/settlements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify(settlePayload),
    });
    assert.equal(s2.status, 200);
    const { settlement: st2 } = await s2.json();
    assert.equal(st2.id, st1.id);

    const countRes = await db.query(
      'SELECT COUNT(*)::int AS cnt FROM ledger_entries WHERE settlement_id = $1',
      [st1.id]
    );
    assert.equal(countRes.rows[0].cnt, 2);
  });

  it('rejects self-settlement and blocks non-members', async () => {
    const alice = await registerUser(baseUrl, 'alice');
    const outsider = await registerUser(baseUrl, 'outsider');

    const groupRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ name: 'Self Check' }),
    });
    const { group } = await groupRes.json();

    const selfRes = await fetch(`${baseUrl}/api/groups/${group.id}/settlements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({
        fromMemberId: group.member_id,
        toMemberId: group.member_id,
        amountPaise: 1000,
        idempotencyKey: crypto.randomUUID(),
      }),
    });
    assert.equal(selfRes.status, 400);

    const outsiderRes = await fetch(`${baseUrl}/api/groups/${group.id}/settlements`, {
      headers: { Cookie: outsider.cookie },
    });
    assert.equal(outsiderRes.status, 403);
  });
});
