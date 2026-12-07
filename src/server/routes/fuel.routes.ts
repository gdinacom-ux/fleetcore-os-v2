import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.ts';
import { createFuelLog, listFuelLogs } from '../controllers/fuel.controller.ts';

export const fuelRouter = Router();

fuelRouter.use(requireAuth);

fuelRouter.get('/', requireRoles('tenant_admin', 'mechanic', 'driver'), (req, res, next) => {
  void listFuelLogs(req, res).catch(next);
});

fuelRouter.post('/', requireRoles('tenant_admin', 'driver'), (req, res, next) => {
  void createFuelLog(req, res).catch(next);
});
