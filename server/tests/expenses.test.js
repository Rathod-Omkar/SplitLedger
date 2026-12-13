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

  it('edits and deletes expenses via voiding + reversals, enforces permissions, idempotency, original date, and removed-member blocks', async () => {
    const alice = await registerUser(baseUrl, 'alice');
    const bob = await registerUser(baseUrl, 'bob');
    const charlie = await registerUser(baseUrl, 'charlie');

    const groupRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ name: 'Edit/Delete Group' }),
    });
    const { group } = await groupRes.json();

    const addBob = await fetch(`${baseUrl}/api/groups/${group.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ email: bob.email }),
    });
    const { member: bobMember } = await addBob.json();

    const addCharlie = await fetch(`${baseUrl}/api/groups/${group.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ email: charlie.email }),
    });
    const { member: charlieMember } = await addCharlie.json();

    // Bob creates an expense (Bob pays 2000 split with Alice)
    const createExp = await fetch(`${baseUrl}/api/groups/${group.id}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: bob.cookie },
      body: JSON.stringify({
        description: 'Coffee',
        totalPaise: 2000,
        paidByMemberId: bobMember.id,
        idempotencyKey: crypto.randomUUID(),
        splits: [
          { memberId: group.member_id, sharePaise: 1000 },
          { memberId: bobMember.id, sharePaise: 1000 },
        ],
      }),
    });
    const { expense: origExp } = await createExp.json();

    // Charlie (neither admin nor creator) cannot edit or delete
    const charlieEdit = await fetch(`${baseUrl}/api/groups/${group.id}/expenses/${origExp.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: charlie.cookie },
      body: JSON.stringify({
        description: 'Hack',
        totalPaise: 2000,
        paidByMemberId: bobMember.id,
        idempotencyKey: crypto.randomUUID(),
        splits: [
          { memberId: group.member_id, sharePaise: 1000 },
          { memberId: bobMember.id, sharePaise: 1000 },
        ],
      }),
    });
    assert.equal(charlieEdit.status, 403);

    const charlieDel = await fetch(`${baseUrl}/api/groups/${group.id}/expenses/${origExp.id}`, {
      method: 'DELETE',
      headers: { Cookie: charlie.cookie },
    });
    assert.equal(charlieDel.status, 403);

    // Bob edits his own expense -> voids old, keeps original created_at, creates new
    const editKey = crypto.randomUUID();
    const editPayload = {
      description: 'Coffee & Cake',
      totalPaise: 4000,
      paidByMemberId: bobMember.id,
      idempotencyKey: editKey,
      splits: [
        { memberId: group.member_id, sharePaise: 2000 },
        { memberId: bobMember.id, sharePaise: 2000 },
      ],
    };
    const editRes1 = await fetch(`${baseUrl}/api/groups/${group.id}/expenses/${origExp.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: bob.cookie },
      body: JSON.stringify(editPayload),
    });
    assert.equal(editRes1.status, 200);
    const { expense: editedExp } = await editRes1.json();
    assert.notEqual(editedExp.id, origExp.id);
    assert.equal(editedExp.description, 'Coffee & Cake');
    assert.equal(editedExp.created_at, origExp.created_at);

    // Submitting the same edit idempotencyKey twice changes nothing
    const editRes2 = await fetch(`${baseUrl}/api/groups/${group.id}/expenses/${origExp.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: bob.cookie },
      body: JSON.stringify(editPayload),
    });
    assert.equal(editRes2.status, 200);
    const { expense: editedExp2 } = await editRes2.json();
    assert.equal(editedExp2.id, editedExp.id);

    // List and pairwise-debts hide the voided original expense
    const listRes = await fetch(`${baseUrl}/api/groups/${group.id}/expenses`, {
      headers: { Cookie: alice.cookie },
    });
    const { expenses } = await listRes.json();
    assert.equal(expenses.length, 1);
    assert.equal(expenses[0].id, editedExp.id);

    const pairRes = await fetch(`${baseUrl}/api/groups/${group.id}/pairwise-debts`, {
      headers: { Cookie: alice.cookie },
    });
    const { pairs } = await pairRes.json();
    assert.equal(pairs.length, 1);
    assert.equal(pairs[0].amountPaise, 2000);

    // Admin Alice deletes (voids) the edited expense -> balances become 0
    const delRes1 = await fetch(`${baseUrl}/api/groups/${group.id}/expenses/${editedExp.id}`, {
      method: 'DELETE',
      headers: { Cookie: alice.cookie },
    });
    assert.equal(delRes1.status, 200);
    assert.equal((await delRes1.json()).voided, true);

    // Voiding twice changes nothing
    const delRes2 = await fetch(`${baseUrl}/api/groups/${group.id}/expenses/${editedExp.id}`, {
      method: 'DELETE',
      headers: { Cookie: alice.cookie },
    });
    assert.equal(delRes2.status, 200);
    assert.equal((await delRes2.json()).voided, false);

    const balRes = await fetch(`${baseUrl}/api/groups/${group.id}/balances`, {
      headers: { Cookie: alice.cookie },
    });
    const { balances } = await balRes.json();
    assert.ok(balances.every((b) => b.netPaise === 0));

    // Reversal entries exist and original ledger entries were never deleted
    const revCount = await db.query(
      `SELECT COUNT(*)::int AS cnt FROM ledger_entries WHERE group_id = $1 AND entry_type = 'REVERSAL'`,
      [group.id]
    );
    assert.equal(revCount.rows[0].cnt, 6);

    // Block edit and delete if expense includes a removed member
    const expWithCharlie = await fetch(`${baseUrl}/api/groups/${group.id}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({
        description: 'Train',
        totalPaise: 2000,
        paidByMemberId: group.member_id,
        idempotencyKey: crypto.randomUUID(),
        splits: [
          { memberId: group.member_id, sharePaise: 1000 },
          { memberId: charlieMember.id, sharePaise: 1000 },
        ],
      }),
    });
    const { expense: charlieExp } = await expWithCharlie.json();

    // Settle Charlie to 0 and remove Charlie
    await fetch(`${baseUrl}/api/groups/${group.id}/settlements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({
        fromMemberId: charlieMember.id,
        toMemberId: group.member_id,
        amountPaise: 1000,
        idempotencyKey: crypto.randomUUID(),
      }),
    });
    await fetch(`${baseUrl}/api/groups/${group.id}/members/${charlieMember.id}`, {
      method: 'DELETE',
      headers: { Cookie: alice.cookie },
    });

    const blockedDel = await fetch(`${baseUrl}/api/groups/${group.id}/expenses/${charlieExp.id}`, {
      method: 'DELETE',
      headers: { Cookie: alice.cookie },
    });
    assert.equal(blockedDel.status, 409);

    const blockedEdit = await fetch(`${baseUrl}/api/groups/${group.id}/expenses/${charlieExp.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({
        description: 'Train edited',
        totalPaise: 1000,
        paidByMemberId: group.member_id,
        idempotencyKey: crypto.randomUUID(),
        splits: [{ memberId: group.member_id, sharePaise: 1000 }],
      }),
    });
    assert.equal(blockedEdit.status, 409);
  });
});
