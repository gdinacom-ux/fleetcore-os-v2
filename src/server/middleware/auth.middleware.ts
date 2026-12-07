import type { NextFunction, Request, Response } from 'express';
import { fleetRepo } from '../repositories/fleet.repository.ts';
import { verifyAccessToken, type JwtPayload, type StoredUserRecord } from '../services/auth.service.ts';
import type { Role, Tenant } from '../../types/fleet.ts';

export interface AuthedRequest extends Request {
  auth?: JwtPayload;
  currentUser?: StoredUserRecord;
  currentTenant?: Tenant | null;
}

export function sendError(res: Response, status: number, message: string, details?: unknown) {
  return res.status(status).json({
    success: false,
    message,
    error: message,
    ...(details ? { details } : {}),
  });
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  void (async () => {
    try {
      const authHeader = req.headers.authorization || '';
      const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const payload = bearer ? verifyAccessToken(bearer) : null;
      if (!payload) {
        return sendError(res, 401, 'Sesión expirada o token inválido.');
      }

      const user = await fleetRepo.findUserById(payload.sub);
      if (!user || !user.active) {
        return sendError(res, 401, 'Usuario no encontrado o desactivado.');
      }

      let tenant: Tenant | null = null;
      if (user.role !== 'super_admin') {
        if (!user.tenantId) {
          return sendError(res, 403, 'Usuario sin empresa (tenantId) asignada.');
        }
        tenant = await fleetRepo.findTenantById(user.tenantId);
        if (!tenant) {
          return sendError(res, 403, 'Empresa no encontrada.');
        }
        if (tenant.status === 'SUSPENDED') {
          return sendError(res, 403, 'La cuenta de tu empresa se encuentra suspendida.');
        }
        if (tenant.status === 'EXPIRED' || (tenant.status === 'TRIAL' && new Date(tenant.trialEndsAt).getTime() < Date.now())) {
          return sendError(
            res,
            402,
            'El periodo de prueba de 14 días ha finalizado. Contacta a soporte para activar tu suscripción.',
          );
        }
      }

      req.auth = payload;
      req.currentUser = user;
      req.currentTenant = tenant;
      return next();
    } catch (err) {
      return next(err);
    }
  })();
}

export function requireRoles(...allowedRoles: Role[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.currentUser) {
      return sendError(res, 401, 'No autenticado.');
    }
    if (req.currentUser.role === 'super_admin') {
      return next();
    }
    if (!allowedRoles.includes(req.currentUser.role)) {
      return sendError(res, 403, 'No tienes permisos RBAC suficientes para realizar esta operación.');
    }
    return next();
  };
}

/**
 * Deriva estrictamente el tenantId desde el usuario autenticado en servidor.
 * Un super_admin puede inspeccionar una empresa específica vía query `?tenantId=`,
 * mientras que los roles operativos jamás pueden salir de su propio `tenantId`.
 */
export function resolveScopedTenantId(req: AuthedRequest): string | null {
  const user = req.currentUser;
  if (!user) return null;
  if (user.role === 'super_admin') {
    const requested = typeof req.query.tenantId === 'string' ? req.query.tenantId.trim() : '';
    return requested || user.tenantId || null;
  }
  return user.tenantId;
}
