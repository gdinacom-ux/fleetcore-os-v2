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
