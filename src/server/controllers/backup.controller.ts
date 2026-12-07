import type { NextFunction, Response } from 'express';
import { appendAuditLog } from '../config/prisma.ts';
import { sendError, type AuthedRequest } from '../middleware/auth.middleware.ts';
import { backupQuerySchema } from '../schemas/backup.schema.ts';
import { generateBackupExport } from '../services/backup.service.ts';

export async function exportTenantBackupController(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const actor = req.currentUser;
    if (!actor) {
      return sendError(res, 401, 'No autenticado.');
    }

    const parsedQuery = backupQuerySchema.safeParse(req.query);
    if (!parsedQuery.success) {
      return sendError(res, 400, parsedQuery.error.issues[0]?.message || 'Parámetros de respaldo inválidos.');
    }

    const { filename, payload } = await generateBackupExport({
      actor,
      requestedTenantId: parsedQuery.data.tenantId,
      requestedScope: parsedQuery.data.scope,
    });

    await appendAuditLog({
      tenantId: payload.tenant?.id || (payload.scope === 'global' ? 'platform' : actor.tenantId || 'platform'),
      userId: actor.id,
      userEmail: actor.email,
      action: 'DATABASE_BACKUP_EXPORTED',
      entity: 'Backup',
      entityId: payload.tenant?.id || 'global',
      metadata: {
        scope: payload.scope,
        filename,
        summary: payload.summary,
      },
      ip: req.ip,
    });

    const serialized = JSON.stringify(payload, null, 2);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Backup-Filename', filename);
    res.setHeader('X-Backup-Scope', payload.scope);
    return res.status(200).send(serialized);
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'FORBIDDEN_GLOBAL_SCOPE' || err.message === 'FORBIDDEN_TENANT_SCOPE' || err.message === 'FORBIDDEN_ROLE') {
        return sendError(res, 403, 'No tienes permisos para exportar respaldos fuera de tu organización.');
      }
      if (err.message === 'TENANT_REQUIRED') {
        return sendError(res, 400, 'Tu cuenta no tiene una empresa asignada para respaldar.');
      }
      if (err.message === 'TENANT_NOT_FOUND') {
        return sendError(res, 404, 'Empresa no encontrada para generar el respaldo.');
      }
    }
    return next(err);
  }
}
