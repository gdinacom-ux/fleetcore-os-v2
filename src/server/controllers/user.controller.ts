import crypto from 'crypto';
import type { NextFunction, Response } from 'express';
import { z } from 'zod';
import { appendAuditLog } from '../config/prisma.ts';
import {
  resolveScopedTenantId,
  sendError,
  type AuthedRequest,
} from '../middleware/auth.middleware.ts';
import { fleetRepo } from '../repositories/fleet.repository.ts';
import { sanitizeUser } from '../services/auth.service.ts';

const createUserSchema = z.object({
  email: z.string().trim().email('Correo inválido.'),
  password: z.string().min(8, 'Contraseña mínima 8 caracteres.').max(128),
  name: z.string().trim().min(2, 'Nombre obligatorio.').max(100),
  role: z.enum(['tenant_admin', 'mechanic', 'driver']),
  phone: z.string().trim().max(30).optional(),
  licenseNumber: z.string().trim().max(40).optional(),
  specialty: z.string().trim().max(80).optional(),
});

const updateUserSchema = z.object({
  email: z.string().trim().email('Correo inválido.').optional(),
  name: z.string().trim().min(2, 'Nombre obligatorio.').max(100).optional(),
  role: z.enum(['tenant_admin', 'mechanic', 'driver']).optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  licenseNumber: z.string().trim().max(40).nullable().optional(),
  specialty: z.string().trim().max(80).nullable().optional(),
  active: z.boolean().optional(),
});

function generateTemporaryPassword(): string {
  const digits = String(crypto.randomInt(0, 10000)).padStart(4, '0');
  return `FleetCore${digits}!`;
}

export async function listUsersController(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const tenantId = resolveScopedTenantId(req);
    if (!tenantId) return sendError(res, 400, 'tenantId requerido.');
    const users = await fleetRepo.listUsersByTenant(tenantId);
    return res.json({
      success: true,
      data: users.map(sanitizeUser),
    });
  } catch (err) {
    return next(err);
  }
}

export async function createUserController(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const tenantId = resolveScopedTenantId(req);
    if (!tenantId) return sendError(res, 400, 'tenantId requerido.');

    const parsed = createUserSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos inválidos.');
    }

    const created = await fleetRepo.createUser({ tenantId, ...parsed.data });
    return res.status(201).json({
      success: true,
      message: 'Usuario creado.',
      data: sanitizeUser(created),
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
      return sendError(res, 409, 'Ya existe un usuario con este correo.');
    }
    return next(err);
  }
}

export async function resetUserPassword(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const actor = req.currentUser;
    if (!actor) {
      return sendError(res, 401, 'No autenticado.');
    }

    const targetUserId = String(req.params.id || '').trim();
    if (!targetUserId) {
      return sendError(res, 400, 'El identificador del usuario es obligatorio.');
    }

    const targetUser = await fleetRepo.findUserById(targetUserId);
    if (!targetUser) {
      return sendError(res, 404, 'Usuario no encontrado.');
    }

    if (actor.role !== 'super_admin') {
      if (!actor.tenantId || targetUser.role === 'super_admin' || targetUser.tenantId !== actor.tenantId) {
        return sendError(
          res,
          403,
          'No tienes permisos para restablecer la contraseña de un usuario fuera de tu empresa.',
        );
      }
    }

    const temporaryPassword = generateTemporaryPassword();
    const updated = await fleetRepo.resetUserPassword(targetUser.id, temporaryPassword);
    if (!updated) {
      return sendError(res, 404, 'No se pudo actualizar la contraseña del usuario.');
    }

    await appendAuditLog({
      tenantId: updated.tenantId || actor.tenantId || 'platform',
      userId: actor.id,
      userEmail: actor.email,
      action: 'PASSWORD_RESET_BY_ADMIN',
      entity: 'User',
      entityId: updated.id,
      metadata: {
        targetEmail: updated.email,
        targetRole: updated.role,
        mustChangePassword: true,
      },
      ip: req.ip,
    });

    return res.status(200).json({
      success: true,
      message: 'Contraseña restablecida con éxito',
      temporaryPassword,
      data: {
        userId: updated.id,
        email: updated.email,
        temporaryPassword,
        mustChangePassword: true,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateUserController(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const actor = req.currentUser;
    if (!actor) return sendError(res, 401, 'No autenticado.');

    const targetUserId = String(req.params.id || '').trim();
    if (!targetUserId) return sendError(res, 400, 'El identificador del usuario es obligatorio.');

    const parsed = updateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de usuario inválidos.');
    }

    const targetUser = await fleetRepo.findUserById(targetUserId);
    if (!targetUser) return sendError(res, 404, 'Usuario no encontrado.');

    if (actor.role !== 'super_admin') {
      if (!actor.tenantId || targetUser.role === 'super_admin' || targetUser.tenantId !== actor.tenantId) {
        return sendError(res, 403, 'No tienes permisos para editar usuarios fuera de tu empresa.');
      }
    }

    if (actor.id === targetUser.id) {
      if (parsed.data.active === false) {
        return sendError(res, 400, 'No puedes desactivar tu propia cuenta en sesión.');
      }
      if (parsed.data.role && parsed.data.role !== actor.role) {
        return sendError(res, 400, 'No puedes cambiar el rol de tu propia cuenta en sesión.');
      }
    }

    const updated = await fleetRepo.updateUser(targetUser.id, parsed.data);
    if (!updated) return sendError(res, 404, 'Usuario no encontrado.');

    await appendAuditLog({
      tenantId: updated.tenantId || actor.tenantId || 'platform',
      userId: actor.id,
      userEmail: actor.email,
      action: 'USER_UPDATED',
      entity: 'User',
      entityId: updated.id,
      metadata: { targetEmail: updated.email, targetRole: updated.role, active: updated.active },
      ip: req.ip,
    });

    return res.json({
      success: true,
      message: 'Colaborador actualizado.',
      data: sanitizeUser(updated),
    });
  } catch (err) {
    if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
      return sendError(res, 409, 'Ya existe un usuario registrado con ese correo electrónico.');
    }
    return next(err);
  }
}

export async function deleteUserController(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const actor = req.currentUser;
    if (!actor) return sendError(res, 401, 'No autenticado.');

    const targetUserId = String(req.params.id || '').trim();
    if (!targetUserId) return sendError(res, 400, 'El identificador del usuario es obligatorio.');

    const targetUser = await fleetRepo.findUserById(targetUserId);
    if (!targetUser) return sendError(res, 404, 'Usuario no encontrado.');

    if (actor.role !== 'super_admin') {
      if (!actor.tenantId || targetUser.role === 'super_admin' || targetUser.tenantId !== actor.tenantId) {
        return sendError(res, 403, 'No tienes permisos para eliminar usuarios fuera de tu empresa.');
      }
    }

    if (targetUser.role === 'super_admin') {
      return sendError(res, 403, 'No está permitido eliminar cuentas Super Admin.');
    }

    if (actor.id === targetUser.id) {
      return sendError(res, 400, 'No puedes eliminar tu propia cuenta en sesión.');
    }

    const deleted = await fleetRepo.deleteUser(targetUser.id);
    if (!deleted) return sendError(res, 404, 'Usuario no encontrado.');

    await appendAuditLog({
      tenantId: targetUser.tenantId || actor.tenantId || 'platform',
      userId: actor.id,
      userEmail: actor.email,
      action: 'USER_DELETED',
      entity: 'User',
      entityId: targetUser.id,
      metadata: { targetEmail: targetUser.email, targetRole: targetUser.role },
      ip: req.ip,
    });

    return res.json({
      success: true,
      message: `Usuario ${targetUser.name} eliminado.`,
      data: { id: targetUser.id },
    });
  } catch (err) {
    return next(err);
  }
}
