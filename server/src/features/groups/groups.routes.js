import { Router } from 'express';
import { authMiddleware } from '../../middleware/authMiddleware.js';
import * as groupsController from './groups.controller.js';

const router = Router();

router.use(authMiddleware);

router.get('/', groupsController.list);
router.post('/', groupsController.create);
router.get('/:groupId', groupsController.getOne);
router.post('/:groupId/members', groupsController.addMember);

export default router;
