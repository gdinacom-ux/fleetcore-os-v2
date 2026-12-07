import type { Response } from 'express';
import { appendAuditLog } from '../config/prisma.ts';
import { resolveScopedTenantId, sendError, type AuthedRequest } from '../middleware/auth.middleware.ts';
import { fleetRepo } from '../repositories/fleet.repository.ts';
import { createFuelLogSchema } from '../schemas/fuel.schema.ts';

export async function listFuelLogs(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const vehicleId = typeof req.query.vehicleId === 'string' ? req.query.vehicleId : undefined;
  let logs = await fleetRepo.listFuelLogs(tenantId, vehicleId);

  if (req.currentUser?.role === 'driver') {
    const myVehicles = await fleetRepo.listVehicles(tenantId, { driverId: req.currentUser.id });
    const myIds = new Set(myVehicles.map((v) => v.id));
    logs = logs.filter((l) => myIds.has(l.vehicleId) || l.driverId === req.currentUser!.id);
  }

  return res.json({ success: true, data: logs });
}

export async function createFuelLog(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const parsed = createFuelLogSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de recarga inválidos.');
  }

  if (req.currentUser?.role === 'driver') {
    const veh = await fleetRepo.findVehicleById(tenantId, parsed.data.vehicleId);
    if (!veh || veh.assignedDriverId !== req.currentUser.id) {
      return sendError(res, 403, 'Solo puedes registrar recargas para tu vehículo asignado.');
    }
  }

  try {
    const created = await fleetRepo.createFuelLog(tenantId, req.currentUser!.id, parsed.data);
    await appendAuditLog({
      tenantId,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: created.isAnomalous ? 'FUEL_ANOMALY_DETECTED' : 'FUEL_LOG_CREATED',
      entity: 'FuelLog',
      entityId: created.id,
      metadata: {
        vehicleId: created.vehicleId,
        kmPerUnit: created.kmPerUnit,
        isAnomalous: created.isAnomalous,
      },
      ip: req.ip,
    });
    return res.status(201).json({
      success: true,
      message: created.isAnomalous
        ? 'Recarga registrada con alerta de consumo anómalo.'
        : 'Recarga registrada y rendimiento calculado.',
      data: created,
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'VEHICLE_NOT_FOUND') {
      return sendError(res, 404, 'Vehículo no encontrado en tu empresa.');
    }
    if (err instanceof Error && err.message.startsWith('ODOMETER_REGRESSION:')) {
      const prev = err.message.split(':')[1];
      return sendError(
        res,
        400,
        `El odómetro ingresado (${parsed.data.odometerKm} km) no puede ser menor al último registro (${prev} km).`,
      );
    }
    throw err;
  }
}
