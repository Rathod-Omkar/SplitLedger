import * as settlementsService from './settlements.service.js';

export async function getBalances(req, res, next) {
  try {
    const balances = await settlementsService.getGroupBalances(
      { groupId: req.params.groupId, userId: req.user.id },
      req.app.locals.db
    );
    res.json({ balances });
  } catch (err) {
    next(err);
  }
}

export async function listSettlements(req, res, next) {
  try {
    const settlements = await settlementsService.getGroupSettlements(
      { groupId: req.params.groupId, userId: req.user.id },
      req.app.locals.db
    );
    res.json({ settlements });
  } catch (err) {
    next(err);
  }
}

export async function createSettlement(req, res, next) {
  try {
    const { fromMemberId, toMemberId, amountPaise, idempotencyKey } = req.body;
    const { settlement, created } = await settlementsService.createSettlement(
      {
        groupId: req.params.groupId,
        userId: req.user.id,
        fromMemberId,
        toMemberId,
        amountPaise,
        idempotencyKey,
      },
      req.app.locals.db
    );
    res.status(created ? 201 : 200).json({ settlement });
  } catch (err) {
    next(err);
  }
}

export async function getSimplifiedDebts(req, res, next) {
  try {
    const transfers = await settlementsService.getSimplifiedDebts(
      { groupId: req.params.groupId, userId: req.user.id },
      req.app.locals.db
    );
    res.json({ transfers });
  } catch (err) {
    next(err);
  }
}

export async function getPairwiseDebts(req, res, next) {
  try {
    const pairs = await settlementsService.getPairwiseDebts(
      { groupId: req.params.groupId, userId: req.user.id },
      req.app.locals.db
    );
    res.json({ pairs });
  } catch (err) {
    next(err);
  }
}
