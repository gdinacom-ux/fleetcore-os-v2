import { Router } from 'express';
import { requireAuth, requireRoles } from '../middleware/auth.middleware.ts';
import {
  addWorkOrderSparePart,
  createWorkOrder,
  deleteSparePartById,
  deleteWorkOrder,
  deleteWorkOrderSparePart,
  listWorkOrders,
  updateSparePartById,
  updateWorkOrder,
  updateWorkOrderSparePart,
} from '../controllers/workOrder.controller.ts';

export const workOrderRouter = Router();

workOrderRouter.use(requireAuth);

workOrderRouter.get('/', requireRoles('tenant_admin', 'mechanic', 'driver'), (req, res, next) => {
  void listWorkOrders(req, res).catch(next);
});

workOrderRouter.post('/', requireRoles('tenant_admin', 'mechanic', 'driver'), (req, res, next) => {
  void createWorkOrder(req, res).catch(next);
});

workOrderRouter.put('/:id', requireRoles('tenant_admin', 'mechanic'), (req, res, next) => {
  void updateWorkOrder(req, res).catch(next);
});

workOrderRouter.patch('/:id', requireRoles('tenant_admin', 'mechanic'), (req, res, next) => {
  void updateWorkOrder(req, res).catch(next);
});

workOrderRouter.delete('/:id', requireRoles('tenant_admin'), (req, res, next) => {
  void deleteWorkOrder(req, res).catch(next);
});

workOrderRouter.post('/:id/parts', requireRoles('tenant_admin', 'mechanic'), (req, res, next) => {
  void addWorkOrderSparePart(req, res).catch(next);
});

workOrderRouter.put('/:id/parts/:partId', requireRoles('tenant_admin', 'mechanic'), (req, res, next) => {
  void updateWorkOrderSparePart(req, res).catch(next);
});

workOrderRouter.patch('/:id/parts/:partId', requireRoles('tenant_admin', 'mechanic'), (req, res, next) => {
  void updateWorkOrderSparePart(req, res).catch(next);
});

workOrderRouter.delete('/:id/parts/:partId', requireRoles('tenant_admin', 'mechanic'), (req, res, next) => {
  void deleteWorkOrderSparePart(req, res).catch(next);
});

export const sparePartRouter = Router();

sparePartRouter.use(requireAuth);

sparePartRouter.put('/:id', requireRoles('tenant_admin', 'mechanic'), (req, res, next) => {
  void updateSparePartById(req, res).catch(next);
});

sparePartRouter.patch('/:id', requireRoles('tenant_admin', 'mechanic'), (req, res, next) => {
  void updateSparePartById(req, res).catch(next);
});

sparePartRouter.delete('/:id', requireRoles('tenant_admin', 'mechanic'), (req, res, next) => {
  void deleteSparePartById(req, res).catch(next);
});
