import type { NextFunction, Response } from 'express';
import sharp from 'sharp';
import { appendAuditLog } from '../config/prisma.ts';
import { sendError, type AuthedRequest } from '../middleware/auth.middleware.ts';
import { fleetRepo } from '../repositories/fleet.repository.ts';
import {
  createSuperAdminTenantSchema,
  updateSuperAdminTenantSchema,
} from '../schemas/superadmin.schema.ts';
import { issueAccessToken, sanitizeUser } from '../services/auth.service.ts';
import {
  MAX_BRANDING_ASSET_BYTES,
  uploadTenantAsset,
  validateImageMagicBytes,
} from '../services/storage.service.ts';

interface PreparedLogo {
  buffer: Buffer;
  contentType: string;
  extension: 'png' | 'svg';
  dataUrlFallback: string;
}

async function validateAndPrepareLogo(dataUrl: string): Promise<PreparedLogo> {
  const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    throw new Error('BAD_FORMAT:Formato de logotipo no soportado. Usa PNG, JPG, SVG o WebP.');
  }
  const rawBuffer = Buffer.from(match[2], 'base64');
  if (rawBuffer.length > MAX_BRANDING_ASSET_BYTES) {
    throw new Error('FILE_TOO_LARGE:El logotipo supera el límite máximo de 2 MB.');
  }
  const sig = validateImageMagicBytes(rawBuffer, { allowSvg: true });
  if (!sig) {
    throw new Error('BAD_MAGIC:Firma binaria de imagen inválida. Solo se permiten PNG, JPG, SVG o WebP.');
  }
  if (sig.format === 'svg') {
    return {
      buffer: rawBuffer,
      contentType: 'image/svg+xml',
      extension: 'svg',
      dataUrlFallback: dataUrl,
    };
  }
  let pngBuffer = rawBuffer;
  let fallback = dataUrl;
  try {
    pngBuffer = await sharp(rawBuffer)
      .rotate()
      .resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true })
      .png({ compressionLevel: 9 })
      .toBuffer();
    fallback = `data:image/png;base64,${pngBuffer.toString('base64')}`;
  } catch {
    if (sig.format !== 'png') {
      throw new Error('BAD_IMAGE:No se pudo decodificar el archivo de imagen.');
    }
  }
  return {
    buffer: pngBuffer,
    contentType: 'image/png',
    extension: 'png',
    dataUrlFallback: fallback,
  };
}

export async function listSuperAdminTenantsController(_req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const tenants = await fleetRepo.listTenants();
    return res.json({ success: true, data: tenants });
  } catch (err) {
    return next(err);
  }
}

export async function createSuperAdminTenantController(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = createSuperAdminTenantSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de alta de empresa inválidos.');
    }
    const dto = parsed.data;

    let preparedLogo: PreparedLogo | null = null;
    if (dto.logoDataUrl) {
      preparedLogo = await validateAndPrepareLogo(dto.logoDataUrl);
    }

    const { tenant, admin } = await fleetRepo.createTenantBySuperAdmin({
      name: dto.name,
      slug: dto.slug,
      plan: dto.plan,
      status: dto.status,
      maxVehicles: dto.maxVehicles,
      maxDrivers: dto.maxDrivers,
      primaryColor: dto.primaryColor,
      secondaryColor: dto.secondaryColor,
      adminName: dto.adminName,
      adminEmail: dto.adminEmail,
      adminPassword: dto.adminPassword,
      phone: dto.phone || undefined,
      trialDays: dto.trialDays,
    });

    let finalTenant = tenant;
    if (preparedLogo) {
      const uploaded = await uploadTenantAsset({
        buffer: preparedLogo.buffer,
        contentType: preparedLogo.contentType,
        tenantId: tenant.id,
        assetName: 'logo',
        extension: preparedLogo.extension,
        dataUrlFallback: preparedLogo.dataUrlFallback,
      });
      const updated = await fleetRepo.updateTenantBranding(tenant.id, { logoUrl: uploaded.url });
      if (updated) finalTenant = updated;
    }

    await appendAuditLog({
      tenantId: finalTenant.id,
      userId: req.currentUser?.id,
      userEmail: req.currentUser?.email,
      action: 'SUPERADMIN_TENANT_CREATED',
      entity: 'Tenant',
      entityId: finalTenant.id,
      metadata: {
        slug: finalTenant.slug,
        plan: finalTenant.plan,
        status: finalTenant.status,
        maxVehicles: finalTenant.maxVehicles,
        maxDrivers: finalTenant.maxDrivers,
        adminEmail: admin.email,
      },
      ip: req.ip,
    });

    return res.status(201).json({
      success: true,
      message: `Empresa "${finalTenant.brandName}" registrada correctamente.`,
      data: {
        tenant: finalTenant,
        adminUser: sanitizeUser(admin),
      },
    });
  } catch (err) {
    if (err instanceof Error) {
      if (err.message === 'SLUG_EXISTS') {
        return sendError(res, 409, 'Ya existe una empresa registrada con ese identificador (slug).');
      }
      if (err.message === 'EMAIL_EXISTS') {
        return sendError(res, 409, 'El correo electrónico del administrador ya está registrado en la plataforma.');
      }
      if (err.message.startsWith('UNSAFE_SVG:')) {
        return sendError(res, 400, err.message.replace('UNSAFE_SVG:', ''));
      }
      if (err.message.startsWith('FILE_TOO_LARGE:')) {
        return sendError(res, 413, err.message.replace('FILE_TOO_LARGE:', ''));
      }
      if (
        err.message.startsWith('BAD_FORMAT:') ||
        err.message.startsWith('BAD_MAGIC:') ||
        err.message.startsWith('BAD_IMAGE:')
      ) {
        return sendError(res, 400, err.message.split(':').slice(1).join(':'));
      }
    }
    return next(err);
  }
}

export async function updateSuperAdminTenantController(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = updateSuperAdminTenantSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, parsed.error.issues[0]?.message || 'Parámetros de actualización inválidos.');
    }
    const tenantId = String(req.params.id || '').trim();
    if (!tenantId) return sendError(res, 400, 'ID de empresa requerido.');

    const updated = await fleetRepo.updateTenantStatus(tenantId, parsed.data);
    if (!updated) return sendError(res, 404, 'Empresa no encontrada.');

    await appendAuditLog({
      tenantId: updated.id,
      userId: req.currentUser?.id,
      userEmail: req.currentUser?.email,
      action: 'SUPERADMIN_TENANT_UPDATED',
      entity: 'Tenant',
      entityId: updated.id,
      metadata: parsed.data,
      ip: req.ip,
    });

    return res.json({
      success: true,
      message: 'Empresa actualizada correctamente.',
      data: updated,
    });
  } catch (err) {
    return next(err);
  }
}

export async function impersonateTenantAdminController(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const tenantId = String(req.params.id || '').trim();
    if (!tenantId) return sendError(res, 400, 'ID de empresa requerido.');

    const tenant = await fleetRepo.findTenantById(tenantId);
    if (!tenant) return sendError(res, 404, 'Empresa no encontrada.');
    if (tenant.status === 'SUSPENDED') {
      return sendError(res, 403, 'Activa la empresa antes de iniciar sesión como su administrador.');
    }

    const adminUser = await fleetRepo.findPrimaryTenantAdmin(tenantId);
    if (!adminUser) {
      return sendError(res, 404, 'Esta empresa no tiene un administrador activo asignado.');
    }

    const accessToken = issueAccessToken(adminUser);

    await appendAuditLog({
      tenantId,
      userId: req.currentUser?.id,
      userEmail: req.currentUser?.email,
      action: 'SUPERADMIN_IMPERSONATE_TENANT',
      entity: 'User',
      entityId: adminUser.id,
      metadata: { targetEmail: adminUser.email, tenantSlug: tenant.slug },
      ip: req.ip,
    });

    return res.json({
      success: true,
      message: `Sesión iniciada como ${adminUser.name} (${tenant.brandName}).`,
      data: {
        accessToken,
        user: sanitizeUser(adminUser),
        tenant,
      },
    });
  } catch (err) {
    return next(err);
  }
}
