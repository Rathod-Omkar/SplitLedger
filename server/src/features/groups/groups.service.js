import { pool, withTransaction } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';
import { findUserByEmail, findUserById } from '../auth/auth.repository.js';
import { getGroupBalancesFromLedger } from '../settlements/settlements.repository.js';
import {
  deleteGroupAndAllRecords,
  deleteMemberRow,
  enableLedgerDeleteInTx,
  findGroupById,
  findMemberByIdInGroup,
  findMembership,
  getMemberBalanceInGroup,
  insertGroup,
  insertGroupMember,
  listActiveMembers,
  listGroupsForUser,
  listRecentActivityForUser,
  lockGroupForUpdate,
  memberHasAnyRecords,
  reactivateGroupMember,
  softRemoveMemberRow,
} from './groups.repository.js';

function parseGroupId(rawId) {
  if (!/^\d+$/.test(String(rawId))) {
    throw new AppError('Invalid group ID', 400, 'VALIDATION_ERROR');
  }
  return rawId;
}

export async function requireActiveMember(groupId, userId, db = pool) {
  const membership = await findMembership(groupId, userId, db);
  if (!membership || membership.left_at !== null) {
    throw new AppError('You do not have access to this group', 403, 'FORBIDDEN');
  }
  return membership;
}

export async function createGroup({ name, userId }, db = pool) {
  if (!name || typeof name !== 'string' || name.trim().length < 2) {
    throw new AppError('Group name must be at least 2 characters', 400, 'VALIDATION_ERROR');
  }

  return withTransaction(async (tx) => {
    const user = await findUserById(userId, tx);
    const group = await insertGroup({ name: name.trim(), createdBy: userId }, tx);
    const member = await insertGroupMember(
      { groupId: group.id, userId, displayName: user.name, role: 'admin' },
      tx
    );
    return { ...group, role: 'admin', member_id: member.id };
  }, db);
}

export async function getUserGroups(userId, db = pool) {
  return listGroupsForUser(userId, db);
}

export async function getRecentActivity(userId, db = pool) {
  const rows = await listRecentActivityForUser(userId, 8, db);
  return rows.map((r) => {
    const totalPaise = Number(r.total_paise);
    const mySharePaise = Number(r.my_share_paise);
    const iPaid = String(r.paid_by_member_id) === String(r.my_member_id);
    const myNetPaise = iPaid ? totalPaise - mySharePaise : -mySharePaise;
    return {
      expenseId: r.expense_id,
      groupId: r.group_id,
      groupName: r.group_name,
      description: r.description,
      totalPaise,
      paidByName: r.paid_by_name,
      iPaid,
      myNetPaise,
      createdAt: r.created_at,
    };
  });
}

export async function getGroupDetails({ groupId, userId }, db = pool) {
  const validGroupId = parseGroupId(groupId);
  const membership = await requireActiveMember(validGroupId, userId, db);
  const group = await findGroupById(validGroupId, db);
  const members = await listActiveMembers(validGroupId, db);
  return { group: { ...group, role: membership.role, member_id: membership.id }, members };
}

export async function addMember({ groupId, requesterId, displayName, email }, db = pool) {
  const validGroupId = parseGroupId(groupId);
  const requesterMembership = await requireActiveMember(validGroupId, requesterId, db);

  if (requesterMembership.role !== 'admin') {
    throw new AppError('Only group admins can add members', 403, 'FORBIDDEN');
  }

  const trimmedEmail = typeof email === 'string' ? email.trim() : '';
  const trimmedName = typeof displayName === 'string' ? displayName.trim() : '';

  if (trimmedEmail) {
    const targetUser = await findUserByEmail(trimmedEmail, db);
    if (!targetUser) {
      throw new AppError('No registered user found with that email', 404, 'USER_NOT_FOUND');
    }

    const existing = await findMembership(validGroupId, targetUser.id, db);
    if (existing && existing.left_at === null) {
      throw new AppError('User is already a member of this group', 409, 'ALREADY_MEMBER');
    }

    const saved =
      existing && existing.left_at !== null
        ? await reactivateGroupMember({ groupId: validGroupId, userId: targetUser.id }, db)
        : await insertGroupMember(
            {
              groupId: validGroupId,
              userId: targetUser.id,
              displayName: trimmedName || targetUser.name,
              role: 'member',
            },
            db
          );

    return {
      id: saved.id,
      group_id: saved.group_id,
      user_id: targetUser.id,
      display_name: saved.display_name,
      email: targetUser.email,
      role: saved.role,
    };
  }

  if (!trimmedName) {
    throw new AppError('Member name or email is required', 400, 'VALIDATION_ERROR');
  }

  const saved = await insertGroupMember(
    {
      groupId: validGroupId,
      userId: null,
      displayName: trimmedName,
      role: 'member',
    },
    db
  );

  return {
    id: saved.id,
    group_id: saved.group_id,
    user_id: null,
    display_name: saved.display_name,
    email: null,
    role: saved.role,
  };
}

export async function deleteGroupPermanently(
  { groupId, userId, confirmName },
  db = pool,
  { onBeforeGroupRowDelete } = {}
) {
  const validGroupId = parseGroupId(groupId);

  return withTransaction(async (tx) => {
    const group = await lockGroupForUpdate(validGroupId, tx);
    if (!group) {
      throw new AppError('Group not found', 404, 'NOT_FOUND');
    }

    const membership = await requireActiveMember(validGroupId, userId, tx);
    if (membership.role !== 'admin') {
      throw new AppError('Only group admins can delete this group', 403, 'FORBIDDEN');
    }

    if (typeof confirmName !== 'string' || confirmName.trim() !== group.name) {
      throw new AppError('Group name confirmation does not match', 400, 'VALIDATION_ERROR');
    }

    const balances = await getGroupBalancesFromLedger(validGroupId, tx);
    const hasNonZero = balances.some((b) => Number(b.net_paise) !== 0);
    if (hasNonZero) {
      throw new AppError(
        'All balances must be zero before deleting this group',
        409,
        'NON_ZERO_BALANCES'
      );
    }

    await enableLedgerDeleteInTx(tx);
    await deleteGroupAndAllRecords(validGroupId, tx, onBeforeGroupRowDelete);
    return { ok: true };
  }, db);
}

export async function removeMember({ groupId, requesterId, memberId }, db = pool) {
  const validGroupId = parseGroupId(groupId);
  if (!/^\d+$/.test(String(memberId))) {
    throw new AppError('Invalid member ID', 400, 'VALIDATION_ERROR');
  }

  return withTransaction(async (tx) => {
    const group = await lockGroupForUpdate(validGroupId, tx);
    if (!group) {
      throw new AppError('Group not found', 404, 'NOT_FOUND');
    }

    const requesterMembership = await requireActiveMember(validGroupId, requesterId, tx);
    if (requesterMembership.role !== 'admin') {
      throw new AppError('Only group admins can remove members', 403, 'FORBIDDEN');
    }

    const target = await findMemberByIdInGroup(validGroupId, memberId, tx);
    if (!target || target.left_at !== null) {
      throw new AppError('Active member not found in this group', 404, 'MEMBER_NOT_FOUND');
    }

    if (String(target.id) === String(requesterMembership.id)) {
      throw new AppError('Admins cannot remove themselves', 400, 'CANNOT_REMOVE_SELF');
    }

    const netPaise = await getMemberBalanceInGroup(validGroupId, target.id, tx);
    if (netPaise !== 0) {
      throw new AppError(
        'Member balance must be zero before removing them',
        409,
        'NON_ZERO_BALANCE'
      );
    }

    const hasRecords = await memberHasAnyRecords(validGroupId, target.id, tx);
    if (hasRecords) {
      await softRemoveMemberRow(validGroupId, target.id, tx);
      return { action: 'left', memberId: target.id };
    }

    await deleteMemberRow(validGroupId, target.id, tx);
    return { action: 'deleted', memberId: target.id };
  }, db);
}
