import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.ts';
import { restoreTenantBackup } from '../controllers/backup.controller.ts';
import {
  createSuperAdminTenantController,
  impersonateTenantAdminController,
  listSuperAdminTenantsController,
  updateSuperAdminTenantController,
} from '../controllers/superadmin.controller.ts';

export const tenantRouter = Router();

tenantRouter.use(requireAuth);
tenantRouter.post('/restore', requireRoles('tenant_admin', 'super_admin'), restoreTenantBackup);

tenantRouter.use(requireRoles('super_admin'));

tenantRouter.get('/', listSuperAdminTenantsController);
tenantRouter.post('/', createSuperAdminTenantController);
tenantRouter.patch('/:id', updateSuperAdminTenantController);
tenantRouter.post('/:id/impersonate', impersonateTenantAdminController);
