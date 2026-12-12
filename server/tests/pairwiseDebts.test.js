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

describe('Pairwise Expense Debts (Cab & Motel example)', () => {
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

  it('nets person-to-person debts from expenses only using cab and motel example', async () => {
    const alice = await registerUser(baseUrl, 'Alice');

    const groupRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ name: 'Road Trip' }),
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

    // 1. Cab: Alice pays Rs 300 (30000 paise), split equally among Alice, Bob, Charlie (10000 each)
    await fetch(`${baseUrl}/api/groups/${group.id}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({
        description: 'Cab',
        totalPaise: 30000,
        paidByMemberId: group.member_id,
        idempotencyKey: crypto.randomUUID(),
        splits: [
          { memberId: group.member_id, sharePaise: 10000 },
          { memberId: bob.id, sharePaise: 10000 },
          { memberId: charlie.id, sharePaise: 10000 },
        ],
      }),
    });

    // 2. Motel: Bob pays Rs 400 (40000 paise), split equally between Alice and Bob (20000 each)
    await fetch(`${baseUrl}/api/groups/${group.id}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({
        description: 'Motel',
        totalPaise: 40000,
        paidByMemberId: bob.id,
        idempotencyKey: crypto.randomUUID(),
        splits: [
          { memberId: group.member_id, sharePaise: 20000 },
          { memberId: bob.id, sharePaise: 20000 },
        ],
      }),
    });

    const res = await fetch(`${baseUrl}/api/groups/${group.id}/pairwise-debts`, {
      headers: { Cookie: alice.cookie },
    });
    assert.equal(res.status, 200);
    const { pairs } = await res.json();

    assert.equal(pairs.length, 2);

    // Alice & Bob pair: Alice owed Bob 20000 (Motel) minus Bob owed Alice 10000 (Cab) = Alice owes Bob 10000
    const aliceBob = pairs.find(
      (p) => p.fromMemberId === group.member_id && p.toMemberId === bob.id
    );
    assert.ok(aliceBob);
    assert.equal(aliceBob.amountPaise, 10000);
    assert.deepEqual(
      aliceBob.expenses.map((e) => e.description),
      ['Cab', 'Motel']
    );

    // Charlie & Alice pair: Charlie owes Alice 10000 from Cab
    const charlieAlice = pairs.find(
      (p) => p.fromMemberId === charlie.id && p.toMemberId === group.member_id
    );
    assert.ok(charlieAlice);
    assert.equal(charlieAlice.amountPaise, 10000);
    assert.deepEqual(
      charlieAlice.expenses.map((e) => e.description),
      ['Cab']
    );
  });
});
