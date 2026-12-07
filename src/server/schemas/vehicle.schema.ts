import { z } from 'zod';

export const createVehicleSchema = z.object({
  plate: z
    .string()
    .trim()
    .min(4, 'La placa debe tener al menos 4 caracteres.')
    .max(16, 'La placa no puede superar 16 caracteres.')
    .transform((v) => v.toUpperCase()),
  brand: z.string().trim().min(2, 'La marca es obligatoria.').max(60),
  model: z.string().trim().min(1, 'El modelo es obligatorio.').max(60),
  year: z.coerce.number().int().min(1980, 'Año mínimo 1980.').max(2030, 'Año inválido.'),
  vin: z
    .string()
    .trim()
    .min(6, 'El VIN debe tener al menos 6 caracteres.')
    .max(32)
    .transform((v) => v.toUpperCase()),
  fuelType: z.enum(['GASOLINE', 'DIESEL', 'HYBRID', 'ELECTRIC', 'LPG']),
  currentOdometer: z.coerce.number().int().min(0, 'El odómetro no puede ser negativo.').max(5_000_000),
  baselineKmPerUnit: z.coerce.number().positive('El rendimiento base debe ser mayor a 0.').max(150).default(10),
  status: z.enum(['ACTIVE', 'IN_SHOP', 'INACTIVE']).default('ACTIVE'),
  assignedDriverId: z.string().trim().min(1).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const updateVehicleSchema = createVehicleSchema.partial();

export const updateOdometerSchema = z.object({
  currentOdometer: z.coerce.number().int().min(0).max(5_000_000),
  status: z.enum(['ACTIVE', 'IN_SHOP', 'INACTIVE']).optional(),
});

export type CreateVehicleDTO = z.infer<typeof createVehicleSchema>;
export type UpdateVehicleDTO = z.infer<typeof updateVehicleSchema>;
export type UpdateOdometerDTO = z.infer<typeof updateOdometerSchema>;
