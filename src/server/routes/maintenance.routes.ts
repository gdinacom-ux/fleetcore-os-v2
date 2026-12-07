import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.ts';
import {
  completeMaintenancePlan,
  createMaintenancePlan,
  listMaintenancePlans,
  listMaintenanceRecords,
  sendMaintenanceAlerts,
} from '../controllers/maintenance.controller.ts';

export const maintenanceRouter = Router();

maintenanceRouter.use(requireAuth);

maintenanceRouter.get('/plans', requireRoles('tenant_admin', 'mechanic', 'driver'), (req, res, next) => {
  void listMaintenancePlans(req, res).catch(next);
});

maintenanceRouter.post('/plans', requireRoles('tenant_admin'), (req, res, next) => {
  void createMaintenancePlan(req, res).catch(next);
});

maintenanceRouter.post('/plans/:id/complete', requireRoles('tenant_admin', 'mechanic'), (req, res, next) => {
  void completeMaintenancePlan(req, res).catch(next);
});

maintenanceRouter.post('/notify-alerts', requireRoles('tenant_admin'), (req, res, next) => {
  void sendMaintenanceAlerts(req, res).catch(next);
});

maintenanceRouter.get('/records', requireRoles('tenant_admin', 'mechanic'), (req, res, next) => {
  void listMaintenanceRecords(req, res).catch(next);
});
