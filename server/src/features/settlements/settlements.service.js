import { pool, withTransaction } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';
import { assertPositivePaise, computePairwiseExpenseDebts, simplifyDebts } from '../../utils/money.js';
import { listActiveMembers, lockGroupForUpdate } from '../groups/groups.repository.js';
import { requireActiveMember } from '../groups/groups.service.js';
import {
  findSettlementByIdempotencyKey,
  getGroupBalancesFromLedger,
  insertSettlementIfNew,
  insertSettlementLedgerEntry,
  listExpenseDebtsByGroup,
  listSettlementsByGroup,
} from './settlements.repository.js';

export async function getGroupBalances({ groupId, userId }, db = pool) {
  await requireActiveMember(groupId, userId, db);

  const rows = await getGroupBalancesFromLedger(groupId, db);
  const balances = rows.map((r) => ({
    memberId: r.member_id,
    displayName: r.display_name,
    userId: r.user_id,
    netPaise: Number(r.net_paise),
  }));

  const sum = balances.reduce((acc, b) => acc + b.netPaise, 0);
  if (sum !== 0) {
    throw new AppError(
      `Ledger invariant violated: group balances sum to ${sum} instead of 0`,
      500,
      'LEDGER_IMBALANCE'
    );
  }

  return balances;
}

export async function getGroupSettlements({ groupId, userId }, db = pool) {
  await requireActiveMember(groupId, userId, db);
  return listSettlementsByGroup(groupId, db);
}

export async function createSettlement(
  { groupId, userId, fromMemberId, toMemberId, amountPaise, idempotencyKey },
  db = pool
) {
  const requesterMembership = await requireActiveMember(groupId, userId, db);
  assertPositivePaise(amountPaise, 'amountPaise');

  if (!fromMemberId || !toMemberId || String(fromMemberId) === String(toMemberId)) {
    throw new AppError('Payer and receiver must be different members', 400, 'VALIDATION_ERROR');
  }
  if (!idempotencyKey || typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
    throw new AppError('idempotencyKey is required', 400, 'VALIDATION_ERROR');
  }

  return withTransaction(async (tx) => {
    await lockGroupForUpdate(groupId, tx);

    const activeMembers = await listActiveMembers(groupId, tx);
    const activeSet = new Set(activeMembers.map((m) => String(m.id)));
    if (!activeSet.has(String(fromMemberId)) || !activeSet.has(String(toMemberId))) {
      throw new AppError('Both settlement parties must be active group members', 400, 'INVALID_MEMBER');
    }

    const inserted = await insertSettlementIfNew(
      {
        groupId,
        fromMemberId,
        toMemberId,
        amountPaise,
        idempotencyKey: idempotencyKey.trim(),
        createdByMemberId: requesterMembership.id,
      },
      tx
    );

    if (!inserted) {
      const existing = await findSettlementByIdempotencyKey(groupId, idempotencyKey.trim(), tx);
      return { settlement: existing, created: false };
    }

    await insertSettlementLedgerEntry(
      {
        groupId,
        memberId: fromMemberId,
        amountPaise,
        entryType: 'SETTLEMENT_PAID',
        settlementId: inserted.id,
      },
      tx
    );

    await insertSettlementLedgerEntry(
      {
        groupId,
        memberId: toMemberId,
        amountPaise: -amountPaise,
        entryType: 'SETTLEMENT_RECEIVED',
        settlementId: inserted.id,
      },
      tx
    );

    return { settlement: inserted, created: true };
  }, db);
}

export async function getSimplifiedDebts({ groupId, userId }, db = pool) {
  const balances = await getGroupBalances({ groupId, userId }, db);
  return simplifyDebts(balances);
}

export async function getPairwiseDebts({ groupId, userId }, db = pool) {
  await requireActiveMember(groupId, userId, db);
  const rows = await listExpenseDebtsByGroup(groupId, db);
  return computePairwiseExpenseDebts(rows);
}
