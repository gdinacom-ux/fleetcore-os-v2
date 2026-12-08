import { z } from 'zod';

export const createWorkOrderSchema = z.object({
  vehicleId: z.string().trim().min(1, 'Debes seleccionar un vehículo.'),
  title: z.string().trim().min(3, 'Describe brevemente la falla o requerimiento.').max(140),
  failureDescription: z.string().trim().min(5, 'Detalla los síntomas o falla reportada.').max(2000),
  maintenanceType: z.enum(['PREVENTIVE', 'CORRECTIVE', 'INSPECTION']).default('CORRECTIVE'),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  odometerAtReport: z.coerce.number().int().min(0).max(5_000_000),
  assignedMechanicId: z.string().trim().min(1).nullable().optional(),
  externalWorkshop: z.string().trim().max(120).nullable().optional(),
  laborCost: z.coerce.number().min(0).default(0),
  evidenceUrls: z.array(z.string().max(1500)).max(8).default([]),
});

export const updateWorkOrderSchema = z.object({
  vehicleId: z.string().trim().min(1, 'Debes seleccionar un vehículo.').optional(),
  title: z.string().trim().min(3, 'Describe brevemente la falla o requerimiento.').max(140).optional(),
  failureDescription: z.string().trim().min(5, 'Detalla los síntomas o falla reportada.').max(2000).optional(),
  maintenanceType: z.enum(['PREVENTIVE', 'CORRECTIVE', 'INSPECTION']).optional(),
  odometerAtReport: z.coerce.number().int().min(0).max(5_000_000).optional(),
  assignedMechanicId: z.string().trim().min(1).nullable().optional(),
  externalWorkshop: z.string().trim().max(120).nullable().optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).optional(),
  laborCost: z.coerce.number().min(0).optional(),
  resolutionNotes: z.string().trim().max(2000).nullable().optional(),
  evidenceUrls: z.array(z.string().max(1500)).max(8).optional(),
});

export const addSparePartSchema = z.object({
  sku: z.string().trim().max(50).nullable().optional(),
  name: z.string().trim().min(2, 'El nombre del repuesto es obligatorio.').max(120),
  category: z.string().trim().max(60).default('General'),
  quantity: z.coerce.number().positive('La cantidad debe ser mayor a 0.').max(10_000),
  unitCost: z.coerce.number().min(0, 'El costo unitario no puede ser negativo.').max(1_000_000),
  supplier: z.string().trim().max(120).nullable().optional(),
});

export const updateSparePartSchema = addSparePartSchema.partial();

export type CreateWorkOrderDTO = z.infer<typeof createWorkOrderSchema>;
export type UpdateWorkOrderDTO = z.infer<typeof updateWorkOrderSchema>;
export type AddSparePartDTO = z.infer<typeof addSparePartSchema>;
export type UpdateSparePartDTO = z.infer<typeof updateSparePartSchema>;
