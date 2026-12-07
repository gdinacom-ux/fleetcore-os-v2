import { z } from 'zod';

export const backupQuerySchema = z.object({
  tenantId: z
    .string()
    .trim()
    .min(1, 'El identificador de empresa no puede estar vacío.')
    .max(120, 'El identificador de empresa excede la longitud permitida.')
    .optional(),
  scope: z.enum(['tenant', 'global']).optional(),
});

export type BackupQueryDTO = z.infer<typeof backupQuerySchema>;

const SAFE_URL_REGEX = /^(https?:\/\/|\/|data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,)/i;

const safeOptionalUrlSchema = z
  .string()
  .trim()
  .max(3_000_000)
  .refine((val) => val === '' || SAFE_URL_REGEX.test(val), {
    message: 'URL de recurso no permitida en el respaldo.',
  })
  .nullable()
  .optional()
  .transform((val) => (val === '' ? null : val ?? null));

const backupTenantSchema = z.object({
  id: z.string().trim().min(1).max(120),
  slug: z.string().trim().min(2).max(80),
  brandName: z.string().trim().max(120).nullable().optional(),
  shortName: z.string().trim().min(1).max(40).optional(),
  logoUrl: safeOptionalUrlSchema,
  faviconUrl: safeOptionalUrlSchema,
  primaryColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  secondaryColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  customDomain: z.string().trim().max(160).nullable().optional(),
  contactEmail: z.string().trim().max(160).optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  address: z.string().trim().max(240).nullable().optional(),
  timezone: z.string().trim().max(80).optional(),
  currency: z.string().trim().max(12).optional(),
  distanceUnit: z.string().trim().max(12).optional(),
  volumeUnit: z.string().trim().max(12).optional(),
  plan: z.string().trim().max(40).optional(),
  status: z.enum(['TRIAL', 'ACTIVE', 'SUSPENDED', 'EXPIRED']).optional(),
  trialEndsAt: z.string().optional(),
  maxVehicles: z.coerce.number().int().min(1).max(100000).optional(),
  maxDrivers: z.coerce.number().int().min(1).max(100000).optional(),
});

const backupUserSchema = z.object({
  id: z.string().trim().min(1).max(120),
  tenantId: z.string().trim().max(120).nullable().optional(),
  email: z.string().trim().email('Correo inválido en usuarios del respaldo.').toLowerCase(),
  role: z.enum(['super_admin', 'tenant_admin', 'mechanic', 'driver']),
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().max(40).nullable().optional(),
  licenseNumber: z.string().trim().max(60).nullable().optional(),
  specialty: z.string().trim().max(100).nullable().optional(),
  active: z.boolean().default(true),
  mustChangePassword: z.boolean().optional(),
});

const backupVehicleSchema = z.object({
  id: z.string().trim().min(1).max(120),
  tenantId: z.string().trim().max(120).optional(),
  plate: z.string().trim().min(2).max(30),
  brand: z.string().trim().min(1).max(80),
  model: z.string().trim().min(1).max(80),
  year: z.coerce.number().int().min(1950).max(2100),
  vin: z.string().trim().min(4).max(60),
  fuelType: z.enum(['GASOLINE', 'DIESEL', 'HYBRID', 'ELECTRIC', 'LPG']).default('GASOLINE'),
  currentOdometer: z.coerce.number().int().min(0).default(0),
  baselineKmPerUnit: z.coerce.number().positive().default(10),
  status: z.enum(['ACTIVE', 'IN_SHOP', 'INACTIVE']).default('ACTIVE'),
  assignedDriverId: z.string().trim().max(120).nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
});

const backupMaintenancePlanSchema = z.object({
  id: z.string().trim().min(1).max(120),
  tenantId: z.string().trim().max(120).optional(),
  vehicleId: z.string().trim().min(1).max(120),
  name: z.string().trim().min(1).max(160),
  description: z.string().max(1000).nullable().optional(),
  maintenanceType: z.enum(['PREVENTIVE', 'CORRECTIVE', 'INSPECTION']).default('PREVENTIVE'),
  intervalKm: z.coerce.number().int().positive().nullable().optional(),
  intervalDays: z.coerce.number().int().positive().nullable().optional(),
  warningThresholdKm: z.coerce.number().int().min(0).default(500),
  warningThresholdDays: z.coerce.number().int().min(0).default(14),
  lastPerformedKm: z.coerce.number().int().min(0).default(0),
  lastPerformedAt: z.string().optional(),
  nextDueKm: z.coerce.number().int().nullable().optional(),
  nextDueAt: z.string().nullable().optional(),
  notifyDriver: z.boolean().default(true),
  notifyAdmin: z.boolean().default(true),
  lastAlertSentAt: z.string().nullable().optional(),
  active: z.boolean().default(true),
});

const backupWorkOrderSchema = z.object({
  id: z.string().trim().min(1).max(120),
  tenantId: z.string().trim().max(120).optional(),
  code: z.string().trim().min(1).max(60),
  vehicleId: z.string().trim().min(1).max(120),
  reportedById: z.string().trim().max(120).nullable().optional(),
  assignedMechanicId: z.string().trim().max(120).nullable().optional(),
  externalWorkshop: z.string().trim().max(160).nullable().optional(),
  title: z.string().trim().min(1).max(200),
  failureDescription: z.string().max(4000).default(''),
  maintenanceType: z.enum(['PREVENTIVE', 'CORRECTIVE', 'INSPECTION']).default('CORRECTIVE'),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).default('PENDING'),
  odometerAtReport: z.coerce.number().int().min(0).default(0),
  laborCost: z.coerce.number().min(0).default(0),
  partsCost: z.coerce.number().min(0).default(0),
  totalCost: z.coerce.number().min(0).default(0),
  evidenceUrls: z
    .array(
      z
        .string()
        .trim()
        .refine((val) => SAFE_URL_REGEX.test(val), { message: 'URL de evidencia inválida.' }),
    )
    .default([]),
  resolutionNotes: z.string().max(4000).nullable().optional(),
  startedAt: z.string().nullable().optional(),
  completedAt: z.string().nullable().optional(),
});

const backupSparePartSchema = z.object({
  id: z.string().trim().min(1).max(120),
  tenantId: z.string().trim().max(120).optional(),
  workOrderId: z.string().trim().min(1).max(120),
  sku: z.string().trim().max(80).nullable().optional(),
  name: z.string().trim().min(1).max(160),
  category: z.string().trim().max(80).default('General'),
  quantity: z.coerce.number().positive().default(1),
  unitCost: z.coerce.number().min(0).default(0),
  totalCost: z.coerce.number().min(0).default(0),
  supplier: z.string().trim().max(160).nullable().optional(),
});

const backupMaintenanceRecordSchema = z.object({
  id: z.string().trim().min(1).max(120),
  tenantId: z.string().trim().max(120).optional(),
  vehicleId: z.string().trim().min(1).max(120),
  planId: z.string().trim().max(120).nullable().optional(),
  workOrderId: z.string().trim().max(120).nullable().optional(),
  maintenanceType: z.enum(['PREVENTIVE', 'CORRECTIVE', 'INSPECTION']),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(4000).nullable().optional(),
  performedAt: z.string().optional(),
  odometerAtService: z.coerce.number().int().min(0).default(0),
  laborCost: z.coerce.number().min(0).default(0),
  partsCost: z.coerce.number().min(0).default(0),
  totalCost: z.coerce.number().min(0).default(0),
  performedBy: z.string().trim().min(1).max(160),
  receiptUrl: safeOptionalUrlSchema,
});

const backupFuelLogSchema = z.object({
  id: z.string().trim().min(1).max(120),
  tenantId: z.string().trim().max(120).optional(),
  vehicleId: z.string().trim().min(1).max(120),
  driverId: z.string().trim().max(120).nullable().optional(),
  loggedAt: z.string().optional(),
  odometerKm: z.coerce.number().int().min(0),
  previousOdometerKm: z.coerce.number().int().nullable().optional(),
  distanceKm: z.coerce.number().int().min(0).default(0),
  volumeUnits: z.coerce.number().positive(),
  unitPrice: z.coerce.number().min(0),
  totalCost: z.coerce.number().min(0),
  kmPerUnit: z.coerce.number().nullable().optional(),
  isAnomalous: z.boolean().default(false),
  anomalyReason: z.string().max(500).nullable().optional(),
  stationName: z.string().trim().max(160).nullable().optional(),
  receiptUrl: safeOptionalUrlSchema,
  notes: z.string().max(1000).nullable().optional(),
});

export const backupDocumentSchema = z.object({
  format: z.literal('fleetcore-os-backup', {
    error: 'Firma de respaldo inválida: se esperaba "fleetcore-os-backup".',
  }),
  schemaVersion: z.string().trim().min(1).max(32),
  exportedAt: z.string().optional(),
  scope: z.enum(['tenant', 'global']).default('tenant'),
  tenant: backupTenantSchema.nullable().optional(),
  data: z.object({
    tenants: z.array(backupTenantSchema).default([]),
    users: z.array(backupUserSchema).default([]),
    vehicles: z.array(backupVehicleSchema).default([]),
    maintenancePlans: z.array(backupMaintenancePlanSchema).default([]),
    maintenanceRecords: z.array(backupMaintenanceRecordSchema).default([]),
    workOrders: z.array(backupWorkOrderSchema).default([]),
    spareParts: z.array(backupSparePartSchema).default([]),
    fuelLogs: z.array(backupFuelLogSchema).default([]),
    auditLogs: z.array(z.unknown()).optional().default([]),
  }),
});

export const restoreBackupRequestSchema = z.union([
  z.object({
    backup: backupDocumentSchema,
    targetTenantId: z.string().trim().min(1).max(120).optional(),
    restoreBranding: z.boolean().default(true),
  }),
  backupDocumentSchema.transform((doc) => ({
    backup: doc,
    targetTenantId: undefined,
    restoreBranding: true,
  })),
]);

export type BackupDocumentDTO = z.infer<typeof backupDocumentSchema>;
export type RestoreBackupRequestDTO = z.infer<typeof restoreBackupRequestSchema>;
