import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { createApp } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import { deleteGroupPermanently } from '../src/features/groups/groups.service.js';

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

  it('deletes group permanently only for admin when balances are zero, keeps ledger protected, and rolls back on midway failure', async () => {
    const alice = await registerAndGetCookie(baseUrl, 'alice');
    const bob = await registerAndGetCookie(baseUrl, 'bob');

    const createRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ name: 'Delete Me' }),
    });
    const { group } = await createRes.json();

    const addBobRes = await fetch(`${baseUrl}/api/groups/${group.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ email: bob.email }),
    });
    const { member: bobMember } = await addBobRes.json();

    // Add an expense so balances are non-zero (Alice +5000, Bob -5000)
    await fetch(`${baseUrl}/api/groups/${group.id}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({
        description: 'Lunch',
        totalPaise: 10000,
        paidByMemberId: group.member_id,
        idempotencyKey: crypto.randomUUID(),
        splits: [
          { memberId: group.member_id, sharePaise: 5000 },
          { memberId: bobMember.id, sharePaise: 5000 },
        ],
      }),
    });

    // Non-admin Bob cannot delete
    const bobDel = await fetch(`${baseUrl}/api/groups/${group.id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Cookie: bob.cookie },
      body: JSON.stringify({ confirmName: 'Delete Me' }),
    });
    assert.equal(bobDel.status, 403);

    // Admin cannot delete while balances are non-zero
    const nonZeroDel = await fetch(`${baseUrl}/api/groups/${group.id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ confirmName: 'Delete Me' }),
    });
    assert.equal(nonZeroDel.status, 409);

    // Direct UPDATE and unflagged DELETE on ledger_entries are still blocked
    await assert.rejects(
      db.query('UPDATE ledger_entries SET amount_paise = 1 WHERE group_id = $1', [group.id]),
      /ledger_entries is append-only: UPDATE is not allowed/
    );
    await assert.rejects(
      db.query('DELETE FROM ledger_entries WHERE group_id = $1', [group.id]),
      /ledger_entries is append-only: DELETE is not allowed/
    );

    // Settle up to zero
    await fetch(`${baseUrl}/api/groups/${group.id}/settlements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({
        fromMemberId: bobMember.id,
        toMemberId: group.member_id,
        amountPaise: 5000,
        idempotencyKey: crypto.randomUUID(),
      }),
    });

    // Wrong confirmName fails with 400
    const wrongNameDel = await fetch(`${baseUrl}/api/groups/${group.id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ confirmName: 'Wrong Name' }),
    });
    assert.equal(wrongNameDel.status, 400);

    // Midway failure after deleting ledger_entries/expenses/members rolls back everything
    await assert.rejects(
      deleteGroupPermanently(
        { groupId: group.id, userId: alice.user.id, confirmName: 'Delete Me' },
        db,
        {
          onBeforeGroupRowDelete: async () => {
            throw new Error('Simulated crash midway');
          },
        }
      ),
      /Simulated crash midway/
    );

    const afterRollbackLedger = await db.query(
      'SELECT COUNT(*)::int AS cnt FROM ledger_entries WHERE group_id = $1',
      [group.id]
    );
    assert.ok(afterRollbackLedger.rows[0].cnt > 0);
    const afterRollbackGroup = await db.query('SELECT id FROM groups WHERE id = $1', [group.id]);
    assert.equal(afterRollbackGroup.rows.length, 1);

    // Now delete succeeds cleanly and removes all records
    const delRes = await fetch(`${baseUrl}/api/groups/${group.id}`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ confirmName: 'Delete Me' }),
    });
    assert.equal(delRes.status, 200);

    const remainingGroup = await db.query('SELECT id FROM groups WHERE id = $1', [group.id]);
    assert.equal(remainingGroup.rows.length, 0);
    const remainingLedger = await db.query(
      'SELECT COUNT(*)::int AS cnt FROM ledger_entries WHERE group_id = $1',
      [group.id]
    );
    assert.equal(remainingLedger.rows[0].cnt, 0);
  });

  it('removes members safely: admin-only, blocks self/non-zero, hard-deletes vs soft-leaves, blocks removed in new txns, and re-adds cleanly', async () => {
    const alice = await registerAndGetCookie(baseUrl, 'alice');
    const bob = await registerAndGetCookie(baseUrl, 'bob');

    const createRes = await fetch(`${baseUrl}/api/groups`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ name: 'Remove Test' }),
    });
    const { group } = await createRes.json();

    // Add Bob (registered) and Rohan (accountless)
    const addBob = await fetch(`${baseUrl}/api/groups/${group.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ email: bob.email }),
    });
    const { member: bobMember } = await addBob.json();

    const addRohan = await fetch(`${baseUrl}/api/groups/${group.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ displayName: 'Rohan' }),
    });
    const { member: rohanMember } = await addRohan.json();

    // Non-admin Bob cannot remove Rohan
    const bobRemoveRohan = await fetch(`${baseUrl}/api/groups/${group.id}/members/${rohanMember.id}`, {
      method: 'DELETE',
      headers: { Cookie: bob.cookie },
    });
    assert.equal(bobRemoveRohan.status, 403);

    // Admin Alice cannot remove herself
    const selfRemove = await fetch(`${baseUrl}/api/groups/${group.id}/members/${group.member_id}`, {
      method: 'DELETE',
      headers: { Cookie: alice.cookie },
    });
    assert.equal(selfRemove.status, 400);

    // Rohan has no records at all -> hard delete
    const removeRohan = await fetch(`${baseUrl}/api/groups/${group.id}/members/${rohanMember.id}`, {
      method: 'DELETE',
      headers: { Cookie: alice.cookie },
    });
    assert.equal(removeRohan.status, 200);
    const removeRohanBody = await removeRohan.json();
    assert.equal(removeRohanBody.action, 'deleted');

    const rohanRow = await db.query('SELECT id FROM group_members WHERE id = $1', [rohanMember.id]);
    assert.equal(rohanRow.rows.length, 0);

    // Give Bob an expense then settle it so Bob has historical records and zero balance
    await fetch(`${baseUrl}/api/groups/${group.id}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({
        description: 'Tea',
        totalPaise: 2000,
        paidByMemberId: group.member_id,
        idempotencyKey: crypto.randomUUID(),
        splits: [
          { memberId: group.member_id, sharePaise: 1000 },
          { memberId: bobMember.id, sharePaise: 1000 },
        ],
      }),
    });

    // Cannot remove Bob while balance is non-zero
    const nonZeroRemove = await fetch(`${baseUrl}/api/groups/${group.id}/members/${bobMember.id}`, {
      method: 'DELETE',
      headers: { Cookie: alice.cookie },
    });
    assert.equal(nonZeroRemove.status, 409);

    // Settle Bob's balance to zero
    await fetch(`${baseUrl}/api/groups/${group.id}/settlements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({
        fromMemberId: bobMember.id,
        toMemberId: group.member_id,
        amountPaise: 1000,
        idempotencyKey: crypto.randomUUID(),
      }),
    });

    // Now removing Bob sets left_at (soft leave) because Bob has records
    const softRemove = await fetch(`${baseUrl}/api/groups/${group.id}/members/${bobMember.id}`, {
      method: 'DELETE',
      headers: { Cookie: alice.cookie },
    });
    assert.equal(softRemove.status, 200);
    const softBody = await softRemove.json();
    assert.equal(softBody.action, 'left');

    const bobRow = await db.query('SELECT left_at FROM group_members WHERE id = $1', [bobMember.id]);
    assert.ok(bobRow.rows[0].left_at !== null);

    // Removed Bob cannot be used in new expenses or settlements
    const expWithRemoved = await fetch(`${baseUrl}/api/groups/${group.id}/expenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({
        description: 'Blocked',
        totalPaise: 1000,
        paidByMemberId: group.member_id,
        idempotencyKey: crypto.randomUUID(),
        splits: [{ memberId: bobMember.id, sharePaise: 1000 }],
      }),
    });
    assert.equal(expWithRemoved.status, 400);

    const settleWithRemoved = await fetch(`${baseUrl}/api/groups/${group.id}/settlements`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({
        fromMemberId: bobMember.id,
        toMemberId: group.member_id,
        amountPaise: 500,
        idempotencyKey: crypto.randomUUID(),
      }),
    });
    assert.equal(settleWithRemoved.status, 400);

    // Re-adding registered Bob clears left_at and keeps the same member id (no duplicate)
    const reAddBob = await fetch(`${baseUrl}/api/groups/${group.id}/members`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: alice.cookie },
      body: JSON.stringify({ email: bob.email }),
    });
    assert.equal(reAddBob.status, 201);
    const { member: reAdded } = await reAddBob.json();
    assert.equal(reAdded.id, bobMember.id);

    const bobRowAfter = await db.query('SELECT left_at FROM group_members WHERE id = $1', [bobMember.id]);
    assert.equal(bobRowAfter.rows[0].left_at, null);
  });
});
