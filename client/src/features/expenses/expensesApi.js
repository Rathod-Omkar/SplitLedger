import { apiFetch } from '../../api/client.js';

export function fetchGroupExpenses(groupId) {
  return apiFetch(`/api/groups/${groupId}/expenses`);
}

export function createGroupExpense(groupId, payload) {
  return apiFetch(`/api/groups/${groupId}/expenses`, {
    method: 'POST',
    body: payload,
  });
}
