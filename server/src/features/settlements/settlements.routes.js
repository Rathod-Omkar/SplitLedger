import { Router } from 'express';
import { authMiddleware } from '../../middleware/authMiddleware.js';
import * as settlementsController from './settlements.controller.js';

const router = Router({ mergeParams: true });

router.use(authMiddleware);

router.get('/balances', settlementsController.getBalances);
router.get('/simplified-debts', settlementsController.getSimplifiedDebts);
router.get('/pairwise-debts', settlementsController.getPairwiseDebts);
router.get('/settlements', settlementsController.listSettlements);
router.post('/settlements', settlementsController.createSettlement);

export default router;
