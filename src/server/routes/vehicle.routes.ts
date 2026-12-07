import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.ts';
import {
  createVehicle,
  listVehicles,
  updateVehicle,
  updateVehicleOdometer,
} from '../controllers/vehicle.controller.ts';

export const vehicleRouter = Router();

vehicleRouter.use(requireAuth);

vehicleRouter.get('/', requireRoles('tenant_admin', 'mechanic', 'driver'), (req, res, next) => {
  void listVehicles(req, res).catch(next);
});

vehicleRouter.post('/', requireRoles('tenant_admin'), (req, res, next) => {
  void createVehicle(req, res).catch(next);
});

vehicleRouter.patch('/:id', requireRoles('tenant_admin'), (req, res, next) => {
  void updateVehicle(req, res).catch(next);
});

vehicleRouter.patch('/:id/odometer', requireRoles('tenant_admin', 'mechanic', 'driver'), (req, res, next) => {
  void updateVehicleOdometer(req, res).catch(next);
});
