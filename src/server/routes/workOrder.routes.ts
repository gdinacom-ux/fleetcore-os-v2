import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.ts';
import {
  addWorkOrderSparePart,
  createWorkOrder,
  listWorkOrders,
  updateWorkOrder,
} from '../controllers/workOrder.controller.ts';

export const workOrderRouter = Router();

workOrderRouter.use(requireAuth);

workOrderRouter.get('/', requireRoles('tenant_admin', 'mechanic', 'driver'), (req, res, next) => {
  void listWorkOrders(req, res).catch(next);
});

workOrderRouter.post('/', requireRoles('tenant_admin', 'mechanic', 'driver'), (req, res, next) => {
  void createWorkOrder(req, res).catch(next);
});

workOrderRouter.patch('/:id', requireRoles('tenant_admin', 'mechanic'), (req, res, next) => {
  void updateWorkOrder(req, res).catch(next);
});

workOrderRouter.post('/:id/parts', requireRoles('tenant_admin', 'mechanic'), (req, res, next) => {
  void addWorkOrderSparePart(req, res).catch(next);
});
