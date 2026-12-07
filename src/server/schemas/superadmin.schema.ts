import { z } from 'zod';

const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const DATA_URL_IMAGE_REGEX = /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,([A-Za-z0-9+/=]+)$/i;

export const createSuperAdminTenantSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'El nombre de la empresa debe tener al menos 2 caracteres.')
    .max(120, 'El nombre no puede superar 120 caracteres.'),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, 'El slug debe tener al menos 2 caracteres.')
    .max(60, 'El slug no puede superar 60 caracteres.')
    .regex(/^[a-z0-9-]+$/, 'El slug solo permite minúsculas, números y guiones.'),
  plan: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.enum(['STARTER', 'BASIC', 'PRO', 'ENTERPRISE']))
    .default('PRO'),
  status: z.enum(['TRIAL', 'ACTIVE', 'SUSPENDED', 'EXPIRED']).default('ACTIVE'),
  maxVehicles: z.coerce.number().int().min(1, 'Mínimo 1 vehículo').max(50000, 'Máximo 50,000 vehículos').default(50),
  maxDrivers: z.coerce.number().int().min(1, 'Mínimo 1 conductor').max(50000, 'Máximo 50,000 conductores').default(50),
  primaryColor: z
    .string()
    .trim()
    .regex(HEX_COLOR_REGEX, 'Color primario HEX inválido (#RRGGBB).')
    .transform((v) => v.toLowerCase())
    .default('#0f172a'),
  secondaryColor: z
    .string()
    .trim()
    .regex(HEX_COLOR_REGEX, 'Color secundario HEX inválido (#RRGGBB).')
    .transform((v) => v.toLowerCase())
    .default('#2563eb'),
  logoDataUrl: z
    .string()
    .regex(DATA_URL_IMAGE_REGEX, 'El logo debe ser PNG, JPG, SVG o WebP válido.')
    .optional(),
  adminName: z
    .string()
    .trim()
    .min(2, 'El nombre del administrador es obligatorio.')
    .max(100),
  adminEmail: z.string().trim().email('Correo electrónico del administrador inválido.').toLowerCase(),
  adminPassword: z
    .string()
    .min(8, 'La contraseña inicial debe tener al menos 8 caracteres.')
    .max(128),
  phone: z.string().trim().max(30).optional().or(z.literal('')),
  trialDays: z.coerce.number().int().min(1).max(365).default(14),
});

export const updateSuperAdminTenantSchema = z.object({
  status: z.enum(['TRIAL', 'ACTIVE', 'SUSPENDED', 'EXPIRED']).optional(),
  extendTrialDays: z.coerce.number().int().min(1).max(365).optional(),
  plan: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.enum(['BASIC', 'PRO', 'ENTERPRISE', 'STARTER']))
    .optional(),
  maxVehicles: z.coerce.number().int().min(1).max(50000).optional(),
  maxDrivers: z.coerce.number().int().min(1).max(50000).optional(),
  brandName: z.string().trim().min(2).max(120).optional(),
});

export type CreateSuperAdminTenantDTO = z.infer<typeof createSuperAdminTenantSchema>;
export type UpdateSuperAdminTenantDTO = z.infer<typeof updateSuperAdminTenantSchema>;
