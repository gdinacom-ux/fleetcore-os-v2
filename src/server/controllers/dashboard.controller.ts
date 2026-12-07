import type { Response } from 'express';
import { resolveScopedTenantId, sendError, type AuthedRequest } from '../middleware/auth.middleware.ts';
import { fleetRepo } from '../repositories/fleet.repository.ts';

export async function getExecutiveDashboard(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const kpis = await fleetRepo.getDashboardKPIs(tenantId);
  return res.json({ success: true, data: kpis });
}

export async function exportDashboardCsv(req: AuthedRequest, res: Response) {
  const tenantId = resolveScopedTenantId(req);
  if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

  const [kpis, vehicles, plans] = await Promise.all([
    fleetRepo.getDashboardKPIs(tenantId),
    fleetRepo.listVehicles(tenantId),
    fleetRepo.listMaintenancePlans(tenantId),
  ]);

  const lines: string[] = [
    'Placa,Vehiculo,Estado,Odometro_km,LineaBase_km_L,Rendimiento_Promedio_km_L,Gasto_Mensual_USD,Anomalias_Combustible,Alertas_Rojas,Alertas_Amarillas',
  ];

  for (const v of vehicles) {
    const rank = kpis.vehicleEfficiencyRank.find((r) => r.vehicleId === v.id);
    const vPlans = plans.filter((p) => p.vehicleId === v.id);
    const reds = vPlans.filter((p) => p.trafficLight === 'RED').length;
    const yellows = vPlans.filter((p) => p.trafficLight === 'YELLOW').length;
    lines.push(
      [
        `"${v.plate}"`,
        `"${v.brand} ${v.model} (${v.year})"`,
        v.status,
        v.currentOdometer,
        v.baselineKmPerUnit,
        rank?.avgKmPerUnit ?? v.baselineKmPerUnit,
        rank?.monthlyCost ?? 0,
        rank?.anomalies ?? 0,
        reds,
        yellows,
      ].join(','),
    );
  }

  const csv = '\uFEFF' + lines.join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="fleetcore-resumen-flota.csv"');
  return res.send(csv);
}
