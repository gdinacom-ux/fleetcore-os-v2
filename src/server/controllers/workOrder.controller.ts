import type { Response } from 'express';
import { appendAuditLog } from '../config/prisma.ts';
import { resolveScopedTenantId, sendError, type AuthedRequest } from '../middleware/auth.middleware.ts';
import { fleetRepo } from '../repositories/fleet.repository.ts';
import {
  addSparePartSchema,
  createWorkOrderSchema,
  updateSparePartSchema,
  updateWorkOrderSchema,
} from '../schemas/workOrder.schema.ts';
import type { WorkOrderStatus } from '../../types/fleet.ts';

export async function listWorkOrders(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const statusParam = typeof req.query.status === 'string' ? (req.query.status as WorkOrderStatus) : undefined;
  const mechanicId = req.currentUser?.role === 'mechanic' ? req.currentUser.id : undefined;

  let orders = await fleetRepo.listWorkOrders(tenantId, { mechanicId, status: statusParam });
  if (req.currentUser?.role === 'driver') {
    const myVehicles = await fleetRepo.listVehicles(tenantId, { driverId: req.currentUser.id });
    const myIds = new Set(myVehicles.map((v) => v.id));
    orders = orders.filter((wo) => myIds.has(wo.vehicleId) || wo.reportedById === req.currentUser!.id);
  }

  return res.json({ success: true, data: orders });
}

export async function createWorkOrder(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const parsed = createWorkOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de orden de trabajo inválidos.');
  }

  if (req.currentUser?.role === 'driver') {
    const veh = await fleetRepo.findVehicleById(tenantId, parsed.data.vehicleId);
    if (!veh || veh.assignedDriverId !== req.currentUser.id) {
      return sendError(res, 403, 'Solo puedes reportar fallas para tu vehículo asignado.');
    }
  }

  try {
    const created = await fleetRepo.createWorkOrder(tenantId, req.currentUser!.id, parsed.data);
    await appendAuditLog({
      tenantId,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: 'WORK_ORDER_CREATED',
      entity: 'WorkOrder',
      entityId: created.id,
      metadata: { code: created.code, vehicleId: created.vehicleId },
      ip: req.ip,
    });
    return res.status(201).json({ success: true, message: `Orden ${created.code} creada.`, data: created });
  } catch (err) {
    if (err instanceof Error && err.message === 'VEHICLE_NOT_FOUND') {
      return sendError(res, 404, 'Vehículo no encontrado.');
    }
    throw err;
  }
}

export async function updateWorkOrder(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const parsed = updateWorkOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, parsed.error.issues[0]?.message || 'Actualización inválida.');
  }

  if (req.currentUser?.role === 'mechanic') {
    const existing = (await fleetRepo.listWorkOrders(tenantId)).find((w) => w.id === req.params.id);
    if (!existing) return sendError(res, 404, 'Orden de trabajo no encontrada.');
    if (existing.assignedMechanicId !== req.currentUser.id) {
      return sendError(res, 403, 'Solo puedes actualizar órdenes de trabajo asignadas a tu usuario.');
    }
    if (
      parsed.data.assignedMechanicId !== undefined &&
      parsed.data.assignedMechanicId !== req.currentUser.id
    ) {
      return sendError(res, 403, 'Solo un administrador puede reasignar el mecánico de una orden.');
    }
  }

  try {
    const updated = await fleetRepo.updateWorkOrder(tenantId, req.params.id, parsed.data);
    if (!updated) return sendError(res, 404, 'Orden de trabajo no encontrada.');

    await appendAuditLog({
      tenantId,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: 'WORK_ORDER_UPDATED',
      entity: 'WorkOrder',
      entityId: updated.id,
      metadata: { code: updated.code, status: updated.status },
      ip: req.ip,
    });

    return res.json({ success: true, message: `Orden ${updated.code} actualizada.`, data: updated });
  } catch (err) {
    if (err instanceof Error && err.message === 'VEHICLE_NOT_FOUND') {
      return sendError(res, 404, 'Vehículo no encontrado en tu empresa.');
    }
    if (err instanceof Error && err.message === 'MECHANIC_NOT_FOUND') {
      return sendError(res, 400, 'El mecánico seleccionado no pertenece a esta empresa.');
    }
    throw err;
  }
}

export async function deleteWorkOrder(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const deleted = await fleetRepo.deleteWorkOrder(tenantId, req.params.id);
  if (!deleted) return sendError(res, 404, 'Orden de trabajo no encontrada.');

  await appendAuditLog({
    tenantId,
    userId: req.currentUser!.id,
    userEmail: req.currentUser!.email,
    action: 'WORK_ORDER_DELETED',
    entity: 'WorkOrder',
    entityId: deleted.id,
    metadata: { code: deleted.code },
    ip: req.ip,
  });

  return res.json({ success: true, message: `Orden ${deleted.code} eliminada.`, data: deleted });
}

export async function addWorkOrderSparePart(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const parsed = addSparePartSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de repuesto inválidos.');
  }

  if (req.currentUser?.role === 'mechanic') {
    const existing = (await fleetRepo.listWorkOrders(tenantId)).find((w) => w.id === req.params.id);
    if (!existing || existing.assignedMechanicId !== req.currentUser.id) {
      return sendError(res, 403, 'Solo puedes agregar repuestos a tus órdenes asignadas.');
    }
  }

  const updated = await fleetRepo.addSparePart(tenantId, req.params.id, parsed.data);
  if (!updated) return sendError(res, 404, 'Orden de trabajo no encontrada.');

  return res.status(201).json({ success: true, message: 'Repuesto agregado a la orden.', data: updated });
}

export async function updateWorkOrderSparePart(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const parsed = updateSparePartSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de repuesto inválidos.');
  }

  const workOrderId = req.params.id;
  const partId = req.params.partId;

  if (req.currentUser?.role === 'mechanic') {
    const existing = (await fleetRepo.listWorkOrders(tenantId)).find((w) => w.id === workOrderId);
    if (!existing) return sendError(res, 404, 'Orden de trabajo no encontrada.');
    if (existing.assignedMechanicId !== req.currentUser.id) {
      return sendError(res, 403, 'Solo puedes editar repuestos de tus órdenes asignadas.');
    }
  }

  const updated = await fleetRepo.updateSparePart(tenantId, workOrderId, partId, parsed.data);
  if (!updated) return sendError(res, 404, 'Repuesto u orden de trabajo no encontrada.');

  await appendAuditLog({
    tenantId,
    userId: req.currentUser!.id,
    userEmail: req.currentUser!.email,
    action: 'SPARE_PART_UPDATED',
    entity: 'SparePart',
    entityId: partId,
    metadata: { workOrderId },
    ip: req.ip,
  });

  return res.json({ success: true, message: 'Repuesto actualizado.', data: updated });
}

export async function deleteWorkOrderSparePart(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const workOrderId = req.params.id;
  const partId = req.params.partId;

  if (req.currentUser?.role === 'mechanic') {
    const existing = (await fleetRepo.listWorkOrders(tenantId)).find((w) => w.id === workOrderId);
    if (!existing) return sendError(res, 404, 'Orden de trabajo no encontrada.');
    if (existing.assignedMechanicId !== req.currentUser.id) {
      return sendError(res, 403, 'Solo puedes eliminar repuestos de tus órdenes asignadas.');
    }
  }

  const updated = await fleetRepo.deleteSparePart(tenantId, workOrderId, partId);
  if (!updated) return sendError(res, 404, 'Repuesto u orden de trabajo no encontrada.');

  await appendAuditLog({
    tenantId,
    userId: req.currentUser!.id,
    userEmail: req.currentUser!.email,
    action: 'SPARE_PART_DELETED',
    entity: 'SparePart',
    entityId: partId,
    metadata: { workOrderId },
    ip: req.ip,
  });

  return res.json({ success: true, message: 'Repuesto eliminado de la orden.', data: updated });
}

export async function updateSparePartById(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const part = await fleetRepo.findSparePartById(tenantId, req.params.id);
  if (!part) return sendError(res, 404, 'Repuesto no encontrado.');

  req.params.partId = part.id;
  req.params.id = part.workOrderId;
  return updateWorkOrderSparePart(req, res);
}

export async function deleteSparePartById(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const part = await fleetRepo.findSparePartById(tenantId, req.params.id);
  if (!part) return sendError(res, 404, 'Repuesto no encontrado.');

  req.params.partId = part.id;
  req.params.id = part.workOrderId;
  return deleteWorkOrderSparePart(req, res);
}
