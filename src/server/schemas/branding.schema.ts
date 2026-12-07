import { z } from 'zod';

const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
const DATA_URL_IMAGE_REGEX = /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,([A-Za-z0-9+/=]+)$/i;

export const updateTenantBrandingSchema = z.object({
  targetTenantId: z.string().trim().min(2).max(100).optional(),
  brandName: z
    .string()
    .trim()
    .min(2, 'El nombre comercial debe tener al menos 2 caracteres.')
    .max(120, 'El nombre comercial no puede exceder 120 caracteres.')
    .optional(),
  primaryColor: z
    .string()
    .trim()
    .regex(HEX_COLOR_REGEX, 'El color primario debe ser un código HEX válido (#RRGGBB).')
    .transform((v) => v.toLowerCase())
    .optional(),
  secondaryColor: z
    .string()
    .trim()
    .regex(HEX_COLOR_REGEX, 'El color secundario debe ser un código HEX válido (#RRGGBB).')
    .transform((v) => v.toLowerCase())
    .optional(),
  customDomain: z
    .union([
      z
        .string()
        .trim()
        .max(160)
        .regex(/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/, 'Ingresa un dominio válido (ej. flota.tuempresa.com).'),
      z.literal(''),
      z.null(),
    ])
    .optional()
    .transform((val) => (val === '' ? null : val ? val.toLowerCase() : val)),
  logoDataUrl: z
    .string()
    .regex(DATA_URL_IMAGE_REGEX, 'El logo debe ser una imagen PNG, JPG, SVG o WebP válida.')
    .optional(),
  faviconDataUrl: z
    .string()
    .regex(DATA_URL_IMAGE_REGEX, 'El favicon debe ser una imagen PNG, JPG, SVG o WebP válida.')
    .optional(),
  removeLogo: z.boolean().optional(),
  removeFavicon: z.boolean().optional(),
});

export const uploadBrandingLogoSchema = z.object({
  targetTenantId: z.string().trim().min(2).max(100).optional(),
  dataUrl: z
    .string()
    .min(20, 'Archivo de logo inválido.')
    .regex(DATA_URL_IMAGE_REGEX, 'Formato no soportado. Usa PNG, JPG, SVG o WebP.'),
  assetType: z.enum(['logo', 'favicon']).default('logo'),
});

export type UpdateTenantBrandingDTO = z.infer<typeof updateTenantBrandingSchema>;
export type UploadBrandingLogoDTO = z.infer<typeof uploadBrandingLogoSchema>;
