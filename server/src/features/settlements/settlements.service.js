import { pool, withTransaction } from '../../db/pool.js';
import { AppError } from '../../middleware/errorHandler.js';
import { assertPositivePaise, simplifyDebts } from '../../utils/money.js';
import { listActiveMembers } from '../groups/groups.repository.js';
import { requireActiveMember } from '../groups/groups.service.js';
import {
  findSettlementByIdempotencyKey,
  getGroupBalancesFromLedger,
  insertSettlementIfNew,
  insertSettlementLedgerEntry,
  listSettlementsByGroup,
} from './settlements.repository.js';

export async function getGroupBalances({ groupId, userId }, db = pool) {
  await requireActiveMember(groupId, userId, db);

  const rows = await getGroupBalancesFromLedger(groupId, db);
  const balances = rows.map((r) => ({
    userId: r.user_id,
    name: r.name,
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
  { groupId, userId, fromUserId, toUserId, amountPaise, idempotencyKey },
  db = pool
) {
  await requireActiveMember(groupId, userId, db);
  assertPositivePaise(amountPaise, 'amountPaise');

  if (!fromUserId || !toUserId || String(fromUserId) === String(toUserId)) {
    throw new AppError('Payer and receiver must be different members', 400, 'VALIDATION_ERROR');
  }
  if (!idempotencyKey || typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
    throw new AppError('idempotencyKey is required', 400, 'VALIDATION_ERROR');
  }

  const activeMembers = await listActiveMembers(groupId, db);
  const activeSet = new Set(activeMembers.map((m) => String(m.id)));
  if (!activeSet.has(String(fromUserId)) || !activeSet.has(String(toUserId))) {
    throw new AppError('Both settlement parties must be active group members', 400, 'INVALID_MEMBER');
  }

  return withTransaction(async (tx) => {
    const inserted = await insertSettlementIfNew(
      {
        groupId,
        fromUserId,
        toUserId,
        amountPaise,
        idempotencyKey: idempotencyKey.trim(),
        createdBy: userId,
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
        userId: fromUserId,
        amountPaise,
        entryType: 'SETTLEMENT_PAID',
        settlementId: inserted.id,
      },
      tx
    );

    await insertSettlementLedgerEntry(
      {
        groupId,
        userId: toUserId,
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
