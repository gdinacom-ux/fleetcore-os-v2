import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import cookieParser from 'cookie-parser';
import sharp from 'sharp';
import { z } from 'zod';
import {
  appendAuditLog,
  ensureDatabaseConnection,
  isDatabaseConnected,
  prisma,
} from './src/server/config/prisma.ts';
import {
  requireAuth,
  sendError,
  type AuthedRequest,
} from './src/server/middleware/auth.middleware.ts';
import { fleetRepo } from './src/server/repositories/fleet.repository.ts';
import {
  checkLoginRateLimit,
  clearLoginFailures,
  issueAccessToken,
  recordLoginFailure,
  sanitizeUser,
  verifyPassword,
} from './src/server/services/auth.service.ts';
import { uploadEvidenceImage, validateImageMagicBytes } from './src/server/services/storage.service.ts';
import { vehicleRouter } from './src/server/routes/vehicle.routes.ts';
import { maintenanceRouter } from './src/server/routes/maintenance.routes.ts';
import { sparePartRouter, workOrderRouter } from './src/server/routes/workOrder.routes.ts';
import { fuelRouter } from './src/server/routes/fuel.routes.ts';
import { dashboardRouter } from './src/server/routes/dashboard.routes.ts';
import { tenantRouter } from './src/server/routes/tenant.routes.ts';
import { brandingRouter } from './src/server/routes/branding.routes.ts';
import { superAdminRouter } from './src/server/routes/superadmin.routes.ts';
import { backupRouter, restoreRouter } from './src/server/routes/backup.routes.ts';
import { userRouter } from './src/server/routes/user.routes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const dbProbe = await ensureDatabaseConnection();

  const app = express();
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '15mb' }));
  app.use(cookieParser());

  // --- Health Endpoint ---
  app.get('/api/health', async (_req, res) => {
    if (!isDatabaseConnected()) {
      return res.json({
        success: true,
        service: 'FleetCore OS',
        mode: dbProbe === 'unconfigured' ? 'preview_memory' : 'degraded',
        dbConnected: false,
        timestamp: new Date().toISOString(),
      });
    }
    try {
      await prisma.$queryRaw`SELECT 1`;
      return res.json({
        success: true,
        service: 'FleetCore OS',
        mode: 'postgresql',
        dbConnected: true,
        timestamp: new Date().toISOString(),
      });
    } catch {
      return res.status(503).json({
        success: false,
        service: 'FleetCore OS',
        mode: 'disconnected',
        dbConnected: false,
        timestamp: new Date().toISOString(),
      });
    }
  });

  // --- Public White-Label Tenant Branding Lookup (sin PII) ---
  app.get('/api/public/tenants', async (_req, res, next) => {
    try {
      const tenants = await fleetRepo.listPublicTenantBrandings();
      return res.json({ success: true, data: tenants });
    } catch (err) {
      return next(err);
    }
  });

  // --- Authentication & 14-Day Trial Onboarding ---
  const loginHandler = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const schema = z.object({
        email: z.string().trim().email('Ingresa un correo electrónico válido.'),
        password: z.string().min(1, 'La contraseña es obligatoria.'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, parsed.error.issues[0]?.message || 'Credenciales inválidas.');
      }

      const email = parsed.data.email.trim().toLowerCase();
      const rateKey = `${req.ip || '127.0.0.1'}:${email}`;
      const rate = checkLoginRateLimit(rateKey);
      if (!rate.allowed) {
        return sendError(res, 429, `Demasiados intentos. Espera ${rate.retryAfterSec}s.`);
      }

      const user = await fleetRepo.findUserByEmail(email);
      if (!user || !verifyPassword(parsed.data.password, user.salt, user.passwordHash)) {
        const fail = recordLoginFailure(rateKey);
        return sendError(
          res,
          401,
          fail.locked
            ? `Cuenta bloqueada temporalmente. Espera ${fail.retryAfterSec}s.`
            : `Correo o contraseña incorrectos. Intentos restantes: ${fail.remaining}.`,
        );
      }

      if (!user.active) {
        return sendError(res, 403, 'Usuario desactivado. Contacta al administrador.');
      }

      let tenant: Awaited<ReturnType<typeof fleetRepo.findTenantById>> = null;
      if (user.role !== 'super_admin') {
        if (!user.tenantId) return sendError(res, 403, 'Cuenta sin empresa asignada.');
        tenant = await fleetRepo.findTenantById(user.tenantId);
        if (!tenant || tenant.status === 'SUSPENDED') {
          return sendError(res, 403, 'La empresa se encuentra suspendida.');
        }
        if (tenant.status === 'EXPIRED' || (tenant.status === 'TRIAL' && new Date(tenant.trialEndsAt).getTime() < Date.now())) {
          return sendError(res, 402, 'El periodo de prueba de 14 días ha expirado.');
        }
      }

      clearLoginFailures(rateKey);
      const accessToken = issueAccessToken(user);

      await appendAuditLog({
        tenantId: user.tenantId || 'platform',
        userId: user.id,
        userEmail: user.email,
        action: 'LOGIN_SUCCESS',
        entity: 'Auth',
        entityId: user.id,
        ip: req.ip,
      });

      return res.json({
        success: true,
        message: 'Sesión iniciada.',
        data: {
          accessToken,
          user: sanitizeUser(user),
          tenant,
        },
      });
    } catch (err) {
      return next(err);
    }
  };

  app.post('/api/auth/login', loginHandler);
  app.post('/api/v1/auth/login', loginHandler);

  app.post('/api/auth/onboarding', async (req, res, next) => {
    try {
      const schema = z.object({
        brandName: z.string().trim().min(2, 'Nombre de empresa obligatorio.').max(120),
        slug: z
          .string()
          .trim()
          .min(2)
          .max(48)
          .regex(/^[a-z0-9-]+$/, 'El slug solo permite minúsculas, números y guiones.'),
        adminName: z.string().trim().min(2, 'Nombre del administrador obligatorio.').max(100),
        contactEmail: z.string().trim().email('Correo inválido.'),
        adminPassword: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres.').max(128),
        plan: z.enum(['starter', 'pro', 'enterprise']).default('pro'),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de registro inválidos.');
      }

      const { tenant, admin } = await fleetRepo.createTrialTenant(parsed.data);
      const accessToken = issueAccessToken(admin);

      return res.status(201).json({
        success: true,
        message: 'Empresa creada con prueba gratuita de 14 días.',
        data: {
          accessToken,
          user: sanitizeUser(admin),
          tenant,
        },
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'SLUG_EXISTS') {
        return sendError(res, 409, 'Este identificador de empresa ya está en uso.');
      }
      if (err instanceof Error && err.message === 'EMAIL_EXISTS') {
        return sendError(res, 409, 'Este correo electrónico ya está registrado.');
      }
      return next(err);
    }
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    return res.json({
      success: true,
      data: {
        user: sanitizeUser(req.currentUser!),
        tenant: req.currentTenant ?? null,
      },
    });
  });

  const changePasswordHandler = async (req: AuthedRequest, res: Response, next: NextFunction) => {
    try {
      const actor = req.currentUser;
      if (!actor) return sendError(res, 401, 'No autenticado.');

      const schema = z.object({
        currentPassword: z.string().min(1, 'La contraseña actual o temporal es obligatoria.'),
        newPassword: z
          .string()
          .min(8, 'La nueva contraseña debe tener al menos 8 caracteres.')
          .max(128, 'La nueva contraseña excede la longitud máxima.'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return sendError(res, 400, parsed.error.issues[0]?.message || 'Datos de contraseña inválidos.');
      }

      if (!verifyPassword(parsed.data.currentPassword, actor.salt, actor.passwordHash)) {
        return sendError(res, 401, 'La contraseña actual o temporal ingresada es incorrecta.');
      }

      if (parsed.data.currentPassword === parsed.data.newPassword) {
        return sendError(res, 400, 'La nueva contraseña debe ser diferente a la contraseña temporal.');
      }

      const updated = await fleetRepo.changeUserPassword(actor.id, parsed.data.newPassword);
      if (!updated) {
        return sendError(res, 404, 'Usuario no encontrado.');
      }

      const accessToken = issueAccessToken(updated);

      await appendAuditLog({
        tenantId: updated.tenantId || 'platform',
        userId: updated.id,
        userEmail: updated.email,
        action: 'PASSWORD_CHANGED_BY_USER',
        entity: 'User',
        entityId: updated.id,
        ip: req.ip,
      });

      return res.status(200).json({
        success: true,
        message: 'Contraseña actualizada correctamente.',
        data: {
          accessToken,
          user: sanitizeUser(updated),
        },
      });
    } catch (err) {
      return next(err);
    }
  };

  app.post('/api/auth/change-password', requireAuth, changePasswordHandler);
  app.post('/api/v1/auth/change-password', requireAuth, changePasswordHandler);

  // --- Tenant Team Management (Drivers, Mechanics & Password Reset) ---
  app.use('/api/users', userRouter);
  app.use('/api/v1/users', userRouter);

  // --- Evidence & Receipt Image Upload (Magic Bytes + Supabase Storage) ---
  app.post('/api/uploads/evidence', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const schema = z.object({
        dataUrl: z.string().min(20),
        folder: z.enum(['work-orders', 'fuel-receipts']).default('work-orders'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return sendError(res, 400, 'Archivo de imagen inválido.');

      const match = parsed.data.dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i);
      if (!match) return sendError(res, 400, 'Formato no soportado. Usa PNG, JPG o WEBP.');

      const rawBuffer = Buffer.from(match[2], 'base64');
      if (rawBuffer.length > 5 * 1024 * 1024) {
        return sendError(res, 413, 'La imagen supera el límite de 5 MB.');
      }
      const sig = validateImageMagicBytes(rawBuffer);
      if (!sig) return sendError(res, 400, 'Firma binaria de imagen inválida.');

      let finalBuffer = rawBuffer;
      let contentType = sig.contentType;
      let extension = sig.extension;
      try {
        finalBuffer = await sharp(rawBuffer)
          .rotate()
          .resize({ width: 1200, height: 1200, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 82 })
          .toBuffer();
        contentType = 'image/webp';
        extension = 'webp';
      } catch {
        // mantiene el buffer original si sharp no logra decodificar
      }

      const tenantId = req.currentUser!.tenantId || 'platform';
      const result = await uploadEvidenceImage({
        buffer: finalBuffer,
        contentType,
        folder: `${tenantId}/${parsed.data.folder}`,
        extension,
        dataUrlFallback: parsed.data.dataUrl,
      });

      return res.status(201).json({ success: true, message: 'Comprobante cargado.', data: result });
    } catch (err) {
      return next(err);
    }
  });

  // --- Core SaaS Domain Routes ---
  app.use('/api/vehicles', vehicleRouter);
  app.use('/api/maintenance', maintenanceRouter);
  app.use('/api/work-orders', workOrderRouter);
  app.use('/api/spare-parts', sparePartRouter);
  app.use('/api/fuel', fuelRouter);
  app.use('/api/dashboard', dashboardRouter);
  app.use('/api/tenants', tenantRouter);
  app.use('/api/superadmin', superAdminRouter);
  app.use('/api/tenant/branding', brandingRouter);
  app.use('/api/v1/tenant/backup', backupRouter);
  app.use('/api/v1/tenant/restore', restoreRouter);

  // --- Error Handler ---
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[API Error]', err);
    if (err && typeof err === 'object' && 'code' in err) {
      const code = String((err as { code?: unknown }).code);
      if (code === 'P2002') {
        return sendError(res, 409, 'Ya existe un registro con ese identificador único (placa, VIN o correo).');
      }
      if (code === 'P2003') {
        return sendError(res, 400, 'Referencia inválida a vehículo, usuario o empresa.');
      }
    }
    const message = err instanceof Error ? err.message : 'Error interno del servidor.';
    return sendError(res, 500, message);
  });

  // --- Vite Dev / Production Static SPA ---
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result?.code) return next();
        const patched = result.code.replace(
          /const transport = normalizeModuleRunnerTransport\(\(\(\) => \{[\s\S]*?\}\)\(\)\);/,
          'const transport = normalizeModuleRunnerTransport({ connect() {}, disconnect() {}, send() {} });',
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        return res.send(patched);
      } catch {
        return next();
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const targetDist = fs.existsSync(distDir) ? distDir : __dirname;
    app.use(express.static(targetDist));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(targetDist, 'index.html'));
    });
  }

  const server = http.createServer(app);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[FleetCore OS] Servidor Express escuchando en http://0.0.0.0:${PORT} (DB: ${dbProbe})`);
  });
}

void startServer();
