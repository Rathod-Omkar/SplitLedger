import * as expensesService from './expenses.service.js';

export async function list(req, res, next) {
  try {
    const expenses = await expensesService.getGroupExpenses(
      { groupId: req.params.groupId, userId: req.user.id },
      req.app.locals.db
    );
    res.json({ expenses });
  } catch (err) {
    next(err);
  }
}

export async function create(req, res, next) {
  try {
    const { description, totalPaise, paidByMemberId, splits, idempotencyKey } = req.body;
    const { expense, created } = await expensesService.createExpense(
      {
        groupId: req.params.groupId,
        userId: req.user.id,
        description,
        totalPaise,
        paidByMemberId,
        splits,
        idempotencyKey,
      },
      req.app.locals.db
    );
    res.status(created ? 201 : 200).json({ expense });
  } catch (err) {
    next(err);
  }
}

export async function edit(req, res, next) {
  try {
    const { description, totalPaise, paidByMemberId, splits, idempotencyKey } = req.body;
    const { expense } = await expensesService.editExpense(
      {
        groupId: req.params.groupId,
        expenseId: req.params.expenseId,
        userId: req.user.id,
        description,
        totalPaise,
        paidByMemberId,
        splits,
        idempotencyKey,
      },
      req.app.locals.db
    );
    res.json({ expense });
  } catch (err) {
    next(err);
  }
}

export async function remove(req, res, next) {
  try {
    const result = await expensesService.deleteExpense(
      {
        groupId: req.params.groupId,
        expenseId: req.params.expenseId,
        userId: req.user.id,
      },
      req.app.locals.db
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
}
