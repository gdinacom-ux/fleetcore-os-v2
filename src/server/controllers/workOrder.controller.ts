import type { Response } from 'express';
import { appendAuditLog } from '../config/prisma.ts';
import { resolveScopedTenantId, sendError, type AuthedRequest } from '../middleware/auth.middleware.ts';
import { fleetRepo } from '../repositories/fleet.repository.ts';
import { addSparePartSchema, createWorkOrderSchema, updateWorkOrderSchema } from '../schemas/workOrder.schema.ts';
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
  }

  const updated = await fleetRepo.updateWorkOrder(tenantId, req.params.id, parsed.data);
  if (!updated) return sendError(res, 404, 'Orden de trabajo no encontrada.');

  return res.json({ success: true, message: `Orden ${updated.code} actualizada.`, data: updated });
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
