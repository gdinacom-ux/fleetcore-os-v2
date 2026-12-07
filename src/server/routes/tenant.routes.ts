import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.ts';
import {
  createSuperAdminTenantController,
  impersonateTenantAdminController,
  listSuperAdminTenantsController,
  updateSuperAdminTenantController,
} from '../controllers/superadmin.controller.ts';

export const tenantRouter = Router();

tenantRouter.use(requireAuth);
tenantRouter.use(requireRoles('super_admin'));

tenantRouter.get('/', listSuperAdminTenantsController);
tenantRouter.post('/', createSuperAdminTenantController);
tenantRouter.patch('/:id', updateSuperAdminTenantController);
tenantRouter.post('/:id/impersonate', impersonateTenantAdminController);
