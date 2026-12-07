import type { Response } from 'express';
import { appendAuditLog } from '../config/prisma.ts';
import { resolveScopedTenantId, sendError, type AuthedRequest } from '../middleware/auth.middleware.ts';
import { fleetRepo } from '../repositories/fleet.repository.ts';
import {
  completeMaintenancePlanSchema,
  createMaintenancePlanSchema,
  sendMaintenanceAlertsSchema,
} from '../schemas/maintenance.schema.ts';
import { fleetMailService } from '../services/mail.service.ts';

export async function listMaintenancePlans(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const vehicleId = typeof req.query.vehicleId === 'string' ? req.query.vehicleId : undefined;
  let plans = await fleetRepo.listMaintenancePlans(tenantId, vehicleId);

  if (req.currentUser?.role === 'driver') {
    const myVehicles = await fleetRepo.listVehicles(tenantId, { driverId: req.currentUser.id });
    const myIds = new Set(myVehicles.map((v) => v.id));
    plans = plans.filter((p) => myIds.has(p.vehicleId));
  }

  return res.json({ success: true, data: plans });
}

export async function listMaintenanceRecords(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');
  const records = await fleetRepo.listMaintenanceRecords(tenantId);
  return res.json({ success: true, data: records });
}

export async function createMaintenancePlan(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const parsed = createMaintenancePlanSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, parsed.error.issues[0]?.message || 'Regla preventiva inválida.');
  }

  try {
    const created = await fleetRepo.createMaintenancePlan(tenantId, parsed.data);
    await appendAuditLog({
      tenantId,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: 'MAINTENANCE_PLAN_CREATED',
      entity: 'MaintenancePlan',
      entityId: created.id,
      metadata: { vehicleId: created.vehicleId, name: created.name },
      ip: req.ip,
    });
    return res.status(201).json({ success: true, message: 'Regla preventiva programada.', data: created });
  } catch (err) {
    if (err instanceof Error && err.message === 'VEHICLE_NOT_FOUND') {
      return sendError(res, 404, 'Vehículo no encontrado en tu empresa.');
    }
    throw err;
  }
}

export async function completeMaintenancePlan(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const parsed = completeMaintenancePlanSchema.safeParse(req.body);
  if (!parsed.success) {
    return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de ejecución inválidos.');
  }

  try {
    const result = await fleetRepo.completeMaintenancePlan(tenantId, req.params.id, parsed.data);
    await appendAuditLog({
      tenantId,
      userId: req.currentUser!.id,
      userEmail: req.currentUser!.email,
      action: 'MAINTENANCE_PLAN_COMPLETED',
      entity: 'MaintenancePlan',
      entityId: req.params.id,
      metadata: { odometerAtService: parsed.data.odometerAtService, totalCost: result.record.totalCost },
      ip: req.ip,
    });
    return res.json({
      success: true,
      message: 'Mantenimiento preventivo registrado y próximo ciclo reprogramado.',
      data: result,
    });
  } catch (err) {
    if (err instanceof Error && (err.message === 'PLAN_NOT_FOUND' || err.message === 'VEHICLE_NOT_FOUND')) {
      return sendError(res, 404, 'Plan de mantenimiento o vehículo no encontrado.');
    }
    throw err;
  }
}

export async function sendMaintenanceAlerts(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const parsed = sendMaintenanceAlertsSchema.safeParse(req.body || {});
  if (!parsed.success) return sendError(res, 400, 'Parámetros inválidos.');

  const [tenant, users, plans] = await Promise.all([
    fleetRepo.findTenantById(tenantId),
    fleetRepo.listUsersByTenant(tenantId),
    fleetRepo.listMaintenancePlans(tenantId),
  ]);

  const adminEmails = users.filter((u) => u.role === 'tenant_admin' && u.active).map((u) => u.email);
  const targets = plans.filter((p) => {
    if (parsed.data.planIds?.length && !parsed.data.planIds.includes(p.id)) return false;
    return p.trafficLight === 'RED' || (parsed.data.includeYellow && p.trafficLight === 'YELLOW');
  });

  const deliveries: Array<Record<string, unknown>> = [];
  for (const plan of targets) {
    const recipients: string[] = [];
    if (plan.notifyAdmin) recipients.push(...adminEmails);
    if (plan.notifyDriver && plan.driverEmail) recipients.push(plan.driverEmail);

    const delivery = await fleetMailService.sendPreventiveAlert({
      recipients,
      brandName: tenant?.brandName || 'FleetCore OS',
      vehiclePlate: plan.vehiclePlate || 'N/A',
      vehicleLabel: plan.vehicleLabel || '',
      planName: plan.name,
      trafficLight: plan.trafficLight,
      statusReason: plan.statusReason,
      currentOdometer: plan.vehicleOdometer || 0,
    });
    await fleetRepo.markPlanAlertSent(tenantId, plan.id);
    deliveries.push({
      planId: plan.id,
      vehiclePlate: plan.vehiclePlate,
      trafficLight: plan.trafficLight,
      recipientsCount: Array.from(new Set(recipients)).length,
      ...delivery,
    });
  }

  return res.json({
    success: true,
    message:
      deliveries.length > 0
        ? `Se procesaron ${deliveries.length} alertas de mantenimiento preventivo.`
        : 'No hay mantenimientos próximos o vencidos para notificar.',
    data: deliveries,
  });
}
