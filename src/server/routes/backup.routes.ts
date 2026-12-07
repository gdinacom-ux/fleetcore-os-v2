import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.ts';
import { exportTenantBackupController, restoreTenantBackup } from '../controllers/backup.controller.ts';

export const backupRouter = Router();

backupRouter.use(requireAuth);
backupRouter.use(requireRoles('tenant_admin', 'super_admin'));

backupRouter.get('/', exportTenantBackupController);

export const restoreRouter = Router();

restoreRouter.use(requireAuth);
restoreRouter.use(requireRoles('tenant_admin', 'super_admin'));

restoreRouter.post('/', restoreTenantBackup);
