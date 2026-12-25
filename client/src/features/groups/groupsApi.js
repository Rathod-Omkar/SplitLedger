import { apiFetch } from '../../api/client.js';

export function fetchGroups() {
  return apiFetch('/api/groups');
}

export function fetchRecentActivity() {
  return apiFetch('/api/groups/activity');
}

export function createGroup(name) {
  return apiFetch('/api/groups', {
    method: 'POST',
    body: { name },
  });
}

export function fetchGroupDetails(groupId) {
  return apiFetch(`/api/groups/${groupId}`);
}

export function addGroupMember(groupId, { displayName, email }) {
  return apiFetch(`/api/groups/${groupId}/members`, {
    method: 'POST',
    body: { displayName, email },
  });
}

export function deleteGroup(groupId, confirmName) {
  return apiFetch(`/api/groups/${groupId}`, {
    method: 'DELETE',
    body: { confirmName },
  });
}

export function removeGroupMember(groupId, memberId) {
  return apiFetch(`/api/groups/${groupId}/members/${memberId}`, {
    method: 'DELETE',
  });
}
