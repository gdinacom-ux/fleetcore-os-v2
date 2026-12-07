import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.ts';
import {
  createSuperAdminTenantController,
  impersonateTenantAdminController,
  listSuperAdminTenantsController,
  updateSuperAdminTenantController,
} from '../controllers/superadmin.controller.ts';

export const superAdminRouter = Router();

superAdminRouter.use(requireAuth);
superAdminRouter.use(requireRoles('super_admin'));

superAdminRouter.get('/tenants', listSuperAdminTenantsController);
superAdminRouter.post('/tenants', createSuperAdminTenantController);
superAdminRouter.patch('/tenants/:id', updateSuperAdminTenantController);
superAdminRouter.post('/tenants/:id/impersonate', impersonateTenantAdminController);
