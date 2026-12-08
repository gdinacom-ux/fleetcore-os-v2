import type { Response } from 'express';
import { appendAuditLog } from '../config/prisma.ts';
import { resolveScopedTenantId, sendError, type AuthedRequest } from '../middleware/auth.middleware.ts';
import { fleetRepo } from '../repositories/fleet.repository.ts';
import { createVehicleSchema, updateOdometerSchema, updateVehicleSchema } from '../schemas/vehicle.schema.ts';
import type { VehicleStatus } from '../../types/fleet.ts';

export async function listVehicles(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'Se requiere tenantId para consultar vehículos.');

  const statusParam = typeof req.query.status === 'string' ? (req.query.status as VehicleStatus) : undefined;
  const driverId = req.currentUser?.role === 'driver' ? req.currentUser.id : undefined;

  const vehicles = await fleetRepo.listVehicles(tenantId, { driverId, status: statusParam });
  return res.json({ success: true, data: vehicles });
}

export async function createVehicle(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const parsed = createVehicleSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de vehículo inválidos.', parsed.error.flatten());
  }

  try {
    const created = await fleetRepo.createVehicle(tenantId, parsed.data);
    await appendAuditLog({
      tenantId,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: 'VEHICLE_CREATED',
      entity: 'Vehicle',
      entityId: created.id,
      metadata: { plate: created.plate },
      ip: req.ip,
    });
    return res.status(201).json({ success: true, message: 'Vehículo registrado.', data: created });
  } catch (err) {
    if (err instanceof Error && err.message === 'PLATE_EXISTS') {
      return sendError(res, 409, 'Ya existe un vehículo con esta placa en tu empresa.');
    }
    throw err;
  }
}

export async function updateVehicle(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const parsed = updateVehicleSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos inválidos.');
  }

  try {
    const updated = await fleetRepo.updateVehicle(tenantId, req.params.id, parsed.data);
    if (!updated) return sendError(res, 404, 'Vehículo no encontrado en tu empresa.');

    await appendAuditLog({
      tenantId,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: 'VEHICLE_UPDATED',
      entity: 'Vehicle',
      entityId: updated.id,
      metadata: { plate: updated.plate },
      ip: req.ip,
    });

    return res.json({ success: true, message: 'Vehículo actualizado.', data: updated });
  } catch (err) {
    if (err instanceof Error && err.message === 'PLATE_EXISTS') {
      return sendError(res, 409, 'Ya existe un vehículo con esta placa en tu empresa.');
    }
    if (err instanceof Error && err.message === 'VIN_EXISTS') {
      return sendError(res, 409, 'Ya existe un vehículo con este número VIN en tu empresa.');
    }
    if (err instanceof Error && err.message === 'DRIVER_NOT_FOUND') {
      return sendError(res, 400, 'El conductor seleccionado no pertenece a esta empresa.');
    }
    throw err;
  }
}

export async function deleteVehicle(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const deleted = await fleetRepo.deleteVehicle(tenantId, req.params.id);
  if (!deleted) return sendError(res, 404, 'Vehículo no encontrado en tu empresa.');

  await appendAuditLog({
    tenantId,
    userId: req.currentUser!.id,
    userEmail: req.currentUser!.email,
    action: 'VEHICLE_DELETED',
    entity: 'Vehicle',
    entityId: deleted.id,
    metadata: { plate: deleted.plate },
    ip: req.ip,
  });

  return res.json({ success: true, message: `Vehículo ${deleted.plate} eliminado.`, data: deleted });
}

export async function updateVehicleOdometer(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const parsed = updateOdometerSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, parsed.error.issues[0]?.message || 'Odómetro inválido.');
  }

  const existing = await fleetRepo.findVehicleById(tenantId, req.params.id);
  if (!existing) return sendError(res, 404, 'Vehículo no encontrado.');

  if (req.currentUser?.role === 'driver' && existing.assignedDriverId !== req.currentUser.id) {
    return sendError(res, 403, 'Solo puedes actualizar el odómetro de tu vehículo asignado.');
  }

  if (parsed.data.currentOdometer < existing.currentOdometer) {
    return sendError(
      res,
      400,
      `El nuevo odómetro (${parsed.data.currentOdometer} km) no puede ser menor al actual (${existing.currentOdometer} km).`,
    );
  }

  const updated = await fleetRepo.updateVehicle(tenantId, existing.id, parsed.data);
  return res.json({ success: true, message: 'Odómetro actualizado.', data: updated });
}
