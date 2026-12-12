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

describe('Balances API (Ledger aggregation & zero-sum)', () => {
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

  it('computes net balances from ledger_entries including accountless members and preserves zero-sum', async () => {
    const alice = await registerUser(baseUrl, 'alice');
    const outsider = await registerUser(baseUrl, 'outsider');

    const groupRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ name: 'Ledger Trip' }),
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

    // Initially all balances are 0
    const initialRes = await fetch(`${baseUrl}/api/groups/${group.id}/balances`, {
      headers: { Cookie: alice.cookie },
    });
    assert.equal(initialRes.status, 200);
    const initialBody = await initialRes.json();
    assert.equal(initialBody.balances.length, 3);
    assert.ok(initialBody.balances.every((b) => b.netPaise === 0));

    // Bob (accountless) pays 10000 paise (Rs 100) split 3 ways: [3334, 3333, 3333]
    const shares = splitEquallyPaise(10000, 3);
    await fetch(`${baseUrl}/api/groups/${group.id}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({
        description: 'Snacks',
        totalPaise: 10000,
        paidByMemberId: bob.id,
        idempotencyKey: crypto.randomUUID(),
        splits: [
          { memberId: group.member_id, sharePaise: shares[0] },
          { memberId: bob.id, sharePaise: shares[1] },
          { memberId: charlie.id, sharePaise: shares[2] },
        ],
      }),
    });

    const balRes = await fetch(`${baseUrl}/api/groups/${group.id}/balances`, {
      headers: { Cookie: alice.cookie },
    });
    assert.equal(balRes.status, 200);
    const { balances } = await balRes.json();

    const byId = Object.fromEntries(balances.map((b) => [String(b.memberId), b.netPaise]));
    assert.equal(byId[String(group.member_id)], -3334);
    assert.equal(byId[String(bob.id)], 6667);
    assert.equal(byId[String(charlie.id)], -3333);

    const total = balances.reduce((acc, b) => acc + b.netPaise, 0);
    assert.equal(total, 0);

    // Non-member cannot read balances
    const outsiderRes = await fetch(`${baseUrl}/api/groups/${group.id}/balances`, {
      headers: { Cookie: outsider.cookie },
    });
    assert.equal(outsiderRes.status, 403);
  });
});
