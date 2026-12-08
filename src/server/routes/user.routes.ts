import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.ts';
import {
  createUserController,
  deleteUserController,
  listUsersController,
  resetUserPassword,
  updateUserController,
} from '../controllers/user.controller.ts';

export const userRouter = Router();

userRouter.use(requireAuth);

userRouter.get('/', requireRoles('tenant_admin', 'mechanic', 'super_admin'), listUsersController);
userRouter.post('/', requireRoles('tenant_admin', 'super_admin'), createUserController);
userRouter.put('/:id', requireRoles('tenant_admin', 'super_admin'), updateUserController);
userRouter.patch('/:id', requireRoles('tenant_admin', 'super_admin'), updateUserController);
userRouter.delete('/:id', requireRoles('tenant_admin', 'super_admin'), deleteUserController);
userRouter.post('/:id/reset-password', requireRoles('tenant_admin', 'super_admin'), resetUserPassword);
