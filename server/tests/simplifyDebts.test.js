import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import { simplifyDebts } from '../src/utils/money.js';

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

describe('Simplify Debts (Unit & PostgreSQL integration)', () => {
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

  it('reduces a chain of debts to minimal integer transfers', () => {
    const transfers = simplifyDebts([
      { memberId: 1, displayName: 'Alice', netPaise: -1000 },
      { memberId: 2, displayName: 'Bob', netPaise: 0 },
      { memberId: 3, displayName: 'Charlie', netPaise: 1000 },
    ]);

    assert.deepEqual(transfers, [
      { fromMemberId: 1, fromName: 'Alice', toMemberId: 3, toName: 'Charlie', amountPaise: 1000 },
    ]);
  });

  it('zeros out all balances when simplified transfers are applied', async () => {
    const alice = await registerUser(baseUrl, 'alice');

    const groupRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ name: 'Simplify Group' }),
    });
    const { group } = await groupRes.json();

    const bobRes = await fetch(`${baseUrl}/api/groups/${group.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ displayName: 'Bob' }),
    });
    const { member: bob } = await bobRes.json();

    const charlieRes = await fetch(`${baseUrl}/api/groups/${group.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ displayName: 'Charlie' }),
    });
    const { member: charlie } = await charlieRes.json();

    // Alice pays 9000 split 3 ways (Alice +6000, Bob -3000, Charlie -3000)
    await fetch(`${baseUrl}/api/groups/${group.id}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({
        description: 'Cab',
        totalPaise: 9000,
        paidByMemberId: group.member_id,
        idempotencyKey: crypto.randomUUID(),
        splits: [
          { memberId: group.member_id, sharePaise: 3000 },
          { memberId: bob.id, sharePaise: 3000 },
          { memberId: charlie.id, sharePaise: 3000 },
        ],
      }),
    });

    // Bob (accountless) pays 3000 for Charlie only (Alice +6000, Bob 0, Charlie -6000)
    await fetch(`${baseUrl}/api/groups/${group.id}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({
        description: 'Coffee for Charlie',
        totalPaise: 3000,
        paidByMemberId: bob.id,
        idempotencyKey: crypto.randomUUID(),
        splits: [{ memberId: charlie.id, sharePaise: 3000 }],
      }),
    });

    const simpRes = await fetch(`${baseUrl}/api/groups/${group.id}/simplified-debts`, {
      headers: { Cookie: alice.cookie },
    });
    assert.equal(simpRes.status, 200);
    const { transfers } = await simpRes.json();
    assert.equal(transfers.length, 1);
    assert.equal(transfers[0].fromMemberId, charlie.id);
    assert.equal(transfers[0].toMemberId, group.member_id);
    assert.equal(transfers[0].amountPaise, 6000);

    const settleRes = await fetch(`${baseUrl}/api/groups/${group.id}/settlements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({
        fromMemberId: transfers[0].fromMemberId,
        toMemberId: transfers[0].toMemberId,
        amountPaise: transfers[0].amountPaise,
        idempotencyKey: crypto.randomUUID(),
      }),
    });
    assert.equal(settleRes.status, 201);

    const balRes = await fetch(`${baseUrl}/api/groups/${group.id}/balances`, {
      headers: { Cookie: alice.cookie },
    });
    const { balances } = await balRes.json();
    assert.ok(balances.every((b) => b.netPaise === 0));
  });
});
