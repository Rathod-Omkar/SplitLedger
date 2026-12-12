import { pool, withTransaction } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';
import { findUserByEmail } from '../auth/auth.repository.js';
import {
  findGroupById,
  findMembership,
  insertGroup,
  insertGroupMember,
  listActiveMembers,
  listGroupsForUser,
  reactivateGroupMember,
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
    const group = await insertGroup({ name: name.trim(), createdBy: userId }, tx);
    await insertGroupMember({ groupId: group.id, userId, role: 'admin' }, tx);
    return { ...group, role: 'admin' };
  }, db);
}

export async function getUserGroups(userId, db = pool) {
  return listGroupsForUser(userId, db);
}

export async function getGroupDetails({ groupId, userId }, db = pool) {
  const validGroupId = parseGroupId(groupId);
  const membership = await requireActiveMember(validGroupId, userId, db);
  const group = await findGroupById(validGroupId, db);
  const members = await listActiveMembers(validGroupId, db);
  return { group: { ...group, role: membership.role }, members };
}

export async function addMemberByEmail({ groupId, requesterId, email }, db = pool) {
  const validGroupId = parseGroupId(groupId);
  const requesterMembership = await requireActiveMember(validGroupId, requesterId, db);

  if (requesterMembership.role !== 'admin') {
    throw new AppError('Only group admins can add members', 403, 'FORBIDDEN');
  }

  if (!email || typeof email !== 'string' || !email.trim()) {
    throw new AppError('Member email is required', 400, 'VALIDATION_ERROR');
  }

  const targetUser = await findUserByEmail(email.trim(), db);
  if (!targetUser) {
    throw new AppError('No registered user found with that email', 404, 'USER_NOT_FOUND');
  }

  const existing = await findMembership(validGroupId, targetUser.id, db);
  if (existing && existing.left_at === null) {
    throw new AppError('User is already a member of this group', 409, 'ALREADY_MEMBER');
  }

  if (existing && existing.left_at !== null) {
    await reactivateGroupMember({ groupId: validGroupId, userId: targetUser.id }, db);
  } else {
    await insertGroupMember({ groupId: validGroupId, userId: targetUser.id, role: 'member' }, db);
  }

  return {
    id: targetUser.id,
    name: targetUser.name,
    email: targetUser.email,
    role: 'member',
  };
}
