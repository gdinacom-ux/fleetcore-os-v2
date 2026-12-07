import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, type Prisma } from '@prisma/client';
import { buildSeedDatabase, DEMO_ACCOUNT_CREDENTIALS } from '../seedData.ts';
import { verifyPassword } from '../services/auth.service.ts';
import type { Role } from '../../types/fleet.ts';

// ---------------------------------------------------------------------------
// Supabase PgBouncer (puerto 6543) & Conexión Directa (puerto 5432) Resiliente
// ---------------------------------------------------------------------------
function resolveSupabaseCa(): string | undefined {
  const envVal = process.env.SUPABASE_CA_CERT?.trim();
  if (envVal) {
    if (envVal.includes('BEGIN CERTIFICATE')) {
      return envVal.replace(/\\n/g, '\n');
    }
    const resolvedEnvPath = path.resolve(process.cwd(), envVal);
    if (fs.existsSync(resolvedEnvPath)) {
      const content = fs.readFileSync(resolvedEnvPath, 'utf8');
      if (content.includes('BEGIN CERTIFICATE')) {
        return content;
      }
    }
  }
  const localCertPath = path.resolve(process.cwd(), 'prod-ca-2021.crt');
  if (fs.existsSync(localCertPath)) {
    const content = fs.readFileSync(localCertPath, 'utf8');
    if (content.includes('BEGIN CERTIFICATE')) {
      return content;
    }
  }
  return undefined;
}

function stripPgSslMode(connectionString: string | undefined): string | undefined {
  if (!connectionString) return undefined;
  try {
    const url = new URL(connectionString);
    if (url.searchParams.has('sslmode')) {
      url.searchParams.delete('sslmode');
      return url.toString();
    }
    return connectionString;
  } catch {
    return connectionString;
  }
}

function resolvePoolMax(connectionString: string | undefined): number {
  if (process.env.PG_POOL_MAX) {
    const parsed = Number(process.env.PG_POOL_MAX);
    if (Number.isFinite(parsed) && parsed >= 1) return Math.min(parsed, 20);
  }
  if (connectionString) {
    try {
      const url = new URL(connectionString);
      const limitParam = url.searchParams.get('connection_limit');
      if (limitParam) {
        const parsed = Number(limitParam);
        if (Number.isFinite(parsed) && parsed >= 1) return Math.min(parsed, 20);
      }
      if (url.port === '6543' || url.searchParams.get('pgbouncer') === 'true') {
        return process.env.NODE_ENV === 'production' ? 1 : 3;
      }
    } catch {
      // ignora URL malformada hasta que el probe reporte el error
    }
  }
  return process.env.NODE_ENV === 'production' ? 1 : 5;
}

declare global {
  var __fleetPgPool: Pool | undefined;
  var __fleetPrisma: PrismaClient | undefined;
  var __fleetDbConnected: boolean | undefined;
}

function createPgPool(rawUrl?: string): Pool {
  const rawConnectionString = (rawUrl ?? process.env.DATABASE_URL)?.trim();
  const connectionString = stripPgSslMode(rawConnectionString);
  const caCert = resolveSupabaseCa();
  const maxConnections = resolvePoolMax(rawConnectionString);

  const pool = new Pool({
    connectionString,
    max: maxConnections,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 8_000,
    allowExitOnIdle: false,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    ssl: caCert ? { ca: caCert, rejectUnauthorized: false } : { rejectUnauthorized: false },
  });

  pool.on('error', (err) => {
    console.error('[PostgreSQL Pool] Error de socket inactivo (auto-recuperando):', err.message);
  });

  return pool;
}

function createPrismaClient(pool: Pool): PrismaClient {
  const adapter = new PrismaPg(pool);
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === 'development' ? ['warn'] : ['error'],
  });
}

export let pgPool: Pool = globalThis.__fleetPgPool ?? createPgPool();
export let prisma: PrismaClient = globalThis.__fleetPrisma ?? createPrismaClient(pgPool);
let dbConnected = globalThis.__fleetDbConnected ?? false;

if (process.env.NODE_ENV !== 'production') {
  globalThis.__fleetPgPool = pgPool;
  globalThis.__fleetPrisma = prisma;
}

export function isDatabaseConnected(): boolean {
  return dbConnected;
}

function buildSyncedPoolerUrl(primaryUrl: string, directUrl: string): string | null {
  try {
    const primary = new URL(primaryUrl);
    const direct = new URL(directUrl);
    if (!direct.password || primary.password === direct.password) {
      return null;
    }
    primary.password = direct.password;
    return primary.toString();
  } catch {
    return null;
  }
}

async function activatePool(candidatePool: Pool): Promise<void> {
  const oldPool = pgPool;
  pgPool = candidatePool;
  prisma = createPrismaClient(candidatePool);
  if (process.env.NODE_ENV !== 'production') {
    globalThis.__fleetPgPool = pgPool;
    globalThis.__fleetPrisma = prisma;
  }
  void oldPool.end().catch(() => {});
}

async function runSchemaStep(pool: Pool, label: string, sql: string): Promise<void> {
  try {
    await pool.query(sql);
  } catch (err) {
    console.warn(
      `[PostgreSQL] Aviso en paso de esquema (${label}):`,
      err instanceof Error ? err.message : String(err),
    );
  }
}

async function ensureSchemaReady(pool: Pool): Promise<void> {
  await runSchemaStep(
    pool,
    'enums',
    `
      DO $$ BEGIN CREATE TYPE "TenantStatus" AS ENUM ('TRIAL', 'ACTIVE', 'SUSPENDED', 'EXPIRED'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE "Role" AS ENUM ('super_admin', 'tenant_admin', 'mechanic', 'driver'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE "VehicleStatus" AS ENUM ('ACTIVE', 'IN_SHOP', 'INACTIVE'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE "FuelType" AS ENUM ('GASOLINE', 'DIESEL', 'HYBRID', 'ELECTRIC', 'LPG'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE "MaintenanceType" AS ENUM ('PREVENTIVE', 'CORRECTIVE', 'INSPECTION'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE "WorkOrderStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'); EXCEPTION WHEN duplicate_object THEN null; END $$;
      DO $$ BEGIN CREATE TYPE "WorkOrderPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT'); EXCEPTION WHEN duplicate_object THEN null; END $$;
    `,
  );

  // PostgreSQL requiere ALTER TYPE ... ADD VALUE fuera de bloques multi-sentencia/transacción
  for (const roleVal of ['super_admin', 'tenant_admin', 'mechanic', 'driver']) {
    await runSchemaStep(pool, `Role:${roleVal}`, `ALTER TYPE "Role" ADD VALUE IF NOT EXISTS '${roleVal}'`);
  }
  for (const statusVal of ['TRIAL', 'ACTIVE', 'SUSPENDED', 'EXPIRED']) {
    await runSchemaStep(
      pool,
      `TenantStatus:${statusVal}`,
      `ALTER TYPE "TenantStatus" ADD VALUE IF NOT EXISTS '${statusVal}'`,
    );
  }

  await runSchemaStep(
    pool,
    'Tenant',
    `
      CREATE TABLE IF NOT EXISTS "Tenant" (
        "id" TEXT NOT NULL,
        "slug" TEXT NOT NULL,
        "brandName" TEXT,
        "shortName" TEXT NOT NULL,
        "logoUrl" TEXT,
        "faviconUrl" TEXT,
        "primaryColor" TEXT NOT NULL DEFAULT '#0f172a',
        "secondaryColor" TEXT NOT NULL DEFAULT '#2563eb',
        "customDomain" TEXT,
        "contactEmail" TEXT NOT NULL DEFAULT '',
        "phone" TEXT,
        "address" TEXT,
        "timezone" TEXT NOT NULL DEFAULT 'America/Bogota',
        "currency" TEXT NOT NULL DEFAULT 'USD',
        "distanceUnit" TEXT NOT NULL DEFAULT 'km',
        "volumeUnit" TEXT NOT NULL DEFAULT 'L',
        "plan" TEXT NOT NULL DEFAULT 'pro',
        "status" "TenantStatus" NOT NULL DEFAULT 'TRIAL',
        "trialEndsAt" TIMESTAMP(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP + INTERVAL '14 days'),
        "maxVehicles" INTEGER NOT NULL DEFAULT 100,
        "maxDrivers" INTEGER NOT NULL DEFAULT 50,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "Tenant_pkey" PRIMARY KEY ("id")
      );
      CREATE UNIQUE INDEX IF NOT EXISTS "Tenant_slug_key" ON "Tenant"("slug");

      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "brandName" TEXT;
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "shortName" TEXT NOT NULL DEFAULT 'FLEET';
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "logoUrl" TEXT;
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "faviconUrl" TEXT;
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "primaryColor" TEXT NOT NULL DEFAULT '#0f172a';
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "secondaryColor" TEXT NOT NULL DEFAULT '#2563eb';
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "customDomain" TEXT;
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "contactEmail" TEXT NOT NULL DEFAULT '';
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "phone" TEXT;
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "address" TEXT;
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "timezone" TEXT NOT NULL DEFAULT 'America/Bogota';
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "currency" TEXT NOT NULL DEFAULT 'USD';
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "distanceUnit" TEXT NOT NULL DEFAULT 'km';
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "volumeUnit" TEXT NOT NULL DEFAULT 'L';
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "plan" TEXT NOT NULL DEFAULT 'pro';
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "trialEndsAt" TIMESTAMP(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP + INTERVAL '14 days');
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "maxVehicles" INTEGER NOT NULL DEFAULT 100;
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "maxDrivers" INTEGER NOT NULL DEFAULT 50;
      ALTER TABLE "Tenant" ALTER COLUMN "maxDrivers" SET DEFAULT 50;
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
      ALTER TABLE "Tenant" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
      CREATE INDEX IF NOT EXISTS "Tenant_customDomain_idx" ON "Tenant"("customDomain");
      UPDATE "Tenant" SET "contactEmail" = '' WHERE "contactEmail" IS NULL;
      UPDATE "Tenant" SET "primaryColor" = '#0f172a' WHERE "primaryColor" IS NULL;
      UPDATE "Tenant" SET "secondaryColor" = '#2563eb' WHERE "secondaryColor" IS NULL;
      UPDATE "Tenant" SET "maxDrivers" = 50 WHERE "maxDrivers" IS NULL;
      UPDATE "Tenant" SET "trialEndsAt" = CURRENT_TIMESTAMP + INTERVAL '14 days' WHERE "trialEndsAt" IS NULL;

      DO $$ BEGIN ALTER TABLE "Tenant" ALTER COLUMN "brandName" DROP NOT NULL; EXCEPTION WHEN undefined_column THEN null; END $$;
      DO $$ BEGIN ALTER TABLE "Tenant" ALTER COLUMN "palette" DROP NOT NULL; EXCEPTION WHEN undefined_column THEN null; END $$;
      DO $$ BEGIN ALTER TABLE "Tenant" ALTER COLUMN "typography" DROP NOT NULL; EXCEPTION WHEN undefined_column THEN null; END $$;
      DO $$ BEGIN ALTER TABLE "Tenant" ALTER COLUMN "language" DROP NOT NULL; EXCEPTION WHEN undefined_column THEN null; END $$;
      DO $$ BEGIN ALTER TABLE "Tenant" ALTER COLUMN "config" DROP NOT NULL; EXCEPTION WHEN undefined_column THEN null; END $$;

      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'Tenant' AND column_name = 'status' AND udt_name <> 'TenantStatus'
        ) THEN
          ALTER TABLE "Tenant" ALTER COLUMN "status" DROP DEFAULT;
          ALTER TABLE "Tenant"
            ALTER COLUMN "status" TYPE "TenantStatus"
            USING (
              CASE UPPER("status"::text)
                WHEN 'TRIAL' THEN 'TRIAL'::"TenantStatus"
                WHEN 'ACTIVE' THEN 'ACTIVE'::"TenantStatus"
                WHEN 'SUSPENDED' THEN 'SUSPENDED'::"TenantStatus"
                WHEN 'EXPIRED' THEN 'EXPIRED'::"TenantStatus"
                ELSE 'ACTIVE'::"TenantStatus"
              END
            );
          ALTER TABLE "Tenant" ALTER COLUMN "status" SET DEFAULT 'TRIAL'::"TenantStatus";
        END IF;
      END $$;
    `,
  );

  await runSchemaStep(
    pool,
    'User',
    `
      CREATE TABLE IF NOT EXISTS "User" (
        "id" TEXT NOT NULL,
        "tenantId" TEXT,
        "email" TEXT NOT NULL,
        "passwordHash" TEXT NOT NULL,
        "salt" TEXT NOT NULL,
        "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
        "role" "Role" NOT NULL DEFAULT 'driver',
        "name" TEXT NOT NULL,
        "phone" TEXT,
        "licenseNumber" TEXT,
        "specialty" TEXT,
        "active" BOOLEAN NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "User_pkey" PRIMARY KEY ("id")
      );
      CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email");

      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "tenantId" TEXT;
      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "passwordHash" TEXT NOT NULL DEFAULT '';
      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "salt" TEXT NOT NULL DEFAULT '';
      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "role" "Role" NOT NULL DEFAULT 'driver';
      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "name" TEXT NOT NULL DEFAULT '';
      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "phone" TEXT;
      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "licenseNumber" TEXT;
      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "specialty" TEXT;
      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "active" BOOLEAN NOT NULL DEFAULT true;
      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
      ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

      -- Garantizar que tenantId sea nullable para super_admin incluso en esquemas legados
      DO $$ BEGIN ALTER TABLE "User" ALTER COLUMN "tenantId" DROP NOT NULL; EXCEPTION WHEN undefined_column THEN null; END $$;
      DO $$ BEGIN ALTER TABLE "User" ALTER COLUMN "password" DROP NOT NULL; EXCEPTION WHEN undefined_column THEN null; END $$;
      DO $$ BEGIN ALTER TABLE "User" ALTER COLUMN "username" DROP NOT NULL; EXCEPTION WHEN undefined_column THEN null; END $$;

      DO $$
      BEGIN
        IF EXISTS (
          SELECT 1 FROM information_schema.columns
          WHERE table_name = 'User' AND column_name = 'role' AND udt_name <> 'Role'
        ) THEN
          ALTER TABLE "User" ALTER COLUMN "role" DROP DEFAULT;
          ALTER TABLE "User"
            ALTER COLUMN "role" TYPE "Role"
            USING (
              CASE LOWER("role"::text)
                WHEN 'super_admin' THEN 'super_admin'::"Role"
                WHEN 'tenant_admin' THEN 'tenant_admin'::"Role"
                WHEN 'gym_admin' THEN 'tenant_admin'::"Role"
                WHEN 'admin' THEN 'tenant_admin'::"Role"
                WHEN 'staff' THEN 'tenant_admin'::"Role"
                WHEN 'mechanic' THEN 'mechanic'::"Role"
                WHEN 'trainer' THEN 'mechanic'::"Role"
                WHEN 'coach' THEN 'mechanic'::"Role"
                ELSE 'driver'::"Role"
              END
            );
          ALTER TABLE "User" ALTER COLUMN "role" SET DEFAULT 'driver'::"Role";
        END IF;
      END $$;

      CREATE INDEX IF NOT EXISTS "User_tenantId_idx" ON "User"("tenantId");
      CREATE INDEX IF NOT EXISTS "User_tenantId_role_active_idx" ON "User"("tenantId", "role", "active");
    `,
  );

  await runSchemaStep(
    pool,
    'DomainTables',
    `
      CREATE TABLE IF NOT EXISTS "Vehicle" (
        "id" TEXT NOT NULL,
        "tenantId" TEXT NOT NULL,
        "plate" TEXT NOT NULL,
        "brand" TEXT NOT NULL,
        "model" TEXT NOT NULL,
        "year" INTEGER NOT NULL,
        "vin" TEXT NOT NULL,
        "fuelType" "FuelType" NOT NULL DEFAULT 'GASOLINE',
        "currentOdometer" INTEGER NOT NULL DEFAULT 0,
        "baselineKmPerUnit" DOUBLE PRECISION NOT NULL DEFAULT 10.0,
        "status" "VehicleStatus" NOT NULL DEFAULT 'ACTIVE',
        "assignedDriverId" TEXT,
        "notes" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "Vehicle_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "Vehicle_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT "Vehicle_assignedDriverId_fkey" FOREIGN KEY ("assignedDriverId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
      );
      CREATE UNIQUE INDEX IF NOT EXISTS "Vehicle_tenantId_plate_key" ON "Vehicle"("tenantId", "plate");
      CREATE UNIQUE INDEX IF NOT EXISTS "Vehicle_tenantId_vin_key" ON "Vehicle"("tenantId", "vin");
      CREATE INDEX IF NOT EXISTS "Vehicle_tenantId_idx" ON "Vehicle"("tenantId");
      CREATE INDEX IF NOT EXISTS "Vehicle_tenantId_status_idx" ON "Vehicle"("tenantId", "status");

      CREATE TABLE IF NOT EXISTS "MaintenancePlan" (
        "id" TEXT NOT NULL,
        "tenantId" TEXT NOT NULL,
        "vehicleId" TEXT NOT NULL,
        "name" TEXT NOT NULL,
        "description" TEXT,
        "maintenanceType" "MaintenanceType" NOT NULL DEFAULT 'PREVENTIVE',
        "intervalKm" INTEGER,
        "intervalDays" INTEGER,
        "warningThresholdKm" INTEGER NOT NULL DEFAULT 500,
        "warningThresholdDays" INTEGER NOT NULL DEFAULT 14,
        "lastPerformedKm" INTEGER NOT NULL DEFAULT 0,
        "lastPerformedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "nextDueKm" INTEGER,
        "nextDueAt" TIMESTAMP(3),
        "notifyDriver" BOOLEAN NOT NULL DEFAULT true,
        "notifyAdmin" BOOLEAN NOT NULL DEFAULT true,
        "lastAlertSentAt" TIMESTAMP(3),
        "active" BOOLEAN NOT NULL DEFAULT true,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "MaintenancePlan_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "MaintenancePlan_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT "MaintenancePlan_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE
      );
      CREATE INDEX IF NOT EXISTS "MaintenancePlan_tenantId_idx" ON "MaintenancePlan"("tenantId");
      CREATE INDEX IF NOT EXISTS "MaintenancePlan_tenantId_vehicleId_active_idx" ON "MaintenancePlan"("tenantId", "vehicleId", "active");

      CREATE TABLE IF NOT EXISTS "WorkOrder" (
        "id" TEXT NOT NULL,
        "tenantId" TEXT NOT NULL,
        "code" TEXT NOT NULL,
        "vehicleId" TEXT NOT NULL,
        "reportedById" TEXT,
        "assignedMechanicId" TEXT,
        "externalWorkshop" TEXT,
        "title" TEXT NOT NULL,
        "failureDescription" TEXT NOT NULL,
        "maintenanceType" "MaintenanceType" NOT NULL DEFAULT 'CORRECTIVE',
        "priority" "WorkOrderPriority" NOT NULL DEFAULT 'MEDIUM',
        "status" "WorkOrderStatus" NOT NULL DEFAULT 'PENDING',
        "odometerAtReport" INTEGER NOT NULL,
        "laborCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "partsCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "totalCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "evidenceUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
        "resolutionNotes" TEXT,
        "startedAt" TIMESTAMP(3),
        "completedAt" TIMESTAMP(3),
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "WorkOrder_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "WorkOrder_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT "WorkOrder_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT "WorkOrder_reportedById_fkey" FOREIGN KEY ("reportedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
        CONSTRAINT "WorkOrder_assignedMechanicId_fkey" FOREIGN KEY ("assignedMechanicId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
      );
      CREATE UNIQUE INDEX IF NOT EXISTS "WorkOrder_tenantId_code_key" ON "WorkOrder"("tenantId", "code");
      CREATE INDEX IF NOT EXISTS "WorkOrder_tenantId_idx" ON "WorkOrder"("tenantId");
      CREATE INDEX IF NOT EXISTS "WorkOrder_tenantId_status_idx" ON "WorkOrder"("tenantId", "status");

      CREATE TABLE IF NOT EXISTS "SparePart" (
        "id" TEXT NOT NULL,
        "tenantId" TEXT NOT NULL,
        "workOrderId" TEXT NOT NULL,
        "sku" TEXT,
        "name" TEXT NOT NULL,
        "category" TEXT NOT NULL DEFAULT 'General',
        "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
        "unitCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "totalCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "supplier" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "SparePart_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "SparePart_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT "SparePart_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE
      );
      CREATE INDEX IF NOT EXISTS "SparePart_tenantId_idx" ON "SparePart"("tenantId");

      CREATE TABLE IF NOT EXISTS "MaintenanceRecord" (
        "id" TEXT NOT NULL,
        "tenantId" TEXT NOT NULL,
        "vehicleId" TEXT NOT NULL,
        "planId" TEXT,
        "workOrderId" TEXT,
        "maintenanceType" "MaintenanceType" NOT NULL,
        "title" TEXT NOT NULL,
        "description" TEXT,
        "performedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "odometerAtService" INTEGER NOT NULL,
        "laborCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "partsCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "totalCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
        "performedBy" TEXT NOT NULL,
        "receiptUrl" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "MaintenanceRecord_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "MaintenanceRecord_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT "MaintenanceRecord_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT "MaintenanceRecord_planId_fkey" FOREIGN KEY ("planId") REFERENCES "MaintenancePlan"("id") ON DELETE SET NULL ON UPDATE CASCADE,
        CONSTRAINT "MaintenanceRecord_workOrderId_fkey" FOREIGN KEY ("workOrderId") REFERENCES "WorkOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE
      );
      CREATE INDEX IF NOT EXISTS "MaintenanceRecord_tenantId_idx" ON "MaintenanceRecord"("tenantId");

      CREATE TABLE IF NOT EXISTS "FuelLog" (
        "id" TEXT NOT NULL,
        "tenantId" TEXT NOT NULL,
        "vehicleId" TEXT NOT NULL,
        "driverId" TEXT,
        "loggedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "odometerKm" INTEGER NOT NULL,
        "previousOdometerKm" INTEGER,
        "distanceKm" INTEGER NOT NULL DEFAULT 0,
        "volumeUnits" DOUBLE PRECISION NOT NULL,
        "unitPrice" DOUBLE PRECISION NOT NULL,
        "totalCost" DOUBLE PRECISION NOT NULL,
        "kmPerUnit" DOUBLE PRECISION,
        "isAnomalous" BOOLEAN NOT NULL DEFAULT false,
        "anomalyReason" TEXT,
        "stationName" TEXT,
        "receiptUrl" TEXT,
        "notes" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "FuelLog_pkey" PRIMARY KEY ("id"),
        CONSTRAINT "FuelLog_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT "FuelLog_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "Vehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE,
        CONSTRAINT "FuelLog_driverId_fkey" FOREIGN KEY ("driverId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
      );
      CREATE INDEX IF NOT EXISTS "FuelLog_tenantId_idx" ON "FuelLog"("tenantId");

      CREATE TABLE IF NOT EXISTS "RevokedRefreshToken" (
        "jti" TEXT NOT NULL,
        "revokedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "RevokedRefreshToken_pkey" PRIMARY KEY ("jti")
      );

      CREATE TABLE IF NOT EXISTS "AuditLog" (
        "id" TEXT NOT NULL,
        "tenantId" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        "userEmail" TEXT NOT NULL,
        "action" TEXT NOT NULL,
        "entity" TEXT NOT NULL,
        "entityId" TEXT NOT NULL,
        "metadata" JSONB,
        "ip" TEXT,
        "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
      );
      CREATE INDEX IF NOT EXISTS "AuditLog_tenantId_idx" ON "AuditLog"("tenantId");
    `,
  );
}

export async function syncSeedDatabaseToPostgres(): Promise<void> {
  const seed = buildSeedDatabase();
  const shouldSyncDemoCredentials =
    process.env.VITE_SHOW_DEMO_CREDENTIALS !== 'false' && process.env.SEED_SYNC_DEMO_CREDENTIALS !== 'false';

  const tenantIdMap = new Map<string, string>();
  for (const t of seed.tenants) {
    try {
      const existingBySlug = await prisma.tenant.findUnique({ where: { slug: t.slug } });
      if (existingBySlug) {
        tenantIdMap.set(t.id, existingBySlug.id);
        continue;
      }
      const existingById = await prisma.tenant.findUnique({ where: { id: t.id } });
      const targetId = existingById ? `${t.id}-${crypto.randomBytes(3).toString('hex')}` : t.id;
      const created = await prisma.tenant.create({
        data: {
          id: targetId,
          slug: t.slug,
          brandName: t.brandName,
          shortName: t.shortName,
          logoUrl: t.logoUrl ?? null,
          faviconUrl: t.faviconUrl ?? null,
          primaryColor: t.primaryColor,
          secondaryColor: t.secondaryColor,
          customDomain: t.customDomain ?? null,
          contactEmail: t.contactEmail,
          phone: t.phone || null,
          address: t.address || null,
          timezone: t.timezone,
          currency: t.currency,
          distanceUnit: t.distanceUnit,
          volumeUnit: t.volumeUnit,
          plan: t.plan,
          status: t.status,
          trialEndsAt: new Date(t.trialEndsAt),
          maxVehicles: t.maxVehicles,
          maxDrivers: t.maxDrivers,
        },
      });
      tenantIdMap.set(t.id, created.id);
    } catch (err) {
      console.error(
        `[PostgreSQL] Error sincronizando tenant (${t.slug}):`,
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  const userIdMap = new Map<string, string>();
  for (const u of seed.users) {
    const normalizedEmail = u.email.trim().toLowerCase();
    const targetTenantId = u.tenantId ? (tenantIdMap.get(u.tenantId) ?? u.tenantId) : null;
    try {
      const existing = await prisma.user.findFirst({
        where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
      });

      if (!existing) {
        const idConflict = await prisma.user.findUnique({ where: { id: u.id } });
        const targetId = idConflict ? `usr-${crypto.randomBytes(6).toString('hex')}` : u.id;
        const created = await prisma.user.create({
          data: {
            id: targetId,
            tenantId: targetTenantId,
            email: normalizedEmail,
            passwordHash: u.passwordHash,
            salt: u.salt,
            mustChangePassword: u.mustChangePassword,
            role: u.role,
            name: u.name,
            phone: u.phone || null,
            licenseNumber: u.licenseNumber || null,
            specialty: u.specialty || null,
            active: u.active,
          },
        });
        userIdMap.set(u.id, created.id);
        console.log(`[PostgreSQL] Usuario semilla creado: ${normalizedEmail} (${u.role})`);
        continue;
      }

      userIdMap.set(u.id, existing.id);
      const demoPassword = DEMO_ACCOUNT_CREDENTIALS[normalizedEmail];
      const hasValidCreds =
        Boolean(existing.salt && existing.passwordHash) &&
        (!demoPassword || verifyPassword(demoPassword, existing.salt, existing.passwordHash));

      const needsRepair =
        existing.email !== normalizedEmail ||
        existing.role !== u.role ||
        !existing.active ||
        (u.role === 'super_admin' && existing.tenantId !== null) ||
        !existing.salt ||
        !existing.passwordHash ||
        (shouldSyncDemoCredentials && Boolean(demoPassword) && !hasValidCreds);

      if (needsRepair) {
        await prisma.user.update({
          where: { id: existing.id },
          data: {
            email: normalizedEmail,
            role: u.role,
            tenantId: u.role === 'super_admin' ? null : (existing.tenantId ?? targetTenantId),
            active: true,
            mustChangePassword: false,
            ...((!existing.salt || !existing.passwordHash || (shouldSyncDemoCredentials && !hasValidCreds))
              ? { salt: u.salt, passwordHash: u.passwordHash }
              : {}),
          },
        });
        console.log(`[PostgreSQL] Credenciales/rol sincronizados para ${normalizedEmail} (${u.role}).`);
      }
    } catch (err) {
      console.error(
        `[PostgreSQL] Error sincronizando usuario (${normalizedEmail}):`,
        err instanceof Error ? err.message : String(err),
      );
    }
  }

  const andinaId = tenantIdMap.get('tenant-andina-01') ?? 'tenant-andina-01';
  const existingVehiclesCount = await prisma.vehicle.count({ where: { tenantId: andinaId } }).catch(() => 0);
  if (existingVehiclesCount > 0) {
    return;
  }

  const vehicleIdMap = new Map<string, string>();
  for (const v of seed.vehicles) {
    const resolvedTenantId = tenantIdMap.get(v.tenantId) ?? v.tenantId;
    const resolvedDriverId = v.assignedDriverId ? (userIdMap.get(v.assignedDriverId) ?? v.assignedDriverId) : null;
    await prisma.vehicle.upsert({
      where: { tenantId_plate: { tenantId: resolvedTenantId, plate: v.plate } },
      create: {
        id: v.id,
        tenantId: resolvedTenantId,
        plate: v.plate,
        brand: v.brand,
        model: v.model,
        year: v.year,
        vin: v.vin,
        fuelType: v.fuelType,
        currentOdometer: v.currentOdometer,
        baselineKmPerUnit: v.baselineKmPerUnit,
        status: v.status,
        assignedDriverId: resolvedDriverId,
        notes: v.notes || null,
      },
      update: {},
    });
    vehicleIdMap.set(v.id, v.id);
  }

  for (const p of seed.maintenancePlans) {
    await prisma.maintenancePlan.upsert({
      where: { id: p.id },
      create: {
        id: p.id,
        tenantId: tenantIdMap.get(p.tenantId) ?? p.tenantId,
        vehicleId: vehicleIdMap.get(p.vehicleId) ?? p.vehicleId,
        name: p.name,
        description: p.description,
        maintenanceType: p.maintenanceType,
        intervalKm: p.intervalKm,
        intervalDays: p.intervalDays,
        warningThresholdKm: p.warningThresholdKm,
        warningThresholdDays: p.warningThresholdDays,
        lastPerformedKm: p.lastPerformedKm,
        lastPerformedAt: new Date(p.lastPerformedAt),
        nextDueKm: p.nextDueKm,
        nextDueAt: p.nextDueAt ? new Date(p.nextDueAt) : null,
        notifyDriver: p.notifyDriver,
        notifyAdmin: p.notifyAdmin,
        active: p.active,
      },
      update: {},
    });
  }

  for (const wo of seed.workOrders) {
    await prisma.workOrder.upsert({
      where: { id: wo.id },
      create: {
        id: wo.id,
        tenantId: tenantIdMap.get(wo.tenantId) ?? wo.tenantId,
        code: wo.code,
        vehicleId: vehicleIdMap.get(wo.vehicleId) ?? wo.vehicleId,
        reportedById: wo.reportedById ? (userIdMap.get(wo.reportedById) ?? wo.reportedById) : null,
        assignedMechanicId: wo.assignedMechanicId
          ? (userIdMap.get(wo.assignedMechanicId) ?? wo.assignedMechanicId)
          : null,
        externalWorkshop: wo.externalWorkshop || null,
        title: wo.title,
        failureDescription: wo.failureDescription,
        maintenanceType: wo.maintenanceType,
        priority: wo.priority,
        status: wo.status,
        odometerAtReport: wo.odometerAtReport,
        laborCost: wo.laborCost,
        partsCost: wo.partsCost,
        totalCost: wo.totalCost,
        evidenceUrls: wo.evidenceUrls,
        resolutionNotes: wo.resolutionNotes || null,
        startedAt: wo.startedAt ? new Date(wo.startedAt) : null,
        completedAt: wo.completedAt ? new Date(wo.completedAt) : null,
      },
      update: {},
    });
  }

  for (const sp of seed.spareParts) {
    await prisma.sparePart.upsert({
      where: { id: sp.id },
      create: {
        id: sp.id,
        tenantId: tenantIdMap.get(sp.tenantId) ?? sp.tenantId,
        workOrderId: sp.workOrderId,
        sku: sp.sku || null,
        name: sp.name,
        category: sp.category,
        quantity: sp.quantity,
        unitCost: sp.unitCost,
        totalCost: sp.totalCost,
        supplier: sp.supplier || null,
      },
      update: {},
    });
  }

  for (const rec of seed.maintenanceRecords) {
    await prisma.maintenanceRecord.upsert({
      where: { id: rec.id },
      create: {
        id: rec.id,
        tenantId: tenantIdMap.get(rec.tenantId) ?? rec.tenantId,
        vehicleId: vehicleIdMap.get(rec.vehicleId) ?? rec.vehicleId,
        planId: rec.planId || null,
        workOrderId: rec.workOrderId || null,
        maintenanceType: rec.maintenanceType,
        title: rec.title,
        description: rec.description || null,
        performedAt: new Date(rec.performedAt),
        odometerAtService: rec.odometerAtService,
        laborCost: rec.laborCost,
        partsCost: rec.partsCost,
        totalCost: rec.totalCost,
        performedBy: rec.performedBy,
        receiptUrl: rec.receiptUrl || null,
      },
      update: {},
    });
  }

  for (const fl of seed.fuelLogs) {
    await prisma.fuelLog.upsert({
      where: { id: fl.id },
      create: {
        id: fl.id,
        tenantId: tenantIdMap.get(fl.tenantId) ?? fl.tenantId,
        vehicleId: vehicleIdMap.get(fl.vehicleId) ?? fl.vehicleId,
        driverId: fl.driverId ? (userIdMap.get(fl.driverId) ?? fl.driverId) : null,
        loggedAt: new Date(fl.loggedAt),
        odometerKm: fl.odometerKm,
        previousOdometerKm: fl.previousOdometerKm ?? null,
        distanceKm: fl.distanceKm,
        volumeUnits: fl.volumeUnits,
        unitPrice: fl.unitPrice,
        totalCost: fl.totalCost,
        kmPerUnit: fl.kmPerUnit ?? null,
        isAnomalous: fl.isAnomalous,
        anomalyReason: fl.anomalyReason || null,
        stationName: fl.stationName || null,
        receiptUrl: fl.receiptUrl || null,
        notes: fl.notes || null,
      },
      update: {},
    });
  }

  console.log('[PostgreSQL] Datos semilla de FleetCore OS inicializados.');
}

async function seedFleetDataIfMissing(): Promise<void> {
  try {
    await syncSeedDatabaseToPostgres();
  } catch (err) {
    console.warn(
      '[PostgreSQL] Error ejecutando seed automático:',
      err instanceof Error ? err.message : String(err),
    );
  }
}

/**
 * Middleware / Probe de conexión resiliente para Supabase PostgreSQL.
 */
export async function ensureDatabaseConnection(): Promise<'primary' | 'direct_fallback' | 'unconfigured' | 'error'> {
  const primaryUrl = process.env.DATABASE_URL?.trim();
  const directUrl = process.env.DIRECT_URL?.trim();

  if (!primaryUrl && !directUrl) {
    dbConnected = false;
    globalThis.__fleetDbConnected = false;
    console.warn('[PostgreSQL] DATABASE_URL y DIRECT_URL no configuradas; operando en modo preview en memoria.');
    return 'unconfigured';
  }

  if (primaryUrl) {
    try {
      await pgPool.query('SELECT 1');
      await ensureSchemaReady(pgPool);
      await seedFleetDataIfMissing();
      dbConnected = true;
      globalThis.__fleetDbConnected = true;
      return 'primary';
    } catch (primaryErr) {
      const code =
        primaryErr && typeof primaryErr === 'object' && 'code' in primaryErr
          ? String((primaryErr as { code?: unknown }).code)
          : '';

      if (directUrl) {
        const syncedPoolerUrl = buildSyncedPoolerUrl(primaryUrl, directUrl);
        if (syncedPoolerUrl && syncedPoolerUrl !== primaryUrl) {
          const syncedPool = createPgPool(syncedPoolerUrl);
          try {
            await syncedPool.query('SELECT 1');
            await activatePool(syncedPool);
            await ensureSchemaReady(syncedPool);
            await seedFleetDataIfMissing();
            dbConnected = true;
            globalThis.__fleetDbConnected = true;
            console.log('[PostgreSQL] Conectado vía Pooler con credenciales sincronizadas de DIRECT_URL.');
            return 'primary';
          } catch {
            void syncedPool.end().catch(() => {});
          }
        }
      }

      console.warn(
        `[PostgreSQL] Falló probe primario (${code || 'unknown'}): ${primaryErr instanceof Error ? primaryErr.message : String(primaryErr)}`,
      );
    }
  }

  if (directUrl && directUrl !== primaryUrl) {
    const candidatePool = createPgPool(directUrl);
    try {
      await candidatePool.query('SELECT 1');
      await activatePool(candidatePool);
      await ensureSchemaReady(candidatePool);
      await seedFleetDataIfMissing();
      dbConnected = true;
      globalThis.__fleetDbConnected = true;
      console.log('[PostgreSQL] Conectado vía fallback resiliente DIRECT_URL (puerto 5432).');
      return 'direct_fallback';
    } catch (directErr) {
      void candidatePool.end().catch(() => {});
      console.error(
        '[PostgreSQL] Falló fallback DIRECT_URL:',
        directErr instanceof Error ? directErr.message : String(directErr),
      );
    }
  }

  dbConnected = false;
  globalThis.__fleetDbConnected = false;
  return 'error';
}

export async function withTenantRlsContext<T>(
  tenantId: string,
  role: Role,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenantId}, true)`;
    await tx.$executeRaw`SELECT set_config('app.current_role', ${role}, true)`;
    return fn(tx);
  });
}

export async function appendAuditLog(params: {
  tenantId?: string | null;
  userId?: string;
  userEmail?: string;
  action: string;
  entity: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
  ip?: string;
}): Promise<void> {
  if (!dbConnected) return;
  try {
    await prisma.auditLog.create({
      data: {
        id: `aud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        tenantId: params.tenantId || 'platform',
        userId: params.userId || 'anonymous',
        userEmail: params.userEmail || 'unknown',
        action: params.action,
        entity: params.entity,
        entityId: params.entityId || 'n/a',
        metadata: (params.metadata ?? {}) as Prisma.InputJsonValue,
        ip: params.ip || '127.0.0.1',
      },
    });
  } catch (err) {
    console.error('[AuditLog] No se pudo persistir evento:', err instanceof Error ? err.message : err);
  }
}
