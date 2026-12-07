import 'dotenv/config';
import crypto from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const EVIDENCE_BUCKET = process.env.SUPABASE_STORAGE_BUCKET || 'fleetcore-evidence';
const TENANT_ASSETS_BUCKET = process.env.SUPABASE_TENANT_ASSETS_BUCKET || 'tenant-assets';
export const MAX_BRANDING_ASSET_BYTES = 2 * 1024 * 1024; // 2 MB

let supabaseAdmin: SupabaseClient | null = null;

function getSupabaseAdmin(): SupabaseClient | null {
  if (supabaseAdmin) return supabaseAdmin;
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  supabaseAdmin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return supabaseAdmin;
}

export type AllowedImageFormat = 'png' | 'jpeg' | 'webp' | 'svg';

function looksLikeSafeSvg(buffer: Buffer): { valid: boolean; unsafeReason?: string } {
  const text = buffer.toString('utf8').replace(/^\uFEFF/, '').trim();
  if (!text) return { valid: false };
  const normalized = text.replace(/^<\?xml[^>]*\?>\s*/i, '').replace(/^<!--[\s\S]*?-->\s*/g, '').trim();
  if (!/^<svg[\s>]/i.test(normalized) || !/<\/svg>\s*$/i.test(normalized)) {
    return { valid: false };
  }

  const forbiddenPatterns: Array<[RegExp, string]> = [
    [/<script[\s>]/i, 'El SVG contiene etiquetas <script> no permitidas.'],
    [/<foreignObject[\s>]/i, 'El SVG contiene <foreignObject> no permitido.'],
    [/<(iframe|object|embed|applet|meta|link)[\s>]/i, 'El SVG contiene elementos embebidos prohibidos.'],
    [/\bon[a-z]+\s*=/i, 'El SVG contiene manejadores de eventos inline (on*) prohibidos.'],
    [/(javascript|vbscript)\s*:/i, 'El SVG contiene URLs ejecutables prohibidas.'],
    [/data\s*:\s*text\/html/i, 'El SVG contiene payloads data:text/html prohibidos.'],
  ];

  for (const [pattern, reason] of forbiddenPatterns) {
    if (pattern.test(text)) {
      return { valid: true, unsafeReason: reason };
    }
  }
  return { valid: true };
}

export function validateImageMagicBytes(
  buffer: Buffer,
  options: { allowSvg?: boolean } = {},
): { format: AllowedImageFormat; contentType: string; extension: string } | null {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { format: 'png', contentType: 'image/png', extension: 'png' };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { format: 'jpeg', contentType: 'image/jpeg', extension: 'jpg' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { format: 'webp', contentType: 'image/webp', extension: 'webp' };
  }

  if (options.allowSvg) {
    const svgCheck = looksLikeSafeSvg(buffer);
    if (svgCheck.valid) {
      if (svgCheck.unsafeReason) {
        throw new Error(`UNSAFE_SVG:${svgCheck.unsafeReason}`);
      }
      return { format: 'svg', contentType: 'image/svg+xml', extension: 'svg' };
    }
  }

  return null;
}

export async function uploadEvidenceImage(params: {
  buffer: Buffer;
  contentType: string;
  folder: string;
  extension: string;
  dataUrlFallback: string;
}): Promise<{ url: string; storage: 'supabase' | 'inline_preview' }> {
  const client = getSupabaseAdmin();
  if (!client) {
    return { url: params.dataUrlFallback, storage: 'inline_preview' };
  }

  const safeFolder = params.folder.replace(/[^a-zA-Z0-9/_-]/g, '').replace(/^\/+|\/+$/g, '') || 'evidence';
  const safeExt = params.extension.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'webp';
  const objectPath = `${safeFolder}/${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${safeExt}`;

  const upload = () =>
    client.storage.from(EVIDENCE_BUCKET).upload(objectPath, params.buffer, {
      contentType: params.contentType,
      cacheControl: '31536000',
      upsert: false,
    });

  let { error } = await upload();
  if (error && /bucket not found/i.test(error.message)) {
    await client.storage.createBucket(EVIDENCE_BUCKET, { public: true, fileSizeLimit: 10 * 1024 * 1024 });
    const retry = await upload();
    error = retry.error;
  }

  if (error) {
    throw new Error(`Error subiendo comprobante a Supabase Storage: ${error.message}`);
  }

  const { data } = client.storage.from(EVIDENCE_BUCKET).getPublicUrl(objectPath);
  return { url: data.publicUrl, storage: 'supabase' };
}

export async function uploadTenantAsset(params: {
  buffer: Buffer;
  contentType: string;
  tenantId: string;
  assetName: 'logo' | 'favicon';
  extension: 'png' | 'svg';
  dataUrlFallback: string;
}): Promise<{ url: string; storage: 'supabase' | 'inline_preview'; path: string }> {
  const safeTenantId = params.tenantId.replace(/[^a-zA-Z0-9_-]/g, '') || 'default';
  const objectPath = `${safeTenantId}/${params.assetName}.${params.extension}`;

  const client = getSupabaseAdmin();
  if (!client) {
    return { url: params.dataUrlFallback, storage: 'inline_preview', path: objectPath };
  }

  const upload = () =>
    client.storage.from(TENANT_ASSETS_BUCKET).upload(objectPath, params.buffer, {
      contentType: params.contentType,
      cacheControl: '3600',
      upsert: true,
    });

  let { error } = await upload();
  if (error && /bucket not found/i.test(error.message)) {
    await client.storage.createBucket(TENANT_ASSETS_BUCKET, {
      public: true,
      fileSizeLimit: MAX_BRANDING_ASSET_BYTES,
    });
    const retry = await upload();
    error = retry.error;
  }

  if (error) {
    throw new Error(`Error subiendo activo corporativo a Supabase Storage: ${error.message}`);
  }

  const { data } = client.storage.from(TENANT_ASSETS_BUCKET).getPublicUrl(objectPath);
  const cacheBustedUrl = `${data.publicUrl}?v=${Date.now()}`;
  return { url: cacheBustedUrl, storage: 'supabase', path: objectPath };
}
