import { Router } from 'express';
import { authMiddleware } from '../../middleware/authMiddleware.js';
import * as expensesController from './expenses.controller.js';

const router = Router({ mergeParams: true });

router.use(authMiddleware);

router.get('/', expensesController.list);
router.post('/', expensesController.create);

export default router;
