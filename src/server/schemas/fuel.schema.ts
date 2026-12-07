import { z } from 'zod';

export const createFuelLogSchema = z.object({
  vehicleId: z.string().trim().min(1, 'Debes seleccionar un vehículo.'),
  loggedAt: z.string().optional(),
  odometerKm: z.coerce.number().int().min(0, 'El odómetro no puede ser negativo.').max(5_000_000),
  volumeUnits: z.coerce.number().positive('Los galones/litros deben ser mayores a 0.').max(2_000),
  totalCost: z.coerce.number().positive('El costo total debe ser mayor a 0.').max(1_000_000),
  stationName: z.string().trim().max(120).nullable().optional(),
  receiptUrl: z.string().trim().max(1500).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export type CreateFuelLogDTO = z.infer<typeof createFuelLogSchema>;
