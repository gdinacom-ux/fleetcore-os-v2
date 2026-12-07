import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.ts';
import { exportTenantBackupController } from '../controllers/backup.controller.ts';

export const backupRouter = Router();

backupRouter.use(requireAuth);
backupRouter.use(requireRoles('tenant_admin', 'super_admin'));

backupRouter.get('/', exportTenantBackupController);
