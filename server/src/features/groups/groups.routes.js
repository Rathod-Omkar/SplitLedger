import { Router } from 'express';
import { authMiddleware } from '../../middleware/authMiddleware.js';
import * as groupsController from './groups.controller.js';

const router = Router();

router.use(authMiddleware);

router.get('/', groupsController.list);
router.get('/activity', groupsController.activity);
router.post('/', groupsController.create);
router.get('/:groupId', groupsController.getOne);
router.delete('/:groupId', groupsController.remove);
router.post('/:groupId/members', groupsController.addMember);
router.delete('/:groupId/members/:memberId', groupsController.removeMember);

export default router;
