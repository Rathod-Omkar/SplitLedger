import { AppError } from '../middleware/errorHandler.js';

export function assertPositivePaise(value, fieldName = 'amountPaise') {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new AppError(`${fieldName} must be a positive integer in paise`, 400, 'INVALID_MONEY');
  }
  return value;
}

export function assertNonNegativePaise(value, fieldName = 'sharePaise') {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new AppError(
      `${fieldName} must be a non-negative integer in paise`,
      400,
      'INVALID_MONEY'
    );
  }
  return value;
}

/**
 * Split an integer paise total equally across `count` participants.
 * Distributes any remainder 1 paise at a time to the first participants
 * so the returned array always sums exactly to `totalPaise`.
 */
export function splitEquallyPaise(totalPaise, count) {
  assertPositivePaise(totalPaise, 'totalPaise');
  if (!Number.isInteger(count) || count <= 0) {
    throw new AppError('At least one participant is required', 400, 'VALIDATION_ERROR');
  }

  const base = Math.floor(totalPaise / count);
  const remainder = totalPaise % count;
  return Array.from({ length: count }, (_, idx) => base + (idx < remainder ? 1 : 0));
}

/**
 * Validate that splits have unique users, non-negative integer paise,
 * and sum exactly to `totalPaise`.
 */
export function assertSplitsMatchTotal(totalPaise, splits) {
  assertPositivePaise(totalPaise, 'totalPaise');

  if (!Array.isArray(splits) || splits.length === 0) {
    throw new AppError('At least one split is required', 400, 'VALIDATION_ERROR');
  }

  const seenMembers = new Set();
  let sum = 0;

  for (const split of splits) {
    const memberId = String(split.memberId);
    if (seenMembers.has(memberId)) {
      throw new AppError('Duplicate member in splits', 400, 'VALIDATION_ERROR');
    }
    seenMembers.add(memberId);
    assertNonNegativePaise(split.sharePaise, 'sharePaise');
    sum += split.sharePaise;
  }

  if (sum !== totalPaise) {
    throw new AppError(
      `Splits sum (${sum} paise) must equal total (${totalPaise} paise)`,
      400,
      'SPLIT_MISMATCH'
    );
  }
}

/**
 * Given zero-sum member balances [{ memberId, displayName, netPaise }], compute a minimal
 * list of transfers [{ fromMemberId, fromName, toMemberId, toName, amountPaise }]
 * using greedy debtor-to-creditor matching.
 */
export function simplifyDebts(balances) {
  const debtors = balances
    .filter((b) => b.netPaise < 0)
    .map((b) => ({ memberId: b.memberId, displayName: b.displayName, remaining: -b.netPaise }))
    .sort((a, b) => b.remaining - a.remaining);

  const creditors = balances
    .filter((b) => b.netPaise > 0)
    .map((b) => ({ memberId: b.memberId, displayName: b.displayName, remaining: b.netPaise }))
    .sort((a, b) => b.remaining - a.remaining);

  const transfers = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const amountPaise = Math.min(debtor.remaining, creditor.remaining);

    if (amountPaise > 0) {
      transfers.push({
        fromMemberId: debtor.memberId,
        fromName: debtor.displayName,
        toMemberId: creditor.memberId,
        toName: creditor.displayName,
        amountPaise,
      });
    }

    debtor.remaining -= amountPaise;
    creditor.remaining -= amountPaise;

    if (debtor.remaining === 0) i += 1;
    if (creditor.remaining === 0) j += 1;
  }

  return transfers;
}

/**
 * Compute netted person-to-person debts from expense split rows only.
 * Input rows: [{ expense_id, description, paid_by_member_id, paid_by_name,
 *                debtor_member_id, debtor_name, share_paise }]
 * Returns [{ fromMemberId, fromName, toMemberId, toName, amountPaise, expenses }]
 */
export function computePairwiseExpenseDebts(rows) {
  const pairs = new Map();

  for (const row of rows) {
    const sharePaise = Number(row.share_paise);
    if (sharePaise <= 0) continue;

    const payerId = String(row.paid_by_member_id);
    const debtorId = String(row.debtor_member_id);
    if (payerId === debtorId) continue;

    const [lowId, highId] =
      BigInt(debtorId) < BigInt(payerId) ? [debtorId, payerId] : [payerId, debtorId];
    const key = `${lowId}:${highId}`;

    if (!pairs.has(key)) {
      const lowName = debtorId === lowId ? row.debtor_name : row.paid_by_name;
      const highName = debtorId === highId ? row.debtor_name : row.paid_by_name;
      pairs.set(key, {
        lowId,
        lowName,
        highId,
        highName,
        // Positive = low owes high; negative = high owes low
        netLowToHigh: 0,
        expenses: [],
      });
    }

    const pair = pairs.get(key);
    if (debtorId === lowId) {
      pair.netLowToHigh += sharePaise;
    } else {
      pair.netLowToHigh -= sharePaise;
    }

    pair.expenses.push({
      expenseId: row.expense_id,
      description: row.description,
      fromMemberId: row.debtor_member_id,
      fromName: row.debtor_name,
      toMemberId: row.paid_by_member_id,
      toName: row.paid_by_name,
      amountPaise: sharePaise,
    });
  }

  const result = [];
  for (const pair of pairs.values()) {
    if (pair.netLowToHigh === 0) continue;
    const lowOwesHigh = pair.netLowToHigh > 0;
    result.push({
      fromMemberId: lowOwesHigh ? pair.lowId : pair.highId,
      fromName: lowOwesHigh ? pair.lowName : pair.highName,
      toMemberId: lowOwesHigh ? pair.highId : pair.lowId,
      toName: lowOwesHigh ? pair.highName : pair.lowName,
      amountPaise: Math.abs(pair.netLowToHigh),
      expenses: pair.expenses,
    });
  }

  return result;
}
