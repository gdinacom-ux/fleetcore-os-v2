import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.ts';
import {
  getTenantBrandingController,
  updateTenantBrandingController,
  uploadTenantLogoController,
} from '../controllers/branding.controller.ts';

export const brandingRouter = Router();

brandingRouter.use(requireAuth);

brandingRouter.get('/', getTenantBrandingController);
brandingRouter.put('/', requireRoles('tenant_admin', 'super_admin'), updateTenantBrandingController);
brandingRouter.patch('/', requireRoles('tenant_admin', 'super_admin'), updateTenantBrandingController);
brandingRouter.post('/logo', requireRoles('tenant_admin', 'super_admin'), uploadTenantLogoController);
