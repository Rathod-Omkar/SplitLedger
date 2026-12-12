import { apiFetch } from '../../api/client.js';

export function fetchGroupBalances(groupId) {
  return apiFetch(`/api/groups/${groupId}/balances`);
}

export function fetchSimplifiedDebts(groupId) {
  return apiFetch(`/api/groups/${groupId}/simplified-debts`);
}

export function fetchPairwiseDebts(groupId) {
  return apiFetch(`/api/groups/${groupId}/pairwise-debts`);
}

export function fetchGroupSettlements(groupId) {
  return apiFetch(`/api/groups/${groupId}/settlements`);
}

export function createGroupSettlement(groupId, payload) {
  return apiFetch(`/api/groups/${groupId}/settlements`, {
    method: 'POST',
    body: payload,
  });
}
