import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.ts';
import { exportDashboardCsv, getExecutiveDashboard } from '../controllers/dashboard.controller.ts';

export const dashboardRouter = Router();

dashboardRouter.use(requireAuth);
dashboardRouter.use(requireRoles('tenant_admin', 'mechanic'));

dashboardRouter.get('/', (req, res, next) => {
  void getExecutiveDashboard(req, res).catch(next);
});

dashboardRouter.get('/export.csv', (req, res, next) => {
  void exportDashboardCsv(req, res).catch(next);
});
