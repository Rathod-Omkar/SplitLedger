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

  const seenUsers = new Set();
  let sum = 0;

  for (const split of splits) {
    const userId = String(split.userId);
    if (seenUsers.has(userId)) {
      throw new AppError('Duplicate user in splits', 400, 'VALIDATION_ERROR');
    }
    seenUsers.add(userId);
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
 * Given zero-sum member balances [{ userId, name, netPaise }], compute a minimal
 * list of transfers [{ fromUserId, fromName, toUserId, toName, amountPaise }]
 * using greedy debtor-to-creditor matching.
 */
export function simplifyDebts(balances) {
  const debtors = balances
    .filter((b) => b.netPaise < 0)
    .map((b) => ({ userId: b.userId, name: b.name, remaining: -b.netPaise }))
    .sort((a, b) => b.remaining - a.remaining);

  const creditors = balances
    .filter((b) => b.netPaise > 0)
    .map((b) => ({ userId: b.userId, name: b.name, remaining: b.netPaise }))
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
        fromUserId: debtor.userId,
        fromName: debtor.name,
        toUserId: creditor.userId,
        toName: creditor.name,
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
