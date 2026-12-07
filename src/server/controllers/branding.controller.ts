import type { NextFunction, Response } from 'express';
import sharp from 'sharp';
import { appendAuditLog } from '../config/prisma.ts';
import { resolveScopedTenantId, sendError, type AuthedRequest } from '../middleware/auth.middleware.ts';
import { fleetRepo } from '../repositories/fleet.repository.ts';
import { updateTenantBrandingSchema, uploadBrandingLogoSchema } from '../schemas/branding.schema.ts';
import {
  MAX_BRANDING_ASSET_BYTES,
  uploadTenantAsset,
  validateImageMagicBytes,
} from '../services/storage.service.ts';

function resolveBrandingTenantId(req: AuthedRequest, bodyTargetTenantId?: string): string | null {
  const user = req.currentUser;
  if (!user) return null;
  if (user.role === 'super_admin') {
    const queryId = typeof req.query.tenantId === 'string' ? req.query.tenantId.trim() : undefined;
    return bodyTargetTenantId || queryId || user.tenantId;
  }
  return resolveScopedTenantId(req);
}

async function processAndUploadTenantImage(params: {
  dataUrl: string;
  tenantId: string;
  assetName: 'logo' | 'favicon';
}): Promise<{ url: string; storage: 'supabase' | 'inline_preview'; path: string }> {
  const match = params.dataUrl.match(/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,([A-Za-z0-9+/=]+)$/i);
  if (!match) {
    throw new Error('BAD_FORMAT:Formato de imagen no soportado. Usa PNG, JPG, SVG o WebP.');
  }

  const rawBuffer = Buffer.from(match[2], 'base64');
  if (rawBuffer.length > MAX_BRANDING_ASSET_BYTES) {
    throw new Error('FILE_TOO_LARGE:El archivo supera el tamaño máximo permitido de 2 MB.');
  }

  const sig = validateImageMagicBytes(rawBuffer, { allowSvg: true });
  if (!sig) {
    throw new Error('BAD_MAGIC:Firma binaria de imagen inválida. Solo se permiten PNG, JPG, SVG o WebP.');
  }

  if (sig.format === 'svg') {
    return uploadTenantAsset({
      buffer: rawBuffer,
      contentType: 'image/svg+xml',
      tenantId: params.tenantId,
      assetName: params.assetName,
      extension: 'svg',
      dataUrlFallback: params.dataUrl,
    });
  }

  let pngBuffer = rawBuffer;
  let fallbackUrl = params.dataUrl;
  try {
    const maxDim = params.assetName === 'favicon' ? 128 : 512;
    pngBuffer = await sharp(rawBuffer)
      .rotate()
      .resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true })
      .png({ compressionLevel: 9 })
      .toBuffer();
    fallbackUrl = `data:image/png;base64,${pngBuffer.toString('base64')}`;
  } catch {
    if (sig.format !== 'png') {
      throw new Error('BAD_IMAGE:No se pudo decodificar la imagen seleccionada.');
    }
  }

  return uploadTenantAsset({
    buffer: pngBuffer,
    contentType: 'image/png',
    tenantId: params.tenantId,
    assetName: params.assetName,
    extension: 'png',
    dataUrlFallback: fallbackUrl,
  });
}

function handleAssetError(res: Response, err: unknown, next: NextFunction) {
  if (err instanceof Error) {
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

export async function getTenantBrandingController(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const tenantId = resolveBrandingTenantId(req);
    if (!tenantId) {
      return sendError(res, 400, 'Se requiere seleccionar una empresa (tenantId) para consultar su marca.');
    }
    const tenant = await fleetRepo.findTenantById(tenantId);
    if (!tenant) {
      return sendError(res, 404, 'Empresa no encontrada.');
    }
    return res.json({
      success: true,
      data: tenant,
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateTenantBrandingController(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = updateTenantBrandingSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de marca inválidos.');
    }

    const dto = parsed.data;
    const tenantId = resolveBrandingTenantId(req, dto.targetTenantId);
    if (!tenantId) {
      return sendError(res, 400, 'Se requiere tenantId válido para actualizar la identidad visual.');
    }

    const existing = await fleetRepo.findTenantById(tenantId);
    if (!existing) {
      return sendError(res, 404, 'Empresa no encontrada.');
    }

    let nextLogoUrl: string | null | undefined = undefined;
    let nextFaviconUrl: string | null | undefined = undefined;
    let storageMode: 'supabase' | 'inline_preview' | undefined = undefined;

    if (dto.removeLogo) {
      nextLogoUrl = null;
    } else if (dto.logoDataUrl) {
      const uploaded = await processAndUploadTenantImage({
        dataUrl: dto.logoDataUrl,
        tenantId,
        assetName: 'logo',
      });
      nextLogoUrl = uploaded.url;
      storageMode = uploaded.storage;
    }

    if (dto.removeFavicon) {
      nextFaviconUrl = null;
    } else if (dto.faviconDataUrl) {
      const uploaded = await processAndUploadTenantImage({
        dataUrl: dto.faviconDataUrl,
        tenantId,
        assetName: 'favicon',
      });
      nextFaviconUrl = uploaded.url;
      storageMode = storageMode ?? uploaded.storage;
    }

    const updated = await fleetRepo.updateTenantBranding(tenantId, {
      ...(dto.brandName !== undefined ? { brandName: dto.brandName } : {}),
      ...(dto.primaryColor !== undefined ? { primaryColor: dto.primaryColor } : {}),
      ...(dto.secondaryColor !== undefined ? { secondaryColor: dto.secondaryColor } : {}),
      ...(dto.customDomain !== undefined ? { customDomain: dto.customDomain } : {}),
      ...(nextLogoUrl !== undefined ? { logoUrl: nextLogoUrl } : {}),
      ...(nextFaviconUrl !== undefined ? { faviconUrl: nextFaviconUrl } : {}),
    });

    if (!updated) {
      return sendError(res, 404, 'No se pudo actualizar la empresa.');
    }

    await appendAuditLog({
      tenantId,
      userId: req.currentUser?.id,
      userEmail: req.currentUser?.email,
      action: 'TENANT_BRANDING_UPDATED',
      entity: 'Tenant',
      entityId: tenantId,
      metadata: {
        brandName: updated.brandName,
        primaryColor: updated.primaryColor,
        secondaryColor: updated.secondaryColor,
        hasLogo: Boolean(updated.logoUrl),
        customDomain: updated.customDomain ?? null,
        storageMode: storageMode ?? 'metadata_only',
      },
      ip: req.ip,
    });

    return res.json({
      success: true,
      message: 'Identidad visual actualizada y aplicada correctamente.',
      data: {
        tenant: updated,
        storageMode: storageMode ?? null,
      },
    });
  } catch (err) {
    return handleAssetError(res, err, next);
  }
}

export async function uploadTenantLogoController(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const parsed = uploadBrandingLogoSchema.safeParse(req.body);
    if (!parsed.success) {
      return sendError(res, 400, parsed.error.issues[0]?.message || 'Archivo inválido.');
    }

    const dto = parsed.data;
    const tenantId = resolveBrandingTenantId(req, dto.targetTenantId);
    if (!tenantId) {
      return sendError(res, 400, 'tenantId requerido para subir activos corporativos.');
    }

    const uploaded = await processAndUploadTenantImage({
      dataUrl: dto.dataUrl,
      tenantId,
      assetName: dto.assetType,
    });

    const updated = await fleetRepo.updateTenantBranding(
      tenantId,
      dto.assetType === 'favicon' ? { faviconUrl: uploaded.url } : { logoUrl: uploaded.url },
    );
    if (!updated) {
      return sendError(res, 404, 'Empresa no encontrada.');
    }

    await appendAuditLog({
      tenantId,
      userId: req.currentUser?.id,
      userEmail: req.currentUser?.email,
      action: dto.assetType === 'favicon' ? 'TENANT_FAVICON_UPLOADED' : 'TENANT_LOGO_UPLOADED',
      entity: 'Tenant',
      entityId: tenantId,
      metadata: { path: uploaded.path, storage: uploaded.storage },
      ip: req.ip,
    });

    return res.status(201).json({
      success: true,
      message: 'Logo corporativo validado y almacenado correctamente.',
      data: {
        url: uploaded.url,
        path: uploaded.path,
        storage: uploaded.storage,
        tenant: updated,
      },
    });
  } catch (err) {
    return handleAssetError(res, err, next);
  }
}
