import { z } from 'zod';

export const createMaintenancePlanSchema = z
  .object({
    vehicleId: z.string().trim().min(1, 'Debes seleccionar un vehículo.'),
    name: z.string().trim().min(3, 'El nombre de la regla es obligatorio.').max(120),
    description: z.string().trim().max(500).nullable().optional(),
    maintenanceType: z.enum(['PREVENTIVE', 'CORRECTIVE', 'INSPECTION']).default('PREVENTIVE'),
    intervalKm: z.coerce.number().int().min(100, 'Intervalo mínimo 100 km.').max(500_000).nullable().optional(),
    intervalDays: z.coerce.number().int().min(7, 'Intervalo mínimo 7 días.').max(3_650).nullable().optional(),
    warningThresholdKm: z.coerce.number().int().min(50).max(50_000).default(500),
    warningThresholdDays: z.coerce.number().int().min(1).max(180).default(14),
    lastPerformedKm: z.coerce.number().int().min(0).max(5_000_000).optional(),
    lastPerformedAt: z.string().datetime().optional(),
    notifyDriver: z.boolean().default(true),
    notifyAdmin: z.boolean().default(true),
  })
  .refine((data) => Boolean(data.intervalKm) || Boolean(data.intervalDays), {
    message: 'Debes definir un intervalo por kilometraje (intervalKm) o por días (intervalDays).',
  });

export const completeMaintenancePlanSchema = z.object({
  odometerAtService: z.coerce.number().int().min(0).max(5_000_000),
  performedAt: z.string().optional(),
  laborCost: z.coerce.number().min(0).default(0),
  partsCost: z.coerce.number().min(0).default(0),
  performedBy: z.string().trim().min(2, 'Indica quién ejecutó el mantenimiento.').max(120),
  description: z.string().trim().max(500).optional(),
  receiptUrl: z.string().trim().max(500).nullable().optional(),
});

export const sendMaintenanceAlertsSchema = z.object({
  planIds: z.array(z.string().min(1)).optional(),
  includeYellow: z.boolean().default(true),
});

export type CreateMaintenancePlanDTO = z.infer<typeof createMaintenancePlanSchema>;
export type CompleteMaintenancePlanDTO = z.infer<typeof completeMaintenancePlanSchema>;
