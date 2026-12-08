import crypto from 'crypto';
import { isDatabaseConnected, prisma } from '../config/prisma.ts';
import { buildSeedDatabase, type SeedDatabase, type SeedMaintenancePlan } from '../seedData.ts';
import {
  generatePasswordSalt,
  generateSalt,
  hashPassword,
  sanitizeUser,
  type StoredUserRecord,
} from '../services/auth.service.ts';
import type {
  BackupAuditEntry,
  BackupExportPayload,
  BackupMaintenancePlanRecord,
  BackupScope,
  BackupWorkOrderRecord,
  DashboardKPIs,
  FuelLog,
  FuelType,
  MaintenancePlanWithStatus,
  MaintenanceRecord,
  MaintenanceType,
  PublicTenantBranding,
  RestoreBackupStats,
  Role,
  SafeUser,
  SparePart,
  Tenant,
  TenantStatus,
  TrafficLightState,
  Vehicle,
  VehicleStatus,
  WorkOrder,
  WorkOrderPriority,
  WorkOrderStatus,
} from '../../types/fleet.ts';
import type { CreateVehicleDTO, UpdateOdometerDTO, UpdateVehicleDTO } from '../schemas/vehicle.schema.ts';
import type { CompleteMaintenancePlanDTO, CreateMaintenancePlanDTO } from '../schemas/maintenance.schema.ts';
import type {
  AddSparePartDTO,
  CreateWorkOrderDTO,
  UpdateSparePartDTO,
  UpdateWorkOrderDTO,
} from '../schemas/workOrder.schema.ts';
import type { CreateFuelLogDTO } from '../schemas/fuel.schema.ts';
import type { BackupDocumentDTO } from '../schemas/backup.schema.ts';

let memoryDb: SeedDatabase | null = null;
function getMemoryDb(): SeedDatabase {
  if (!memoryDb) {
    memoryDb = buildSeedDatabase();
  }
  return memoryDb;
}

export function computeTrafficLight(
  plan: {
    intervalKm?: number | null;
    intervalDays?: number | null;
    warningThresholdKm: number;
    warningThresholdDays: number;
    nextDueKm?: number | null;
    nextDueAt?: Date | string | null;
  },
  currentOdometer: number,
): { trafficLight: TrafficLightState; remainingKm: number | null; remainingDays: number | null; statusReason: string } {
  const remainingKm = typeof plan.nextDueKm === 'number' ? plan.nextDueKm - currentOdometer : null;
  const remainingDays = plan.nextDueAt
    ? Math.ceil((new Date(plan.nextDueAt).getTime() - Date.now()) / 86_400_000)
    : null;

  const isKmRed = remainingKm !== null && remainingKm <= 0;
  const isDaysRed = remainingDays !== null && remainingDays <= 0;
  if (isKmRed || isDaysRed) {
    const reasons: string[] = [];
    if (isKmRed && remainingKm !== null) reasons.push(`Excedido por ${Math.abs(remainingKm).toLocaleString('es-ES')} km`);
    if (isDaysRed && remainingDays !== null) reasons.push(`Vencido hace ${Math.abs(remainingDays)} días`);
    return {
      trafficLight: 'RED',
      remainingKm,
      remainingDays,
      statusReason: reasons.join(' · '),
    };
  }

  const isKmYellow = remainingKm !== null && remainingKm <= plan.warningThresholdKm;
  const isDaysYellow = remainingDays !== null && remainingDays <= plan.warningThresholdDays;
  if (isKmYellow || isDaysYellow) {
    const reasons: string[] = [];
    if (isKmYellow && remainingKm !== null) reasons.push(`Faltan ${remainingKm.toLocaleString('es-ES')} km`);
    if (isDaysYellow && remainingDays !== null) reasons.push(`Faltan ${remainingDays} días`);
    return {
      trafficLight: 'YELLOW',
      remainingKm,
      remainingDays,
      statusReason: reasons.join(' · '),
    };
  }

  const okParts: string[] = [];
  if (remainingKm !== null) okParts.push(`${remainingKm.toLocaleString('es-ES')} km restantes`);
  if (remainingDays !== null) okParts.push(`${remainingDays} días restantes`);
  return {
    trafficLight: 'GREEN',
    remainingKm,
    remainingDays,
    statusReason: okParts.join(' · ') || 'Al día',
  };
}

export class FleetRepository {
  // ---------------- AUTH & USERS ----------------
  async findUserByEmail(email: string): Promise<StoredUserRecord | null> {
    const normalized = email.trim().toLowerCase();
    if (!isDatabaseConnected()) {
      return getMemoryDb().users.find((u) => u.email.toLowerCase() === normalized) || null;
    }
    const row =
      (await prisma.user.findUnique({ where: { email: normalized } })) ??
      (await prisma.user.findFirst({ where: { email: { equals: normalized, mode: 'insensitive' } } }));
    if (!row) return null;
    return {
      id: row.id,
      tenantId: row.tenantId,
      email: row.email,
      role: row.role as Role,
      name: row.name,
      phone: row.phone || undefined,
      licenseNumber: row.licenseNumber || undefined,
      specialty: row.specialty || undefined,
      active: row.active,
      mustChangePassword: row.mustChangePassword,
      salt: row.salt,
      passwordHash: row.passwordHash,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async findUserById(id: string): Promise<StoredUserRecord | null> {
    if (!isDatabaseConnected()) {
      return getMemoryDb().users.find((u) => u.id === id) || null;
    }
    const row = await prisma.user.findUnique({ where: { id } });
    if (!row) return null;
    return {
      id: row.id,
      tenantId: row.tenantId,
      email: row.email,
      role: row.role as Role,
      name: row.name,
      phone: row.phone || undefined,
      licenseNumber: row.licenseNumber || undefined,
      specialty: row.specialty || undefined,
      active: row.active,
      mustChangePassword: row.mustChangePassword,
      salt: row.salt,
      passwordHash: row.passwordHash,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async listUsersByTenant(tenantId: string): Promise<StoredUserRecord[]> {
    if (!isDatabaseConnected()) {
      return getMemoryDb().users.filter((u) => u.tenantId === tenantId);
    }
    const rows = await prisma.user.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((row) => ({
      id: row.id,
      tenantId: row.tenantId,
      email: row.email,
      role: row.role as Role,
      name: row.name,
      phone: row.phone || undefined,
      licenseNumber: row.licenseNumber || undefined,
      specialty: row.specialty || undefined,
      active: row.active,
      mustChangePassword: row.mustChangePassword,
      salt: row.salt,
      passwordHash: row.passwordHash,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async createUser(params: {
    tenantId: string;
    email: string;
    password: string;
    name: string;
    role: Exclude<Role, 'super_admin'>;
    phone?: string;
    licenseNumber?: string;
    specialty?: string;
  }): Promise<StoredUserRecord> {
    const email = params.email.trim().toLowerCase();
    const salt = generatePasswordSalt();
    const passwordHash = hashPassword(params.password, salt);

    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      if (db.users.some((u) => u.email.toLowerCase() === email)) {
        throw new Error('EMAIL_EXISTS');
      }
      const created: StoredUserRecord = {
        id: `usr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        tenantId: params.tenantId,
        email,
        role: params.role,
        name: params.name.trim(),
        phone: params.phone,
        licenseNumber: params.licenseNumber,
        specialty: params.specialty,
        active: true,
        mustChangePassword: false,
        salt,
        passwordHash,
        createdAt: new Date().toISOString(),
      };
      db.users.push(created);
      return created;
    }

    const row = await prisma.user.create({
      data: {
        tenantId: params.tenantId,
        email,
        passwordHash,
        salt,
        role: params.role,
        name: params.name.trim(),
        phone: params.phone || null,
        licenseNumber: params.licenseNumber || null,
        specialty: params.specialty || null,
        active: true,
      },
    });
    return {
      id: row.id,
      tenantId: row.tenantId,
      email: row.email,
      role: row.role as Role,
      name: row.name,
      phone: row.phone || undefined,
      licenseNumber: row.licenseNumber || undefined,
      specialty: row.specialty || undefined,
      active: row.active,
      mustChangePassword: row.mustChangePassword,
      salt: row.salt,
      passwordHash: row.passwordHash,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async resetUserPassword(userId: string, temporaryPassword: string): Promise<StoredUserRecord | null> {
    const salt = generatePasswordSalt();
    const passwordHash = hashPassword(temporaryPassword, salt);

    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const idx = db.users.findIndex((u) => u.id === userId);
      if (idx === -1) return null;
      db.users[idx] = {
        ...db.users[idx],
        salt,
        passwordHash,
        mustChangePassword: true,
      };
      return db.users[idx];
    }

    const existing = await prisma.user.findUnique({ where: { id: userId } });
    if (!existing) return null;

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        salt,
        passwordHash,
        mustChangePassword: true,
      },
    });

    return {
      id: updated.id,
      tenantId: updated.tenantId,
      email: updated.email,
      role: updated.role as Role,
      name: updated.name,
      phone: updated.phone || undefined,
      licenseNumber: updated.licenseNumber || undefined,
      specialty: updated.specialty || undefined,
      active: updated.active,
      mustChangePassword: updated.mustChangePassword,
      salt: updated.salt,
      passwordHash: updated.passwordHash,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  async changeUserPassword(userId: string, newPassword: string): Promise<StoredUserRecord | null> {
    const salt = generatePasswordSalt();
    const passwordHash = hashPassword(newPassword, salt);

    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const idx = db.users.findIndex((u) => u.id === userId);
      if (idx === -1) return null;
      db.users[idx] = {
        ...db.users[idx],
        salt,
        passwordHash,
        mustChangePassword: false,
      };
      return db.users[idx];
    }

    const existing = await prisma.user.findUnique({ where: { id: userId } });
    if (!existing) return null;

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        salt,
        passwordHash,
        mustChangePassword: false,
      },
    });

    return {
      id: updated.id,
      tenantId: updated.tenantId,
      email: updated.email,
      role: updated.role as Role,
      name: updated.name,
      phone: updated.phone || undefined,
      licenseNumber: updated.licenseNumber || undefined,
      specialty: updated.specialty || undefined,
      active: updated.active,
      mustChangePassword: updated.mustChangePassword,
      salt: updated.salt,
      passwordHash: updated.passwordHash,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  async updateUser(
    userId: string,
    patch: {
      name?: string;
      email?: string;
      role?: Exclude<Role, 'super_admin'>;
      phone?: string | null;
      licenseNumber?: string | null;
      specialty?: string | null;
      active?: boolean;
    },
  ): Promise<StoredUserRecord | null> {
    const normalizedEmail = patch.email !== undefined ? patch.email.trim().toLowerCase() : undefined;

    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const idx = db.users.findIndex((u) => u.id === userId);
      if (idx === -1) return null;
      const cur = db.users[idx];

      if (normalizedEmail && normalizedEmail !== cur.email.toLowerCase()) {
        if (db.users.some((u) => u.id !== userId && u.email.toLowerCase() === normalizedEmail)) {
          throw new Error('EMAIL_EXISTS');
        }
      }

      db.users[idx] = {
        ...cur,
        ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        ...(normalizedEmail !== undefined ? { email: normalizedEmail } : {}),
        ...(patch.role !== undefined && cur.role !== 'super_admin' ? { role: patch.role } : {}),
        ...(patch.phone !== undefined ? { phone: patch.phone?.trim() || undefined } : {}),
        ...(patch.licenseNumber !== undefined ? { licenseNumber: patch.licenseNumber?.trim() || undefined } : {}),
        ...(patch.specialty !== undefined ? { specialty: patch.specialty?.trim() || undefined } : {}),
        ...(patch.active !== undefined ? { active: patch.active } : {}),
      };
      return db.users[idx];
    }

    const existing = await prisma.user.findUnique({ where: { id: userId } });
    if (!existing) return null;

    if (normalizedEmail && normalizedEmail !== existing.email.toLowerCase()) {
      const collision = await prisma.user.findFirst({
        where: {
          id: { not: userId },
          email: { equals: normalizedEmail, mode: 'insensitive' },
        },
        select: { id: true },
      });
      if (collision) {
        throw new Error('EMAIL_EXISTS');
      }
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        ...(normalizedEmail !== undefined ? { email: normalizedEmail } : {}),
        ...(patch.role !== undefined && existing.role !== 'super_admin' ? { role: patch.role } : {}),
        ...(patch.phone !== undefined ? { phone: patch.phone?.trim() || null } : {}),
        ...(patch.licenseNumber !== undefined ? { licenseNumber: patch.licenseNumber?.trim() || null } : {}),
        ...(patch.specialty !== undefined ? { specialty: patch.specialty?.trim() || null } : {}),
        ...(patch.active !== undefined ? { active: patch.active } : {}),
      },
    });

    return {
      id: updated.id,
      tenantId: updated.tenantId,
      email: updated.email,
      role: updated.role as Role,
      name: updated.name,
      phone: updated.phone || undefined,
      licenseNumber: updated.licenseNumber || undefined,
      specialty: updated.specialty || undefined,
      active: updated.active,
      mustChangePassword: updated.mustChangePassword,
      salt: updated.salt,
      passwordHash: updated.passwordHash,
      createdAt: updated.createdAt.toISOString(),
    };
  }

  async deleteUser(userId: string): Promise<boolean> {
    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const idx = db.users.findIndex((u) => u.id === userId);
      if (idx === -1) return false;
      db.users.splice(idx, 1);
      db.vehicles = db.vehicles.map((v) =>
        v.assignedDriverId === userId ? { ...v, assignedDriverId: null, assignedDriverName: null } : v,
      );
      db.workOrders = db.workOrders.map((wo) => ({
        ...wo,
        reportedById: wo.reportedById === userId ? null : wo.reportedById,
        assignedMechanicId: wo.assignedMechanicId === userId ? null : wo.assignedMechanicId,
      }));
      db.fuelLogs = db.fuelLogs.map((fl) => (fl.driverId === userId ? { ...fl, driverId: null } : fl));
      return true;
    }

    const existing = await prisma.user.findUnique({ where: { id: userId }, select: { id: true } });
    if (!existing) return false;
    await prisma.user.delete({ where: { id: userId } });
    return true;
  }

  // ---------------- TENANTS & 14-DAY TRIAL ----------------
  private mapTenantRow(row: {
    id: string;
    slug: string;
    brandName: string | null;
    shortName: string;
    logoUrl: string | null;
    faviconUrl: string | null;
    primaryColor: string;
    secondaryColor: string;
    customDomain: string | null;
    contactEmail: string;
    phone: string | null;
    address: string | null;
    timezone: string;
    currency: string;
    distanceUnit: string;
    volumeUnit: string;
    plan: string;
    status: string;
    trialEndsAt: Date;
    maxVehicles: number;
    maxDrivers: number;
    createdAt: Date;
    updatedAt: Date;
  }): Tenant {
    return {
      id: row.id,
      slug: row.slug,
      brandName: row.brandName || row.shortName || 'FleetCore OS',
      shortName: row.shortName,
      logoUrl: row.logoUrl ?? null,
      faviconUrl: row.faviconUrl ?? null,
      primaryColor: row.primaryColor || '#0f172a',
      secondaryColor: row.secondaryColor || '#2563eb',
      customDomain: row.customDomain ?? null,
      contactEmail: row.contactEmail,
      phone: row.phone || undefined,
      address: row.address || undefined,
      timezone: row.timezone,
      currency: row.currency,
      distanceUnit: row.distanceUnit,
      volumeUnit: row.volumeUnit,
      plan: row.plan,
      status: row.status as TenantStatus,
      trialEndsAt: row.trialEndsAt.toISOString(),
      maxVehicles: row.maxVehicles ?? 100,
      maxDrivers: row.maxDrivers ?? 50,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async findTenantById(id: string): Promise<Tenant | null> {
    if (!isDatabaseConnected()) {
      return getMemoryDb().tenants.find((t) => t.id === id) || null;
    }
    const row = await prisma.tenant.findUnique({ where: { id } });
    return row ? this.mapTenantRow(row) : null;
  }

  async listPublicTenantBrandings(): Promise<PublicTenantBranding[]> {
    if (!isDatabaseConnected()) {
      return getMemoryDb()
        .tenants.filter((t) => t.status !== 'SUSPENDED')
        .map((t) => ({
          id: t.id,
          slug: t.slug,
          shortName: t.shortName,
          brandName: t.brandName,
          logoUrl: t.logoUrl ?? null,
          faviconUrl: t.faviconUrl ?? null,
          primaryColor: t.primaryColor,
          secondaryColor: t.secondaryColor,
          customDomain: t.customDomain ?? null,
        }));
    }
    const rows = await prisma.tenant.findMany({
      where: { status: { not: 'SUSPENDED' } },
      select: {
        id: true,
        slug: true,
        shortName: true,
        brandName: true,
        logoUrl: true,
        faviconUrl: true,
        primaryColor: true,
        secondaryColor: true,
        customDomain: true,
      },
      orderBy: { createdAt: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      slug: r.slug,
      shortName: r.shortName,
      brandName: r.brandName || r.shortName || 'FleetCore OS',
      logoUrl: r.logoUrl ?? null,
      faviconUrl: r.faviconUrl ?? null,
      primaryColor: r.primaryColor || '#0f172a',
      secondaryColor: r.secondaryColor || '#2563eb',
      customDomain: r.customDomain ?? null,
    }));
  }

  async updateTenantBranding(
    id: string,
    patch: {
      brandName?: string;
      logoUrl?: string | null;
      faviconUrl?: string | null;
      primaryColor?: string;
      secondaryColor?: string;
      customDomain?: string | null;
    },
  ): Promise<Tenant | null> {
    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const idx = db.tenants.findIndex((t) => t.id === id);
      if (idx === -1) return null;
      const cur = db.tenants[idx];
      const nextBrand = patch.brandName?.trim() || cur.brandName;
      db.tenants[idx] = {
        ...cur,
        brandName: nextBrand,
        shortName: patch.brandName ? nextBrand.slice(0, 10).toUpperCase() : cur.shortName,
        ...(patch.logoUrl !== undefined ? { logoUrl: patch.logoUrl } : {}),
        ...(patch.faviconUrl !== undefined ? { faviconUrl: patch.faviconUrl } : {}),
        ...(patch.primaryColor ? { primaryColor: patch.primaryColor } : {}),
        ...(patch.secondaryColor ? { secondaryColor: patch.secondaryColor } : {}),
        ...(patch.customDomain !== undefined ? { customDomain: patch.customDomain } : {}),
        updatedAt: new Date().toISOString(),
      };
      return db.tenants[idx];
    }

    const existing = await prisma.tenant.findUnique({ where: { id } });
    if (!existing) return null;
    const row = await prisma.tenant.update({
      where: { id },
      data: {
        ...(patch.brandName !== undefined ? { brandName: patch.brandName.trim() } : {}),
        ...(patch.logoUrl !== undefined ? { logoUrl: patch.logoUrl } : {}),
        ...(patch.faviconUrl !== undefined ? { faviconUrl: patch.faviconUrl } : {}),
        ...(patch.primaryColor !== undefined ? { primaryColor: patch.primaryColor } : {}),
        ...(patch.secondaryColor !== undefined ? { secondaryColor: patch.secondaryColor } : {}),
        ...(patch.customDomain !== undefined ? { customDomain: patch.customDomain } : {}),
      },
    });
    return this.mapTenantRow(row);
  }

  async listTenants(): Promise<
    Array<
      Tenant & {
        vehiclesCount: number;
        driversCount: number;
        usersCount: number;
        primaryAdmin: { id: string; name: string; email: string; phone?: string } | null;
      }
    >
  > {
    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      return db.tenants.map((t) => {
        const tenantUsers = db.users.filter((u) => u.tenantId === t.id);
        const admin = tenantUsers.find((u) => u.role === 'tenant_admin' && u.active) || null;
        return {
          ...t,
          vehiclesCount: db.vehicles.filter((v) => v.tenantId === t.id).length,
          driversCount: tenantUsers.filter((u) => u.role === 'driver').length,
          usersCount: tenantUsers.length,
          primaryAdmin: admin
            ? { id: admin.id, name: admin.name, email: admin.email, phone: admin.phone }
            : null,
        };
      });
    }
    const rows = await prisma.tenant.findMany({
      include: {
        _count: { select: { vehicles: true, users: true } },
        users: {
          where: { active: true },
          select: { id: true, name: true, email: true, phone: true, role: true },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => {
      const admin = r.users.find((u) => u.role === 'tenant_admin') || null;
      return {
        ...this.mapTenantRow(r),
        vehiclesCount: r._count.vehicles,
        driversCount: r.users.filter((u) => u.role === 'driver').length,
        usersCount: r._count.users,
        primaryAdmin: admin
          ? { id: admin.id, name: admin.name, email: admin.email, phone: admin.phone || undefined }
          : null,
      };
    });
  }

  async createTrialTenant(params: {
    brandName: string;
    slug: string;
    contactEmail: string;
    adminName: string;
    adminPassword: string;
    plan?: string;
  }): Promise<{ tenant: Tenant; admin: StoredUserRecord }> {
    const trialEndsAt = new Date(Date.now() + 14 * 86_400_000);
    const shortName = params.brandName.trim().slice(0, 10).toUpperCase();
    const salt = generatePasswordSalt();
    const passwordHash = hashPassword(params.adminPassword, salt);
    const email = params.contactEmail.trim().toLowerCase();
    const slug = params.slug.trim().toLowerCase();

    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      if (db.tenants.some((t) => t.slug === slug)) throw new Error('SLUG_EXISTS');
      if (db.users.some((u) => u.email === email)) throw new Error('EMAIL_EXISTS');
      const nowIso = new Date().toISOString();
      const tenant: Tenant = {
        id: `tenant-${slug}-${crypto.randomBytes(2).toString('hex')}`,
        slug,
        brandName: params.brandName.trim(),
        shortName,
        logoUrl: null,
        faviconUrl: null,
        primaryColor: '#0f172a',
        secondaryColor: '#2563eb',
        customDomain: null,
        contactEmail: email,
        timezone: 'America/Bogota',
        currency: 'USD',
        distanceUnit: 'km',
        volumeUnit: 'L',
        plan: params.plan || 'pro',
        status: 'TRIAL',
        trialEndsAt: trialEndsAt.toISOString(),
        maxVehicles: 100,
        maxDrivers: 50,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const admin: StoredUserRecord = {
        id: `usr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        tenantId: tenant.id,
        email,
        role: 'tenant_admin',
        name: params.adminName.trim(),
        active: true,
        mustChangePassword: false,
        salt,
        passwordHash,
        createdAt: nowIso,
      };
      db.tenants.push(tenant);
      db.users.push(admin);
      return { tenant, admin };
    }

    const res = await prisma.$transaction(async (tx) => {
      const tenantRow = await tx.tenant.create({
        data: {
          slug,
          brandName: params.brandName.trim(),
          shortName,
          primaryColor: '#0f172a',
          secondaryColor: '#2563eb',
          contactEmail: email,
          plan: params.plan || 'pro',
          status: 'TRIAL',
          trialEndsAt,
          maxVehicles: 100,
          maxDrivers: 50,
        },
      });
      const adminRow = await tx.user.create({
        data: {
          tenantId: tenantRow.id,
          email,
          passwordHash,
          salt,
          role: 'tenant_admin',
          name: params.adminName.trim(),
          active: true,
        },
      });
      return { tenantRow, adminRow };
    });

    return {
      tenant: this.mapTenantRow(res.tenantRow),
      admin: {
        id: res.adminRow.id,
        tenantId: res.adminRow.tenantId,
        email: res.adminRow.email,
        role: res.adminRow.role as Role,
        name: res.adminRow.name,
        active: res.adminRow.active,
        mustChangePassword: res.adminRow.mustChangePassword,
        salt: res.adminRow.salt,
        passwordHash: res.adminRow.passwordHash,
        createdAt: res.adminRow.createdAt.toISOString(),
      },
    };
  }

  async createTenantBySuperAdmin(params: {
    name: string;
    slug: string;
    plan: 'STARTER' | 'BASIC' | 'PRO' | 'ENTERPRISE';
    status: 'TRIAL' | 'ACTIVE' | 'SUSPENDED' | 'EXPIRED';
    maxVehicles?: number;
    maxDrivers?: number;
    primaryColor?: string;
    secondaryColor?: string;
    adminName: string;
    adminEmail: string;
    adminPassword: string;
    phone?: string;
    trialDays?: number;
  }): Promise<{ tenant: Tenant; admin: StoredUserRecord }> {
    const slug = params.slug.trim().toLowerCase();
    const email = params.adminEmail.trim().toLowerCase();
    const cleanName = params.name.trim();
    const shortName = cleanName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 10).toUpperCase() || 'FLEET';
    const trialDays = params.trialDays ?? 14;
    const trialEndsAt = new Date(Date.now() + trialDays * 86_400_000);
    const maxVehicles = params.maxVehicles ?? 50;
    const maxDrivers = params.maxDrivers ?? 50;
    const primaryColor = params.primaryColor || '#0f172a';
    const secondaryColor = params.secondaryColor || '#2563eb';
    const salt = generateSalt();
    const passwordHash = hashPassword(params.adminPassword, salt);

    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      if (db.tenants.some((t) => t.slug === slug)) throw new Error('SLUG_EXISTS');
      if (db.users.some((u) => u.email.toLowerCase() === email)) throw new Error('EMAIL_EXISTS');
      const nowIso = new Date().toISOString();
      const tenant: Tenant = {
        id: `tenant-${slug}-${crypto.randomBytes(2).toString('hex')}`,
        slug,
        brandName: cleanName,
        shortName,
        logoUrl: null,
        faviconUrl: null,
        primaryColor,
        secondaryColor,
        customDomain: null,
        contactEmail: email,
        phone: params.phone?.trim() || undefined,
        timezone: 'America/Bogota',
        currency: 'USD',
        distanceUnit: 'km',
        volumeUnit: 'L',
        plan: params.plan,
        status: params.status,
        trialEndsAt: trialEndsAt.toISOString(),
        maxVehicles,
        maxDrivers,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const admin: StoredUserRecord = {
        id: `usr-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        tenantId: tenant.id,
        email,
        role: 'tenant_admin',
        name: params.adminName.trim(),
        phone: params.phone?.trim() || undefined,
        active: true,
        mustChangePassword: false,
        salt,
        passwordHash,
        createdAt: nowIso,
      };
      db.tenants.unshift(tenant);
      db.users.push(admin);
      return { tenant, admin };
    }

    const existingSlug = await prisma.tenant.findUnique({ where: { slug }, select: { id: true } });
    if (existingSlug) throw new Error('SLUG_EXISTS');
    const existingEmail = await prisma.user.findUnique({ where: { email }, select: { id: true } });
    if (existingEmail) throw new Error('EMAIL_EXISTS');

    const res = await prisma.$transaction(async (tx) => {
      const tenantRow = await tx.tenant.create({
        data: {
          slug,
          brandName: cleanName,
          shortName,
          primaryColor,
          secondaryColor,
          contactEmail: email,
          phone: params.phone?.trim() || null,
          plan: params.plan,
          status: params.status,
          trialEndsAt,
          maxVehicles,
          maxDrivers,
        },
      });
      const adminRow = await tx.user.create({
        data: {
          tenantId: tenantRow.id,
          email,
          passwordHash,
          salt,
          role: 'tenant_admin',
          name: params.adminName.trim(),
          phone: params.phone?.trim() || null,
          active: true,
          mustChangePassword: false,
        },
      });
      return { tenantRow, adminRow };
    });

    return {
      tenant: this.mapTenantRow(res.tenantRow),
      admin: {
        id: res.adminRow.id,
        tenantId: res.adminRow.tenantId,
        email: res.adminRow.email,
        role: res.adminRow.role as Role,
        name: res.adminRow.name,
        phone: res.adminRow.phone || undefined,
        active: res.adminRow.active,
        mustChangePassword: res.adminRow.mustChangePassword,
        salt: res.adminRow.salt,
        passwordHash: res.adminRow.passwordHash,
        createdAt: res.adminRow.createdAt.toISOString(),
      },
    };
  }

  async findPrimaryTenantAdmin(tenantId: string): Promise<StoredUserRecord | null> {
    if (!isDatabaseConnected()) {
      return (
        getMemoryDb().users.find((u) => u.tenantId === tenantId && u.role === 'tenant_admin' && u.active) ||
        getMemoryDb().users.find((u) => u.tenantId === tenantId && u.active) ||
        null
      );
    }
    const row =
      (await prisma.user.findFirst({
        where: { tenantId, role: 'tenant_admin', active: true },
        orderBy: { createdAt: 'asc' },
      })) ??
      (await prisma.user.findFirst({
        where: { tenantId, active: true },
        orderBy: { createdAt: 'asc' },
      }));
    if (!row) return null;
    return {
      id: row.id,
      tenantId: row.tenantId,
      email: row.email,
      role: row.role as Role,
      name: row.name,
      phone: row.phone || undefined,
      licenseNumber: row.licenseNumber || undefined,
      specialty: row.specialty || undefined,
      active: row.active,
      mustChangePassword: row.mustChangePassword,
      salt: row.salt,
      passwordHash: row.passwordHash,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async updateTenantStatus(
    id: string,
    patch: {
      status?: TenantStatus;
      extendTrialDays?: number;
      plan?: string;
      maxVehicles?: number;
      maxDrivers?: number;
      brandName?: string;
    },
  ): Promise<Tenant | null> {
    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const idx = db.tenants.findIndex((t) => t.id === id);
      if (idx === -1) return null;
      const current = db.tenants[idx];
      const nextTrial = patch.extendTrialDays
        ? new Date(Math.max(Date.now(), new Date(current.trialEndsAt).getTime()) + patch.extendTrialDays * 86_400_000).toISOString()
        : current.trialEndsAt;
      db.tenants[idx] = {
        ...current,
        ...(patch.status ? { status: patch.status } : {}),
        ...(patch.plan ? { plan: patch.plan } : {}),
        ...(typeof patch.maxVehicles === 'number' ? { maxVehicles: patch.maxVehicles } : {}),
        ...(typeof patch.maxDrivers === 'number' ? { maxDrivers: patch.maxDrivers } : {}),
        ...(patch.brandName ? { brandName: patch.brandName.trim() } : {}),
        trialEndsAt: nextTrial,
        updatedAt: new Date().toISOString(),
      };
      return db.tenants[idx];
    }

    const existing = await prisma.tenant.findUnique({ where: { id } });
    if (!existing) return null;
    const nextTrial = patch.extendTrialDays
      ? new Date(Math.max(Date.now(), existing.trialEndsAt.getTime()) + patch.extendTrialDays * 86_400_000)
      : existing.trialEndsAt;
    const row = await prisma.tenant.update({
      where: { id },
      data: {
        ...(patch.status ? { status: patch.status } : {}),
        ...(patch.plan ? { plan: patch.plan } : {}),
        ...(typeof patch.maxVehicles === 'number' ? { maxVehicles: patch.maxVehicles } : {}),
        ...(typeof patch.maxDrivers === 'number' ? { maxDrivers: patch.maxDrivers } : {}),
        ...(patch.brandName ? { brandName: patch.brandName.trim() } : {}),
        trialEndsAt: nextTrial,
      },
    });
    return this.mapTenantRow(row);
  }

  // ---------------- VEHICLES ----------------
  async listVehicles(tenantId: string, opts?: { driverId?: string; status?: VehicleStatus }): Promise<Vehicle[]> {
    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      return db.vehicles
        .filter((v) => v.tenantId === tenantId)
        .filter((v) => (!opts?.driverId ? true : v.assignedDriverId === opts.driverId))
        .filter((v) => (!opts?.status ? true : v.status === opts.status))
        .map((v) => ({
          ...v,
          assignedDriverName: db.users.find((u) => u.id === v.assignedDriverId)?.name ?? null,
        }));
    }

    const rows = await prisma.vehicle.findMany({
      where: {
        tenantId,
        ...(opts?.driverId ? { assignedDriverId: opts.driverId } : {}),
        ...(opts?.status ? { status: opts.status } : {}),
      },
      include: { assignedDriver: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      tenantId: r.tenantId,
      plate: r.plate,
      brand: r.brand,
      model: r.model,
      year: r.year,
      vin: r.vin,
      fuelType: r.fuelType,
      currentOdometer: r.currentOdometer,
      baselineKmPerUnit: r.baselineKmPerUnit,
      status: r.status,
      assignedDriverId: r.assignedDriverId,
      assignedDriverName: r.assignedDriver?.name ?? null,
      notes: r.notes,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async findVehicleById(tenantId: string, vehicleId: string): Promise<Vehicle | null> {
    const all = await this.listVehicles(tenantId);
    return all.find((v) => v.id === vehicleId) || null;
  }

  async createVehicle(tenantId: string, dto: CreateVehicleDTO): Promise<Vehicle> {
    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      if (db.vehicles.some((v) => v.tenantId === tenantId && v.plate === dto.plate)) {
        throw new Error('PLATE_EXISTS');
      }
      const nowIso = new Date().toISOString();
      const driver = dto.assignedDriverId ? db.users.find((u) => u.id === dto.assignedDriverId && u.tenantId === tenantId) : null;
      const created: Vehicle = {
        id: `veh-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        tenantId,
        plate: dto.plate,
        brand: dto.brand,
        model: dto.model,
        year: dto.year,
        vin: dto.vin,
        fuelType: dto.fuelType,
        currentOdometer: dto.currentOdometer,
        baselineKmPerUnit: dto.baselineKmPerUnit,
        status: dto.status,
        assignedDriverId: driver?.id ?? null,
        assignedDriverName: driver?.name ?? null,
        notes: dto.notes ?? null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.vehicles.unshift(created);
      return created;
    }

    const r = await prisma.vehicle.create({
      data: {
        tenantId,
        plate: dto.plate,
        brand: dto.brand,
        model: dto.model,
        year: dto.year,
        vin: dto.vin,
        fuelType: dto.fuelType,
        currentOdometer: dto.currentOdometer,
        baselineKmPerUnit: dto.baselineKmPerUnit,
        status: dto.status,
        assignedDriverId: dto.assignedDriverId || null,
        notes: dto.notes || null,
      },
      include: { assignedDriver: { select: { name: true } } },
    });
    return {
      id: r.id,
      tenantId: r.tenantId,
      plate: r.plate,
      brand: r.brand,
      model: r.model,
      year: r.year,
      vin: r.vin,
      fuelType: r.fuelType,
      currentOdometer: r.currentOdometer,
      baselineKmPerUnit: r.baselineKmPerUnit,
      status: r.status,
      assignedDriverId: r.assignedDriverId,
      assignedDriverName: r.assignedDriver?.name ?? null,
      notes: r.notes,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  async updateVehicle(tenantId: string, vehicleId: string, dto: UpdateVehicleDTO | UpdateOdometerDTO): Promise<Vehicle | null> {
    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const idx = db.vehicles.findIndex((v) => v.id === vehicleId && v.tenantId === tenantId);
      if (idx === -1) return null;
      const cur = db.vehicles[idx];

      if ('plate' in dto && dto.plate) {
        if (db.vehicles.some((v) => v.tenantId === tenantId && v.id !== vehicleId && v.plate === dto.plate)) {
          throw new Error('PLATE_EXISTS');
        }
      }
      if ('vin' in dto && dto.vin) {
        if (db.vehicles.some((v) => v.tenantId === tenantId && v.id !== vehicleId && v.vin === dto.vin)) {
          throw new Error('VIN_EXISTS');
        }
      }

      const nextDriverId = 'assignedDriverId' in dto ? dto.assignedDriverId : cur.assignedDriverId;
      const driver = nextDriverId ? db.users.find((u) => u.id === nextDriverId && u.tenantId === tenantId) : null;
      if (nextDriverId && !driver) {
        throw new Error('DRIVER_NOT_FOUND');
      }

      db.vehicles[idx] = {
        ...cur,
        ...dto,
        assignedDriverId: nextDriverId ?? null,
        assignedDriverName: driver?.name ?? null,
        updatedAt: new Date().toISOString(),
      };
      return db.vehicles[idx];
    }

    const existing = await prisma.vehicle.findFirst({ where: { id: vehicleId, tenantId } });
    if (!existing) return null;

    if ('plate' in dto && dto.plate && dto.plate !== existing.plate) {
      const dupPlate = await prisma.vehicle.findFirst({
        where: { tenantId, plate: dto.plate, id: { not: existing.id } },
        select: { id: true },
      });
      if (dupPlate) throw new Error('PLATE_EXISTS');
    }

    if ('vin' in dto && dto.vin && dto.vin !== existing.vin) {
      const dupVin = await prisma.vehicle.findFirst({
        where: { tenantId, vin: dto.vin, id: { not: existing.id } },
        select: { id: true },
      });
      if (dupVin) throw new Error('VIN_EXISTS');
    }

    if ('assignedDriverId' in dto && dto.assignedDriverId) {
      const driver = await prisma.user.findFirst({
        where: { id: dto.assignedDriverId, tenantId },
        select: { id: true },
      });
      if (!driver) throw new Error('DRIVER_NOT_FOUND');
    }

    const r = await prisma.vehicle.update({
      where: { id: existing.id },
      data: dto,
      include: { assignedDriver: { select: { name: true } } },
    });
    return {
      id: r.id,
      tenantId: r.tenantId,
      plate: r.plate,
      brand: r.brand,
      model: r.model,
      year: r.year,
      vin: r.vin,
      fuelType: r.fuelType,
      currentOdometer: r.currentOdometer,
      baselineKmPerUnit: r.baselineKmPerUnit,
      status: r.status,
      assignedDriverId: r.assignedDriverId,
      assignedDriverName: r.assignedDriver?.name ?? null,
      notes: r.notes,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  async deleteVehicle(tenantId: string, vehicleId: string): Promise<{ id: string; plate: string } | null> {
    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const idx = db.vehicles.findIndex((v) => v.id === vehicleId && v.tenantId === tenantId);
      if (idx === -1) return null;
      const target = db.vehicles[idx];
      db.vehicles.splice(idx, 1);

      const removedWorkOrderIds = new Set(
        db.workOrders.filter((w) => w.vehicleId === vehicleId && w.tenantId === tenantId).map((w) => w.id),
      );
      db.workOrders = db.workOrders.filter((w) => !(w.vehicleId === vehicleId && w.tenantId === tenantId));
      db.spareParts = db.spareParts.filter((sp) => !removedWorkOrderIds.has(sp.workOrderId));
      db.maintenancePlans = db.maintenancePlans.filter((p) => !(p.vehicleId === vehicleId && p.tenantId === tenantId));
      db.maintenanceRecords = db.maintenanceRecords.filter((r) => !(r.vehicleId === vehicleId && r.tenantId === tenantId));
      db.fuelLogs = db.fuelLogs.filter((f) => !(f.vehicleId === vehicleId && f.tenantId === tenantId));

      return { id: target.id, plate: target.plate };
    }

    const existing = await prisma.vehicle.findFirst({
      where: { id: vehicleId, tenantId },
      select: { id: true, plate: true },
    });
    if (!existing) return null;

    await prisma.vehicle.delete({ where: { id: existing.id } });
    return existing;
  }

  // ---------------- PREVENTIVE MAINTENANCE ----------------
  async listMaintenancePlans(tenantId: string, vehicleId?: string): Promise<MaintenancePlanWithStatus[]> {
    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      return db.maintenancePlans
        .filter((p) => p.tenantId === tenantId && p.active && (!vehicleId || p.vehicleId === vehicleId))
        .map((p) => {
          const veh = db.vehicles.find((v) => v.id === p.vehicleId);
          const driver = veh?.assignedDriverId ? db.users.find((u) => u.id === veh.assignedDriverId) : null;
          const status = computeTrafficLight(p, veh?.currentOdometer ?? 0);
          return {
            ...p,
            vehiclePlate: veh?.plate,
            vehicleLabel: veh ? `${veh.brand} ${veh.model}` : '',
            vehicleOdometer: veh?.currentOdometer ?? 0,
            driverEmail: driver?.email ?? null,
            driverName: driver?.name ?? null,
            ...status,
          };
        });
    }

    const rows = await prisma.maintenancePlan.findMany({
      where: { tenantId, active: true, ...(vehicleId ? { vehicleId } : {}) },
      include: {
        vehicle: { include: { assignedDriver: { select: { email: true, name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => {
      const status = computeTrafficLight(r, r.vehicle.currentOdometer);
      return {
        id: r.id,
        tenantId: r.tenantId,
        vehicleId: r.vehicleId,
        vehiclePlate: r.vehicle.plate,
        vehicleLabel: `${r.vehicle.brand} ${r.vehicle.model}`,
        vehicleOdometer: r.vehicle.currentOdometer,
        driverEmail: r.vehicle.assignedDriver?.email ?? null,
        driverName: r.vehicle.assignedDriver?.name ?? null,
        name: r.name,
        description: r.description,
        maintenanceType: r.maintenanceType,
        intervalKm: r.intervalKm,
        intervalDays: r.intervalDays,
        warningThresholdKm: r.warningThresholdKm,
        warningThresholdDays: r.warningThresholdDays,
        lastPerformedKm: r.lastPerformedKm,
        lastPerformedAt: r.lastPerformedAt.toISOString(),
        nextDueKm: r.nextDueKm,
        nextDueAt: r.nextDueAt ? r.nextDueAt.toISOString() : null,
        notifyDriver: r.notifyDriver,
        notifyAdmin: r.notifyAdmin,
        lastAlertSentAt: r.lastAlertSentAt ? r.lastAlertSentAt.toISOString() : null,
        active: r.active,
        ...status,
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      };
    });
  }

  async createMaintenancePlan(tenantId: string, dto: CreateMaintenancePlanDTO): Promise<MaintenancePlanWithStatus> {
    const vehicle = await this.findVehicleById(tenantId, dto.vehicleId);
    if (!vehicle) throw new Error('VEHICLE_NOT_FOUND');

    const baseKm = dto.lastPerformedKm ?? vehicle.currentOdometer;
    const baseAt = dto.lastPerformedAt ? new Date(dto.lastPerformedAt) : new Date();
    const nextDueKm = dto.intervalKm ? baseKm + dto.intervalKm : null;
    const nextDueAt = dto.intervalDays ? new Date(baseAt.getTime() + dto.intervalDays * 86_400_000) : null;

    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const nowIso = new Date().toISOString();
      const created: SeedMaintenancePlan = {
        id: `plan-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        tenantId,
        vehicleId: vehicle.id,
        name: dto.name,
        description: dto.description ?? null,
        maintenanceType: dto.maintenanceType,
        intervalKm: dto.intervalKm ?? null,
        intervalDays: dto.intervalDays ?? null,
        warningThresholdKm: dto.warningThresholdKm,
        warningThresholdDays: dto.warningThresholdDays,
        lastPerformedKm: baseKm,
        lastPerformedAt: baseAt.toISOString(),
        nextDueKm,
        nextDueAt: nextDueAt ? nextDueAt.toISOString() : null,
        notifyDriver: dto.notifyDriver,
        notifyAdmin: dto.notifyAdmin,
        lastAlertSentAt: null,
        active: true,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.maintenancePlans.unshift(created);
      const status = computeTrafficLight(created, vehicle.currentOdometer);
      return {
        ...created,
        vehiclePlate: vehicle.plate,
        vehicleLabel: `${vehicle.brand} ${vehicle.model}`,
        vehicleOdometer: vehicle.currentOdometer,
        ...status,
      };
    }

    const r = await prisma.maintenancePlan.create({
      data: {
        tenantId,
        vehicleId: vehicle.id,
        name: dto.name,
        description: dto.description || null,
        maintenanceType: dto.maintenanceType,
        intervalKm: dto.intervalKm ?? null,
        intervalDays: dto.intervalDays ?? null,
        warningThresholdKm: dto.warningThresholdKm,
        warningThresholdDays: dto.warningThresholdDays,
        lastPerformedKm: baseKm,
        lastPerformedAt: baseAt,
        nextDueKm,
        nextDueAt,
        notifyDriver: dto.notifyDriver,
        notifyAdmin: dto.notifyAdmin,
      },
      include: { vehicle: { include: { assignedDriver: { select: { email: true, name: true } } } } },
    });

    const status = computeTrafficLight(r, r.vehicle.currentOdometer);
    return {
      id: r.id,
      tenantId: r.tenantId,
      vehicleId: r.vehicleId,
      vehiclePlate: r.vehicle.plate,
      vehicleLabel: `${r.vehicle.brand} ${r.vehicle.model}`,
      vehicleOdometer: r.vehicle.currentOdometer,
      driverEmail: r.vehicle.assignedDriver?.email ?? null,
      driverName: r.vehicle.assignedDriver?.name ?? null,
      name: r.name,
      description: r.description,
      maintenanceType: r.maintenanceType,
      intervalKm: r.intervalKm,
      intervalDays: r.intervalDays,
      warningThresholdKm: r.warningThresholdKm,
      warningThresholdDays: r.warningThresholdDays,
      lastPerformedKm: r.lastPerformedKm,
      lastPerformedAt: r.lastPerformedAt.toISOString(),
      nextDueKm: r.nextDueKm,
      nextDueAt: r.nextDueAt ? r.nextDueAt.toISOString() : null,
      notifyDriver: r.notifyDriver,
      notifyAdmin: r.notifyAdmin,
      lastAlertSentAt: null,
      active: r.active,
      ...status,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  async completeMaintenancePlan(
    tenantId: string,
    planId: string,
    dto: CompleteMaintenancePlanDTO,
  ): Promise<{ plan: MaintenancePlanWithStatus; record: MaintenanceRecord }> {
    const performedAt = dto.performedAt ? new Date(dto.performedAt) : new Date();
    const totalCost = Number((dto.laborCost + dto.partsCost).toFixed(2));

    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const idx = db.maintenancePlans.findIndex((p) => p.id === planId && p.tenantId === tenantId);
      if (idx === -1) throw new Error('PLAN_NOT_FOUND');
      const plan = db.maintenancePlans[idx];
      const veh = db.vehicles.find((v) => v.id === plan.vehicleId && v.tenantId === tenantId);
      if (!veh) throw new Error('VEHICLE_NOT_FOUND');

      if (dto.odometerAtService > veh.currentOdometer) {
        veh.currentOdometer = dto.odometerAtService;
        veh.updatedAt = new Date().toISOString();
      }

      const nextDueKm = plan.intervalKm ? dto.odometerAtService + plan.intervalKm : null;
      const nextDueAt = plan.intervalDays ? new Date(performedAt.getTime() + plan.intervalDays * 86_400_000).toISOString() : null;

      db.maintenancePlans[idx] = {
        ...plan,
        lastPerformedKm: dto.odometerAtService,
        lastPerformedAt: performedAt.toISOString(),
        nextDueKm,
        nextDueAt,
        updatedAt: new Date().toISOString(),
      };

      const record: MaintenanceRecord = {
        id: `rec-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        tenantId,
        vehicleId: veh.id,
        vehiclePlate: veh.plate,
        planId: plan.id,
        workOrderId: null,
        maintenanceType: plan.maintenanceType,
        title: plan.name,
        description: dto.description || `Servicio completado a los ${dto.odometerAtService.toLocaleString('es-ES')} km.`,
        performedAt: performedAt.toISOString(),
        odometerAtService: dto.odometerAtService,
        laborCost: dto.laborCost,
        partsCost: dto.partsCost,
        totalCost,
        performedBy: dto.performedBy,
        receiptUrl: dto.receiptUrl ?? null,
        createdAt: new Date().toISOString(),
      };
      db.maintenanceRecords.unshift(record);
      const updated = db.maintenancePlans[idx];
      const status = computeTrafficLight(updated, veh.currentOdometer);
      return {
        plan: {
          ...updated,
          vehiclePlate: veh.plate,
          vehicleLabel: `${veh.brand} ${veh.model}`,
          vehicleOdometer: veh.currentOdometer,
          ...status,
        },
        record,
      };
    }

    const existing = await prisma.maintenancePlan.findFirst({
      where: { id: planId, tenantId },
      include: { vehicle: true },
    });
    if (!existing) throw new Error('PLAN_NOT_FOUND');

    const nextDueKm = existing.intervalKm ? dto.odometerAtService + existing.intervalKm : null;
    const nextDueAt = existing.intervalDays
      ? new Date(performedAt.getTime() + existing.intervalDays * 86_400_000)
      : null;

    const result = await prisma.$transaction(async (tx) => {
      if (dto.odometerAtService > existing.vehicle.currentOdometer) {
        await tx.vehicle.update({
          where: { id: existing.vehicleId },
          data: { currentOdometer: dto.odometerAtService },
        });
      }
      const updatedPlan = await tx.maintenancePlan.update({
        where: { id: existing.id },
        data: {
          lastPerformedKm: dto.odometerAtService,
          lastPerformedAt: performedAt,
          nextDueKm,
          nextDueAt,
        },
        include: { vehicle: { include: { assignedDriver: { select: { email: true, name: true } } } } },
      });
      const rec = await tx.maintenanceRecord.create({
        data: {
          tenantId,
          vehicleId: existing.vehicleId,
          planId: existing.id,
          maintenanceType: existing.maintenanceType,
          title: existing.name,
          description: dto.description || `Servicio completado a los ${dto.odometerAtService} km.`,
          performedAt,
          odometerAtService: dto.odometerAtService,
          laborCost: dto.laborCost,
          partsCost: dto.partsCost,
          totalCost,
          performedBy: dto.performedBy,
          receiptUrl: dto.receiptUrl || null,
        },
      });
      return { updatedPlan, rec };
    });

    const status = computeTrafficLight(result.updatedPlan, result.updatedPlan.vehicle.currentOdometer);
    return {
      plan: {
        id: result.updatedPlan.id,
        tenantId: result.updatedPlan.tenantId,
        vehicleId: result.updatedPlan.vehicleId,
        vehiclePlate: result.updatedPlan.vehicle.plate,
        vehicleLabel: `${result.updatedPlan.vehicle.brand} ${result.updatedPlan.vehicle.model}`,
        vehicleOdometer: result.updatedPlan.vehicle.currentOdometer,
        driverEmail: result.updatedPlan.vehicle.assignedDriver?.email ?? null,
        driverName: result.updatedPlan.vehicle.assignedDriver?.name ?? null,
        name: result.updatedPlan.name,
        description: result.updatedPlan.description,
        maintenanceType: result.updatedPlan.maintenanceType,
        intervalKm: result.updatedPlan.intervalKm,
        intervalDays: result.updatedPlan.intervalDays,
        warningThresholdKm: result.updatedPlan.warningThresholdKm,
        warningThresholdDays: result.updatedPlan.warningThresholdDays,
        lastPerformedKm: result.updatedPlan.lastPerformedKm,
        lastPerformedAt: result.updatedPlan.lastPerformedAt.toISOString(),
        nextDueKm: result.updatedPlan.nextDueKm,
        nextDueAt: result.updatedPlan.nextDueAt ? result.updatedPlan.nextDueAt.toISOString() : null,
        notifyDriver: result.updatedPlan.notifyDriver,
        notifyAdmin: result.updatedPlan.notifyAdmin,
        lastAlertSentAt: result.updatedPlan.lastAlertSentAt ? result.updatedPlan.lastAlertSentAt.toISOString() : null,
        active: result.updatedPlan.active,
        ...status,
        createdAt: result.updatedPlan.createdAt.toISOString(),
        updatedAt: result.updatedPlan.updatedAt.toISOString(),
      },
      record: {
        id: result.rec.id,
        tenantId: result.rec.tenantId,
        vehicleId: result.rec.vehicleId,
        vehiclePlate: result.updatedPlan.vehicle.plate,
        planId: result.rec.planId,
        workOrderId: result.rec.workOrderId,
        maintenanceType: result.rec.maintenanceType,
        title: result.rec.title,
        description: result.rec.description,
        performedAt: result.rec.performedAt.toISOString(),
        odometerAtService: result.rec.odometerAtService,
        laborCost: result.rec.laborCost,
        partsCost: result.rec.partsCost,
        totalCost: result.rec.totalCost,
        performedBy: result.rec.performedBy,
        receiptUrl: result.rec.receiptUrl,
        createdAt: result.rec.createdAt.toISOString(),
      },
    };
  }

  async markPlanAlertSent(tenantId: string, planId: string): Promise<void> {
    if (!isDatabaseConnected()) {
      const p = getMemoryDb().maintenancePlans.find((x) => x.id === planId && x.tenantId === tenantId);
      if (p) p.lastAlertSentAt = new Date().toISOString();
      return;
    }
    await prisma.maintenancePlan.updateMany({
      where: { id: planId, tenantId },
      data: { lastAlertSentAt: new Date() },
    });
  }

  async listMaintenanceRecords(tenantId: string): Promise<MaintenanceRecord[]> {
    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      return db.maintenanceRecords
        .filter((r) => r.tenantId === tenantId)
        .map((r) => ({
          ...r,
          vehiclePlate: db.vehicles.find((v) => v.id === r.vehicleId)?.plate,
        }));
    }
    const rows = await prisma.maintenanceRecord.findMany({
      where: { tenantId },
      include: { vehicle: { select: { plate: true } } },
      orderBy: { performedAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      tenantId: r.tenantId,
      vehicleId: r.vehicleId,
      vehiclePlate: r.vehicle.plate,
      planId: r.planId,
      workOrderId: r.workOrderId,
      maintenanceType: r.maintenanceType,
      title: r.title,
      description: r.description,
      performedAt: r.performedAt.toISOString(),
      odometerAtService: r.odometerAtService,
      laborCost: r.laborCost,
      partsCost: r.partsCost,
      totalCost: r.totalCost,
      performedBy: r.performedBy,
      receiptUrl: r.receiptUrl,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  // ---------------- WORK ORDERS & SPARE PARTS ----------------
  async listWorkOrders(tenantId: string, opts?: { mechanicId?: string; status?: WorkOrderStatus }): Promise<WorkOrder[]> {
    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      return db.workOrders
        .filter((wo) => wo.tenantId === tenantId)
        .filter((wo) => (!opts?.mechanicId ? true : wo.assignedMechanicId === opts.mechanicId))
        .filter((wo) => (!opts?.status ? true : wo.status === opts.status))
        .map((wo) => {
          const veh = db.vehicles.find((v) => v.id === wo.vehicleId);
          const reporter = wo.reportedById ? db.users.find((u) => u.id === wo.reportedById) : null;
          const mechanic = wo.assignedMechanicId ? db.users.find((u) => u.id === wo.assignedMechanicId) : null;
          const parts = db.spareParts.filter((sp) => sp.workOrderId === wo.id && sp.tenantId === tenantId);
          return {
            ...wo,
            vehiclePlate: veh?.plate,
            vehicleLabel: veh ? `${veh.brand} ${veh.model}` : '',
            reportedByName: reporter?.name ?? null,
            assignedMechanicName: mechanic?.name ?? null,
            spareParts: parts,
          };
        });
    }

    const rows = await prisma.workOrder.findMany({
      where: {
        tenantId,
        ...(opts?.mechanicId ? { assignedMechanicId: opts.mechanicId } : {}),
        ...(opts?.status ? { status: opts.status } : {}),
      },
      include: {
        vehicle: { select: { plate: true, brand: true, model: true } },
        reportedBy: { select: { name: true } },
        assignedMechanic: { select: { name: true } },
        spareParts: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return rows.map((r) => ({
      id: r.id,
      tenantId: r.tenantId,
      code: r.code,
      vehicleId: r.vehicleId,
      vehiclePlate: r.vehicle.plate,
      vehicleLabel: `${r.vehicle.brand} ${r.vehicle.model}`,
      reportedById: r.reportedById,
      reportedByName: r.reportedBy?.name ?? null,
      assignedMechanicId: r.assignedMechanicId,
      assignedMechanicName: r.assignedMechanic?.name ?? null,
      externalWorkshop: r.externalWorkshop,
      title: r.title,
      failureDescription: r.failureDescription,
      maintenanceType: r.maintenanceType,
      priority: r.priority,
      status: r.status,
      odometerAtReport: r.odometerAtReport,
      laborCost: r.laborCost,
      partsCost: r.partsCost,
      totalCost: r.totalCost,
      evidenceUrls: r.evidenceUrls,
      resolutionNotes: r.resolutionNotes,
      startedAt: r.startedAt ? r.startedAt.toISOString() : null,
      completedAt: r.completedAt ? r.completedAt.toISOString() : null,
      spareParts: r.spareParts.map((sp) => ({
        id: sp.id,
        tenantId: sp.tenantId,
        workOrderId: sp.workOrderId,
        sku: sp.sku,
        name: sp.name,
        category: sp.category,
        quantity: sp.quantity,
        unitCost: sp.unitCost,
        totalCost: sp.totalCost,
        supplier: sp.supplier,
        createdAt: sp.createdAt.toISOString(),
      })),
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  }

  async createWorkOrder(tenantId: string, reportedById: string, dto: CreateWorkOrderDTO): Promise<WorkOrder> {
    const vehicle = await this.findVehicleById(tenantId, dto.vehicleId);
    if (!vehicle) throw new Error('VEHICLE_NOT_FOUND');

    const code = `OT-${new Date().getFullYear()}-${String(Math.floor(100 + Math.random() * 900))}`;

    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const nowIso = new Date().toISOString();
      const wo = {
        id: `wo-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        tenantId,
        code,
        vehicleId: vehicle.id,
        reportedById,
        assignedMechanicId: dto.assignedMechanicId ?? null,
        externalWorkshop: dto.externalWorkshop ?? null,
        title: dto.title,
        failureDescription: dto.failureDescription,
        maintenanceType: dto.maintenanceType,
        priority: dto.priority,
        status: 'PENDING' as const,
        odometerAtReport: dto.odometerAtReport,
        laborCost: dto.laborCost,
        partsCost: 0,
        totalCost: dto.laborCost,
        evidenceUrls: dto.evidenceUrls,
        resolutionNotes: null,
        startedAt: null,
        completedAt: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.workOrders.unshift(wo);
      const reporter = db.users.find((u) => u.id === reportedById);
      const mechanic = dto.assignedMechanicId ? db.users.find((u) => u.id === dto.assignedMechanicId) : null;
      return {
        ...wo,
        vehiclePlate: vehicle.plate,
        vehicleLabel: `${vehicle.brand} ${vehicle.model}`,
        reportedByName: reporter?.name ?? null,
        assignedMechanicName: mechanic?.name ?? null,
        spareParts: [],
      };
    }

    const r = await prisma.workOrder.create({
      data: {
        tenantId,
        code,
        vehicleId: vehicle.id,
        reportedById,
        assignedMechanicId: dto.assignedMechanicId || null,
        externalWorkshop: dto.externalWorkshop || null,
        title: dto.title,
        failureDescription: dto.failureDescription,
        maintenanceType: dto.maintenanceType,
        priority: dto.priority,
        status: 'PENDING',
        odometerAtReport: dto.odometerAtReport,
        laborCost: dto.laborCost,
        partsCost: 0,
        totalCost: dto.laborCost,
        evidenceUrls: dto.evidenceUrls,
      },
      include: {
        vehicle: { select: { plate: true, brand: true, model: true } },
        reportedBy: { select: { name: true } },
        assignedMechanic: { select: { name: true } },
      },
    });
    return {
      id: r.id,
      tenantId: r.tenantId,
      code: r.code,
      vehicleId: r.vehicleId,
      vehiclePlate: r.vehicle.plate,
      vehicleLabel: `${r.vehicle.brand} ${r.vehicle.model}`,
      reportedById: r.reportedById,
      reportedByName: r.reportedBy?.name ?? null,
      assignedMechanicId: r.assignedMechanicId,
      assignedMechanicName: r.assignedMechanic?.name ?? null,
      externalWorkshop: r.externalWorkshop,
      title: r.title,
      failureDescription: r.failureDescription,
      maintenanceType: r.maintenanceType,
      priority: r.priority,
      status: r.status,
      odometerAtReport: r.odometerAtReport,
      laborCost: r.laborCost,
      partsCost: r.partsCost,
      totalCost: r.totalCost,
      evidenceUrls: r.evidenceUrls,
      resolutionNotes: r.resolutionNotes,
      startedAt: null,
      completedAt: null,
      spareParts: [],
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    };
  }

  async updateWorkOrder(tenantId: string, workOrderId: string, dto: UpdateWorkOrderDTO): Promise<WorkOrder | null> {
    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const idx = db.workOrders.findIndex((w) => w.id === workOrderId && w.tenantId === tenantId);
      if (idx === -1) return null;
      const cur = db.workOrders[idx];

      const nextVehicleId = dto.vehicleId ?? cur.vehicleId;
      if (dto.vehicleId && !db.vehicles.some((v) => v.id === dto.vehicleId && v.tenantId === tenantId)) {
        throw new Error('VEHICLE_NOT_FOUND');
      }
      if (dto.assignedMechanicId) {
        const mech = db.users.find((u) => u.id === dto.assignedMechanicId && u.tenantId === tenantId);
        if (!mech) throw new Error('MECHANIC_NOT_FOUND');
      }

      const nextStatus = dto.status ?? cur.status;
      const nextLabor = dto.laborCost ?? cur.laborCost;
      const nextTotal = Number((nextLabor + cur.partsCost).toFixed(2));
      const nowIso = new Date().toISOString();

      db.workOrders[idx] = {
        ...cur,
        vehicleId: nextVehicleId,
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.failureDescription !== undefined ? { failureDescription: dto.failureDescription } : {}),
        ...(dto.maintenanceType !== undefined ? { maintenanceType: dto.maintenanceType } : {}),
        ...(dto.odometerAtReport !== undefined ? { odometerAtReport: dto.odometerAtReport } : {}),
        ...(dto.assignedMechanicId !== undefined ? { assignedMechanicId: dto.assignedMechanicId } : {}),
        ...(dto.externalWorkshop !== undefined ? { externalWorkshop: dto.externalWorkshop } : {}),
        ...(dto.priority ? { priority: dto.priority } : {}),
        ...(dto.resolutionNotes !== undefined ? { resolutionNotes: dto.resolutionNotes } : {}),
        ...(dto.evidenceUrls ? { evidenceUrls: dto.evidenceUrls } : {}),
        status: nextStatus,
        laborCost: nextLabor,
        totalCost: nextTotal,
        startedAt: nextStatus === 'IN_PROGRESS' && !cur.startedAt ? nowIso : cur.startedAt,
        completedAt: nextStatus === 'COMPLETED' && !cur.completedAt ? nowIso : cur.completedAt,
        updatedAt: nowIso,
      };

      const veh = db.vehicles.find((v) => v.id === nextVehicleId);
      if (veh) {
        if (nextStatus === 'IN_PROGRESS') veh.status = 'IN_SHOP';
        if (nextStatus === 'COMPLETED' || nextStatus === 'CANCELLED') veh.status = 'ACTIVE';
      }
      if (nextStatus === 'COMPLETED' && cur.status !== 'COMPLETED') {
        const updatedWo = db.workOrders[idx];
        const mechanic = db.users.find((u) => u.id === updatedWo.assignedMechanicId);
        db.maintenanceRecords.unshift({
          id: `rec-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          tenantId,
          vehicleId: nextVehicleId,
          planId: null,
          workOrderId: cur.id,
          maintenanceType: updatedWo.maintenanceType,
          title: updatedWo.title,
          description: dto.resolutionNotes || `Orden ${cur.code} completada.`,
          performedAt: nowIso,
          odometerAtService: updatedWo.odometerAtReport,
          laborCost: nextLabor,
          partsCost: cur.partsCost,
          totalCost: nextTotal,
          performedBy: mechanic?.name || updatedWo.externalWorkshop || 'Taller interno',
          receiptUrl: dto.evidenceUrls?.[0] ?? cur.evidenceUrls[0] ?? null,
          createdAt: nowIso,
        });
      }
      const list = await this.listWorkOrders(tenantId);
      return list.find((w) => w.id === workOrderId) || null;
    }

    const existing = await prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      include: { assignedMechanic: { select: { name: true } } },
    });
    if (!existing) return null;

    if (dto.vehicleId && dto.vehicleId !== existing.vehicleId) {
      const targetVehicle = await prisma.vehicle.findFirst({
        where: { id: dto.vehicleId, tenantId },
        select: { id: true },
      });
      if (!targetVehicle) throw new Error('VEHICLE_NOT_FOUND');
    }

    if (dto.assignedMechanicId) {
      const mechanic = await prisma.user.findFirst({
        where: { id: dto.assignedMechanicId, tenantId },
        select: { id: true },
      });
      if (!mechanic) throw new Error('MECHANIC_NOT_FOUND');
    }

    const nextVehicleId = dto.vehicleId ?? existing.vehicleId;
    const nextTitle = dto.title ?? existing.title;
    const nextFailureDescription = dto.failureDescription ?? existing.failureDescription;
    const nextMaintenanceType = dto.maintenanceType ?? existing.maintenanceType;
    const nextOdometerAtReport = dto.odometerAtReport ?? existing.odometerAtReport;
    const nextStatus = dto.status ?? existing.status;
    const nextLabor = dto.laborCost ?? existing.laborCost;
    const nextTotal = Number((nextLabor + existing.partsCost).toFixed(2));
    const now = new Date();

    await prisma.$transaction(async (tx) => {
      const updatedWo = await tx.workOrder.update({
        where: { id: existing.id },
        data: {
          ...(dto.vehicleId !== undefined ? { vehicleId: dto.vehicleId } : {}),
          ...(dto.title !== undefined ? { title: dto.title } : {}),
          ...(dto.failureDescription !== undefined ? { failureDescription: dto.failureDescription } : {}),
          ...(dto.maintenanceType !== undefined ? { maintenanceType: dto.maintenanceType } : {}),
          ...(dto.odometerAtReport !== undefined ? { odometerAtReport: dto.odometerAtReport } : {}),
          ...(dto.assignedMechanicId !== undefined ? { assignedMechanicId: dto.assignedMechanicId } : {}),
          ...(dto.externalWorkshop !== undefined ? { externalWorkshop: dto.externalWorkshop } : {}),
          ...(dto.priority ? { priority: dto.priority } : {}),
          ...(dto.resolutionNotes !== undefined ? { resolutionNotes: dto.resolutionNotes } : {}),
          ...(dto.evidenceUrls ? { evidenceUrls: dto.evidenceUrls } : {}),
          status: nextStatus,
          laborCost: nextLabor,
          totalCost: nextTotal,
          startedAt: nextStatus === 'IN_PROGRESS' && !existing.startedAt ? now : existing.startedAt,
          completedAt: nextStatus === 'COMPLETED' && !existing.completedAt ? now : existing.completedAt,
        },
        include: { assignedMechanic: { select: { name: true } } },
      });
      if (nextStatus === 'IN_PROGRESS') {
        await tx.vehicle.update({ where: { id: nextVehicleId }, data: { status: 'IN_SHOP' } });
      } else if (nextStatus === 'COMPLETED' || nextStatus === 'CANCELLED') {
        await tx.vehicle.update({ where: { id: nextVehicleId }, data: { status: 'ACTIVE' } });
      }
      if (nextStatus === 'COMPLETED' && existing.status !== 'COMPLETED') {
        await tx.maintenanceRecord.create({
          data: {
            tenantId,
            vehicleId: nextVehicleId,
            workOrderId: existing.id,
            maintenanceType: nextMaintenanceType,
            title: nextTitle,
            description: dto.resolutionNotes || `Orden ${existing.code} completada.`,
            performedAt: now,
            odometerAtService: nextOdometerAtReport,
            laborCost: nextLabor,
            partsCost: existing.partsCost,
            totalCost: nextTotal,
            performedBy:
              updatedWo.assignedMechanic?.name ||
              updatedWo.externalWorkshop ||
              existing.assignedMechanic?.name ||
              existing.externalWorkshop ||
              'Taller interno',
          },
        });
      }
    });

    const list = await this.listWorkOrders(tenantId);
    return list.find((w) => w.id === workOrderId) || null;
  }

  async deleteWorkOrder(tenantId: string, workOrderId: string): Promise<{ id: string; code: string } | null> {
    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const idx = db.workOrders.findIndex((w) => w.id === workOrderId && w.tenantId === tenantId);
      if (idx === -1) return null;
      const target = db.workOrders[idx];
      db.workOrders.splice(idx, 1);
      db.spareParts = db.spareParts.filter((sp) => !(sp.workOrderId === workOrderId && sp.tenantId === tenantId));
      db.maintenanceRecords = db.maintenanceRecords.map((r) =>
        r.workOrderId === workOrderId ? { ...r, workOrderId: null } : r,
      );

      if (target.status === 'IN_PROGRESS') {
        const hasOtherInShop = db.workOrders.some(
          (w) => w.tenantId === tenantId && w.vehicleId === target.vehicleId && w.status === 'IN_PROGRESS',
        );
        if (!hasOtherInShop) {
          const veh = db.vehicles.find((v) => v.id === target.vehicleId && v.tenantId === tenantId);
          if (veh && veh.status === 'IN_SHOP') {
            veh.status = 'ACTIVE';
          }
        }
      }
      return { id: target.id, code: target.code };
    }

    const existing = await prisma.workOrder.findFirst({
      where: { id: workOrderId, tenantId },
      select: { id: true, code: true, vehicleId: true, status: true },
    });
    if (!existing) return null;

    await prisma.$transaction(async (tx) => {
      await tx.workOrder.delete({ where: { id: existing.id } });
      if (existing.status === 'IN_PROGRESS') {
        const remainingInProgress = await tx.workOrder.count({
          where: { tenantId, vehicleId: existing.vehicleId, status: 'IN_PROGRESS' },
        });
        if (remainingInProgress === 0) {
          await tx.vehicle.updateMany({
            where: { id: existing.vehicleId, tenantId, status: 'IN_SHOP' },
            data: { status: 'ACTIVE' },
          });
        }
      }
    });

    return { id: existing.id, code: existing.code };
  }

  async findSparePartById(tenantId: string, partId: string): Promise<SparePart | null> {
    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      return db.spareParts.find((sp) => sp.id === partId && sp.tenantId === tenantId) || null;
    }
    const row = await prisma.sparePart.findFirst({
      where: { id: partId, tenantId },
    });
    if (!row) return null;
    return {
      id: row.id,
      tenantId: row.tenantId,
      workOrderId: row.workOrderId,
      sku: row.sku,
      name: row.name,
      category: row.category,
      quantity: row.quantity,
      unitCost: row.unitCost,
      totalCost: row.totalCost,
      supplier: row.supplier,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async addSparePart(tenantId: string, workOrderId: string, dto: AddSparePartDTO): Promise<WorkOrder | null> {
    const partTotal = Number((dto.quantity * dto.unitCost).toFixed(2));

    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const wo = db.workOrders.find((w) => w.id === workOrderId && w.tenantId === tenantId);
      if (!wo) return null;
      db.spareParts.push({
        id: `part-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        tenantId,
        workOrderId,
        sku: dto.sku ?? null,
        name: dto.name,
        category: dto.category,
        quantity: dto.quantity,
        unitCost: dto.unitCost,
        totalCost: partTotal,
        supplier: dto.supplier ?? null,
        createdAt: new Date().toISOString(),
      });
      const partsSum = db.spareParts
        .filter((sp) => sp.workOrderId === workOrderId && sp.tenantId === tenantId)
        .reduce((acc, sp) => acc + sp.totalCost, 0);
      wo.partsCost = Number(partsSum.toFixed(2));
      wo.totalCost = Number((wo.laborCost + wo.partsCost).toFixed(2));
      wo.updatedAt = new Date().toISOString();
      const list = await this.listWorkOrders(tenantId);
      return list.find((w) => w.id === workOrderId) || null;
    }

    const existing = await prisma.workOrder.findFirst({ where: { id: workOrderId, tenantId } });
    if (!existing) return null;

    await prisma.$transaction(async (tx) => {
      await tx.sparePart.create({
        data: {
          tenantId,
          workOrderId,
          sku: dto.sku || null,
          name: dto.name,
          category: dto.category,
          quantity: dto.quantity,
          unitCost: dto.unitCost,
          totalCost: partTotal,
          supplier: dto.supplier || null,
        },
      });
      const agg = await tx.sparePart.aggregate({
        where: { tenantId, workOrderId },
        _sum: { totalCost: true },
      });
      const nextPartsCost = Number((agg._sum.totalCost ?? 0).toFixed(2));
      await tx.workOrder.update({
        where: { id: workOrderId },
        data: {
          partsCost: nextPartsCost,
          totalCost: Number((existing.laborCost + nextPartsCost).toFixed(2)),
        },
      });
    });

    const list = await this.listWorkOrders(tenantId);
    return list.find((w) => w.id === workOrderId) || null;
  }

  async updateSparePart(
    tenantId: string,
    workOrderId: string,
    partId: string,
    dto: UpdateSparePartDTO,
  ): Promise<WorkOrder | null> {
    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const wo = db.workOrders.find((w) => w.id === workOrderId && w.tenantId === tenantId);
      if (!wo) return null;
      const partIdx = db.spareParts.findIndex(
        (sp) => sp.id === partId && sp.workOrderId === workOrderId && sp.tenantId === tenantId,
      );
      if (partIdx === -1) return null;
      const cur = db.spareParts[partIdx];
      const nextQty = dto.quantity ?? cur.quantity;
      const nextUnitCost = dto.unitCost ?? cur.unitCost;
      const nextTotalCost = Number((nextQty * nextUnitCost).toFixed(2));

      db.spareParts[partIdx] = {
        ...cur,
        ...(dto.sku !== undefined ? { sku: dto.sku || null } : {}),
        ...(dto.name !== undefined ? { name: dto.name } : {}),
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        quantity: nextQty,
        unitCost: nextUnitCost,
        totalCost: nextTotalCost,
        ...(dto.supplier !== undefined ? { supplier: dto.supplier || null } : {}),
      };

      const partsSum = db.spareParts
        .filter((sp) => sp.workOrderId === workOrderId && sp.tenantId === tenantId)
        .reduce((acc, sp) => acc + sp.totalCost, 0);
      wo.partsCost = Number(partsSum.toFixed(2));
      wo.totalCost = Number((wo.laborCost + wo.partsCost).toFixed(2));
      wo.updatedAt = new Date().toISOString();

      const list = await this.listWorkOrders(tenantId);
      return list.find((w) => w.id === workOrderId) || null;
    }

    const existingWo = await prisma.workOrder.findFirst({ where: { id: workOrderId, tenantId } });
    if (!existingWo) return null;

    const existingPart = await prisma.sparePart.findFirst({
      where: { id: partId, workOrderId, tenantId },
    });
    if (!existingPart) return null;

    const nextQty = dto.quantity ?? existingPart.quantity;
    const nextUnitCost = dto.unitCost ?? existingPart.unitCost;
    const nextTotalCost = Number((nextQty * nextUnitCost).toFixed(2));

    await prisma.$transaction(async (tx) => {
      await tx.sparePart.update({
        where: { id: existingPart.id },
        data: {
          ...(dto.sku !== undefined ? { sku: dto.sku || null } : {}),
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.category !== undefined ? { category: dto.category } : {}),
          quantity: nextQty,
          unitCost: nextUnitCost,
          totalCost: nextTotalCost,
          ...(dto.supplier !== undefined ? { supplier: dto.supplier || null } : {}),
        },
      });
      const agg = await tx.sparePart.aggregate({
        where: { tenantId, workOrderId },
        _sum: { totalCost: true },
      });
      const nextPartsCost = Number((agg._sum.totalCost ?? 0).toFixed(2));
      await tx.workOrder.update({
        where: { id: existingWo.id },
        data: {
          partsCost: nextPartsCost,
          totalCost: Number((existingWo.laborCost + nextPartsCost).toFixed(2)),
        },
      });
    });

    const list = await this.listWorkOrders(tenantId);
    return list.find((w) => w.id === workOrderId) || null;
  }

  async deleteSparePart(tenantId: string, workOrderId: string, partId: string): Promise<WorkOrder | null> {
    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const wo = db.workOrders.find((w) => w.id === workOrderId && w.tenantId === tenantId);
      if (!wo) return null;
      const partIdx = db.spareParts.findIndex(
        (sp) => sp.id === partId && sp.workOrderId === workOrderId && sp.tenantId === tenantId,
      );
      if (partIdx === -1) return null;
      db.spareParts.splice(partIdx, 1);

      const partsSum = db.spareParts
        .filter((sp) => sp.workOrderId === workOrderId && sp.tenantId === tenantId)
        .reduce((acc, sp) => acc + sp.totalCost, 0);
      wo.partsCost = Number(partsSum.toFixed(2));
      wo.totalCost = Number((wo.laborCost + wo.partsCost).toFixed(2));
      wo.updatedAt = new Date().toISOString();

      const list = await this.listWorkOrders(tenantId);
      return list.find((w) => w.id === workOrderId) || null;
    }

    const existingWo = await prisma.workOrder.findFirst({ where: { id: workOrderId, tenantId } });
    if (!existingWo) return null;

    const existingPart = await prisma.sparePart.findFirst({
      where: { id: partId, workOrderId, tenantId },
    });
    if (!existingPart) return null;

    await prisma.$transaction(async (tx) => {
      await tx.sparePart.delete({ where: { id: existingPart.id } });
      const agg = await tx.sparePart.aggregate({
        where: { tenantId, workOrderId },
        _sum: { totalCost: true },
      });
      const nextPartsCost = Number((agg._sum.totalCost ?? 0).toFixed(2));
      await tx.workOrder.update({
        where: { id: existingWo.id },
        data: {
          partsCost: nextPartsCost,
          totalCost: Number((existingWo.laborCost + nextPartsCost).toFixed(2)),
        },
      });
    });

    const list = await this.listWorkOrders(tenantId);
    return list.find((w) => w.id === workOrderId) || null;
  }

  // ---------------- FUEL LOGS & ANOMALY DETECTION ----------------
  async listFuelLogs(tenantId: string, vehicleId?: string): Promise<FuelLog[]> {
    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      return db.fuelLogs
        .filter((f) => f.tenantId === tenantId && (!vehicleId || f.vehicleId === vehicleId))
        .sort((a, b) => b.loggedAt.localeCompare(a.loggedAt))
        .map((f) => {
          const veh = db.vehicles.find((v) => v.id === f.vehicleId);
          const driver = f.driverId ? db.users.find((u) => u.id === f.driverId) : null;
          return {
            ...f,
            vehiclePlate: veh?.plate,
            vehicleLabel: veh ? `${veh.brand} ${veh.model}` : '',
            driverName: driver?.name ?? null,
          };
        });
    }

    const rows = await prisma.fuelLog.findMany({
      where: { tenantId, ...(vehicleId ? { vehicleId } : {}) },
      include: {
        vehicle: { select: { plate: true, brand: true, model: true } },
        driver: { select: { name: true } },
      },
      orderBy: { loggedAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      tenantId: r.tenantId,
      vehicleId: r.vehicleId,
      vehiclePlate: r.vehicle.plate,
      vehicleLabel: `${r.vehicle.brand} ${r.vehicle.model}`,
      driverId: r.driverId,
      driverName: r.driver?.name ?? null,
      loggedAt: r.loggedAt.toISOString(),
      odometerKm: r.odometerKm,
      previousOdometerKm: r.previousOdometerKm,
      distanceKm: r.distanceKm,
      volumeUnits: r.volumeUnits,
      unitPrice: r.unitPrice,
      totalCost: r.totalCost,
      kmPerUnit: r.kmPerUnit,
      isAnomalous: r.isAnomalous,
      anomalyReason: r.anomalyReason,
      stationName: r.stationName,
      receiptUrl: r.receiptUrl,
      notes: r.notes,
      createdAt: r.createdAt.toISOString(),
    }));
  }

  async createFuelLog(tenantId: string, driverId: string, dto: CreateFuelLogDTO): Promise<FuelLog> {
    const vehicle = await this.findVehicleById(tenantId, dto.vehicleId);
    if (!vehicle) throw new Error('VEHICLE_NOT_FOUND');

    const previousLogs = await this.listFuelLogs(tenantId, vehicle.id);
    const prevOdometer = previousLogs[0]?.odometerKm ?? vehicle.currentOdometer;

    if (dto.odometerKm < prevOdometer) {
      throw new Error(`ODOMETER_REGRESSION:${prevOdometer}`);
    }

    const distanceKm = Math.max(0, dto.odometerKm - prevOdometer);
    const unitPrice = Number((dto.totalCost / dto.volumeUnits).toFixed(3));
    const kmPerUnit = distanceKm > 0 ? Number((distanceKm / dto.volumeUnits).toFixed(2)) : null;

    let isAnomalous = false;
    let anomalyReason: string | null = null;
    if (kmPerUnit !== null && vehicle.baselineKmPerUnit > 0) {
      const dropRatio = (vehicle.baselineKmPerUnit - kmPerUnit) / vehicle.baselineKmPerUnit;
      if (dropRatio >= 0.25) {
        isAnomalous = true;
        anomalyReason = `Rendimiento de ${kmPerUnit} km/L es ${Math.round(dropRatio * 100)}% inferior a la línea base (${vehicle.baselineKmPerUnit.toFixed(2)} km/L). Posible anomalía o fuga.`;
      }
    }

    const loggedAt = dto.loggedAt ? new Date(dto.loggedAt) : new Date();

    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const created = {
        id: `fuel-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
        tenantId,
        vehicleId: vehicle.id,
        driverId,
        loggedAt: loggedAt.toISOString(),
        odometerKm: dto.odometerKm,
        previousOdometerKm: prevOdometer,
        distanceKm,
        volumeUnits: dto.volumeUnits,
        unitPrice,
        totalCost: dto.totalCost,
        kmPerUnit,
        isAnomalous,
        anomalyReason,
        stationName: dto.stationName ?? null,
        receiptUrl: dto.receiptUrl ?? null,
        notes: dto.notes ?? null,
        createdAt: new Date().toISOString(),
      };
      db.fuelLogs.unshift(created);
      const veh = db.vehicles.find((v) => v.id === vehicle.id);
      if (veh && dto.odometerKm > veh.currentOdometer) {
        veh.currentOdometer = dto.odometerKm;
        veh.updatedAt = new Date().toISOString();
      }
      const driver = db.users.find((u) => u.id === driverId);
      return {
        ...created,
        vehiclePlate: vehicle.plate,
        vehicleLabel: `${vehicle.brand} ${vehicle.model}`,
        driverName: driver?.name ?? null,
      };
    }

    const created = await prisma.$transaction(async (tx) => {
      if (dto.odometerKm > vehicle.currentOdometer) {
        await tx.vehicle.update({
          where: { id: vehicle.id },
          data: { currentOdometer: dto.odometerKm },
        });
      }
      return tx.fuelLog.create({
        data: {
          tenantId,
          vehicleId: vehicle.id,
          driverId,
          loggedAt,
          odometerKm: dto.odometerKm,
          previousOdometerKm: prevOdometer,
          distanceKm,
          volumeUnits: dto.volumeUnits,
          unitPrice,
          totalCost: dto.totalCost,
          kmPerUnit,
          isAnomalous,
          anomalyReason,
          stationName: dto.stationName || null,
          receiptUrl: dto.receiptUrl || null,
          notes: dto.notes || null,
        },
        include: {
          vehicle: { select: { plate: true, brand: true, model: true } },
          driver: { select: { name: true } },
        },
      });
    });

    return {
      id: created.id,
      tenantId: created.tenantId,
      vehicleId: created.vehicleId,
      vehiclePlate: created.vehicle.plate,
      vehicleLabel: `${created.vehicle.brand} ${created.vehicle.model}`,
      driverId: created.driverId,
      driverName: created.driver?.name ?? null,
      loggedAt: created.loggedAt.toISOString(),
      odometerKm: created.odometerKm,
      previousOdometerKm: created.previousOdometerKm,
      distanceKm: created.distanceKm,
      volumeUnits: created.volumeUnits,
      unitPrice: created.unitPrice,
      totalCost: created.totalCost,
      kmPerUnit: created.kmPerUnit,
      isAnomalous: created.isAnomalous,
      anomalyReason: created.anomalyReason,
      stationName: created.stationName,
      receiptUrl: created.receiptUrl,
      notes: created.notes,
      createdAt: created.createdAt.toISOString(),
    };
  }

  // ---------------- DASHBOARD KPIs ----------------
  async getDashboardKPIs(tenantId: string): Promise<DashboardKPIs> {
    const [vehicles, plans, workOrders, records, fuelLogs] = await Promise.all([
      this.listVehicles(tenantId),
      this.listMaintenancePlans(tenantId),
      this.listWorkOrders(tenantId),
      this.listMaintenanceRecords(tenantId),
      this.listFuelLogs(tenantId),
    ]);

    const cutoff30d = Date.now() - 30 * 86_400_000;
    const recentRecords = records.filter((r) => new Date(r.performedAt).getTime() >= cutoff30d);
    const recentFuel = fuelLogs.filter((f) => new Date(f.loggedAt).getTime() >= cutoff30d);

    const monthlyMaintenanceSpend = Number(recentRecords.reduce((s, r) => s + r.totalCost, 0).toFixed(2));
    const monthlyFuelSpend = Number(recentFuel.reduce((s, f) => s + f.totalCost, 0).toFixed(2));
    const monthlySpendTotal = Number((monthlyMaintenanceSpend + monthlyFuelSpend).toFixed(2));
    const totalDistanceKmMonth = recentFuel.reduce((s, f) => s + f.distanceKm, 0);
    const avgCostPerKm = totalDistanceKmMonth > 0 ? Number((monthlySpendTotal / totalDistanceKmMonth).toFixed(3)) : 0;

    const validEfficiencyLogs = fuelLogs.filter((f) => typeof f.kmPerUnit === 'number' && f.kmPerUnit > 0);
    const avgFleetKmPerUnit = validEfficiencyLogs.length
      ? Number((validEfficiencyLogs.reduce((s, f) => s + (f.kmPerUnit || 0), 0) / validEfficiencyLogs.length).toFixed(2))
      : 0;

    const preventiveCost = Number(
      recentRecords.filter((r) => r.maintenanceType === 'PREVENTIVE').reduce((s, r) => s + r.totalCost, 0).toFixed(2),
    );
    const correctiveCost = Number(
      recentRecords.filter((r) => r.maintenanceType === 'CORRECTIVE').reduce((s, r) => s + r.totalCost, 0).toFixed(2),
    );

    const monthlyCostSeries = [
      { month: 'Mes -2', preventive: 320, corrective: 190, fuel: 410 },
      { month: 'Mes -1', preventive: 245, corrective: 450, fuel: 485 },
      { month: 'Mes Actual', preventive: preventiveCost, corrective: correctiveCost, fuel: monthlyFuelSpend },
    ];

    const vehicleEfficiencyRank = vehicles.map((v) => {
      const vLogs = fuelLogs.filter((f) => f.vehicleId === v.id && typeof f.kmPerUnit === 'number');
      const avg = vLogs.length
        ? Number((vLogs.reduce((s, f) => s + (f.kmPerUnit || 0), 0) / vLogs.length).toFixed(2))
        : v.baselineKmPerUnit;
      const vMaint = recentRecords.filter((r) => r.vehicleId === v.id).reduce((s, r) => s + r.totalCost, 0);
      const vFuel = recentFuel.filter((f) => f.vehicleId === v.id).reduce((s, f) => s + f.totalCost, 0);
      return {
        vehicleId: v.id,
        plate: v.plate,
        label: `${v.brand} ${v.model}`,
        avgKmPerUnit: avg,
        baselineKmPerUnit: v.baselineKmPerUnit,
        monthlyCost: Number((vMaint + vFuel).toFixed(2)),
        anomalies: vLogs.filter((f) => f.isAnomalous).length,
      };
    });

    return {
      monthlySpendTotal,
      monthlyMaintenanceSpend,
      monthlyFuelSpend,
      totalDistanceKmMonth,
      avgCostPerKm,
      vehiclesTotal: vehicles.length,
      vehiclesActive: vehicles.filter((v) => v.status === 'ACTIVE').length,
      vehiclesInShop: vehicles.filter((v) => v.status === 'IN_SHOP').length,
      vehiclesInactive: vehicles.filter((v) => v.status === 'INACTIVE').length,
      pendingMaintenanceRed: plans.filter((p) => p.trafficLight === 'RED').length,
      upcomingMaintenanceYellow: plans.filter((p) => p.trafficLight === 'YELLOW').length,
      healthyMaintenanceGreen: plans.filter((p) => p.trafficLight === 'GREEN').length,
      openWorkOrders: workOrders.filter((w) => w.status === 'PENDING' || w.status === 'IN_PROGRESS').length,
      anomalousFuelLogs: fuelLogs.filter((f) => f.isAnomalous).length,
      avgFleetKmPerUnit,
      monthlyCostSeries,
      vehicleEfficiencyRank,
    };
  }

  // ---------------- DATABASE BACKUP EXPORT ----------------
  async exportBackupData(params: {
    scope: BackupScope;
    tenantId: string | null;
  }): Promise<{
    tenant: Tenant | null;
    data: BackupExportPayload['data'];
  } | null> {
    const isTenantScope = params.scope === 'tenant';
    if (isTenantScope && !params.tenantId) {
      return null;
    }

    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const tenant = isTenantScope
        ? db.tenants.find((t) => t.id === params.tenantId) || null
        : null;
      if (isTenantScope && !tenant) return null;

      const filterByTenant = <T extends { tenantId: string | null }>(items: T[]) =>
        isTenantScope ? items.filter((item) => item.tenantId === params.tenantId) : items;

      const tenants = isTenantScope && tenant ? [tenant] : [...db.tenants];
      const users = filterByTenant(db.users).map(sanitizeUser);
      const vehicles = filterByTenant(db.vehicles);
      const maintenancePlans: BackupMaintenancePlanRecord[] = filterByTenant(db.maintenancePlans).map((p) => ({
        ...p,
      }));
      const workOrders: BackupWorkOrderRecord[] = filterByTenant(db.workOrders).map((w) => ({
        ...w,
      }));
      const spareParts = filterByTenant(db.spareParts);
      const maintenanceRecords: MaintenanceRecord[] = filterByTenant(db.maintenanceRecords).map((r) => ({
        ...r,
      }));
      const fuelLogs: FuelLog[] = filterByTenant(db.fuelLogs).map((f) => ({
        ...f,
      }));

      return {
        tenant,
        data: {
          tenants,
          users,
          vehicles,
          maintenancePlans,
          maintenanceRecords,
          workOrders,
          spareParts,
          fuelLogs,
          auditLogs: [],
        },
      };
    }

    const whereTenant = isTenantScope && params.tenantId ? { tenantId: params.tenantId } : undefined;
    const tenantRows = isTenantScope && params.tenantId
      ? await prisma.tenant.findMany({ where: { id: params.tenantId } })
      : await prisma.tenant.findMany({ orderBy: { createdAt: 'asc' } });

    if (isTenantScope && tenantRows.length === 0) {
      return null;
    }

    const [
      userRows,
      vehicleRows,
      planRows,
      recordRows,
      workOrderRows,
      partRows,
      fuelRows,
      auditRows,
    ] = await Promise.all([
      prisma.user.findMany({
        where: whereTenant,
        select: {
          id: true,
          tenantId: true,
          email: true,
          role: true,
          name: true,
          phone: true,
          licenseNumber: true,
          specialty: true,
          active: true,
          mustChangePassword: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.vehicle.findMany({
        where: whereTenant,
        orderBy: { createdAt: 'asc' },
      }),
      prisma.maintenancePlan.findMany({
        where: whereTenant,
        orderBy: { createdAt: 'asc' },
      }),
      prisma.maintenanceRecord.findMany({
        where: whereTenant,
        orderBy: { performedAt: 'desc' },
      }),
      prisma.workOrder.findMany({
        where: whereTenant,
        orderBy: { createdAt: 'desc' },
      }),
      prisma.sparePart.findMany({
        where: whereTenant,
        orderBy: { createdAt: 'asc' },
      }),
      prisma.fuelLog.findMany({
        where: whereTenant,
        orderBy: { loggedAt: 'desc' },
      }),
      prisma.auditLog.findMany({
        where: whereTenant,
        orderBy: { timestamp: 'desc' },
        take: 2000,
      }),
    ]);

    const tenants = tenantRows.map((row) => this.mapTenantRow(row));
    const tenant = isTenantScope ? tenants[0] ?? null : null;

    const users: SafeUser[] = userRows.map((u) => ({
      id: u.id,
      tenantId: u.tenantId,
      email: u.email,
      role: u.role as Role,
      name: u.name,
      phone: u.phone || undefined,
      licenseNumber: u.licenseNumber || undefined,
      specialty: u.specialty || undefined,
      active: u.active,
      mustChangePassword: u.mustChangePassword,
      createdAt: u.createdAt.toISOString(),
    }));

    const vehicles: Vehicle[] = vehicleRows.map((v) => ({
      id: v.id,
      tenantId: v.tenantId,
      plate: v.plate,
      brand: v.brand,
      model: v.model,
      year: v.year,
      vin: v.vin,
      fuelType: v.fuelType as FuelType,
      currentOdometer: v.currentOdometer,
      baselineKmPerUnit: v.baselineKmPerUnit,
      status: v.status as VehicleStatus,
      assignedDriverId: v.assignedDriverId,
      notes: v.notes,
      createdAt: v.createdAt.toISOString(),
      updatedAt: v.updatedAt.toISOString(),
    }));

    const maintenancePlans: BackupMaintenancePlanRecord[] = planRows.map((p) => ({
      id: p.id,
      tenantId: p.tenantId,
      vehicleId: p.vehicleId,
      name: p.name,
      description: p.description,
      maintenanceType: p.maintenanceType as MaintenanceType,
      intervalKm: p.intervalKm,
      intervalDays: p.intervalDays,
      warningThresholdKm: p.warningThresholdKm,
      warningThresholdDays: p.warningThresholdDays,
      lastPerformedKm: p.lastPerformedKm,
      lastPerformedAt: p.lastPerformedAt.toISOString(),
      nextDueKm: p.nextDueKm,
      nextDueAt: p.nextDueAt ? p.nextDueAt.toISOString() : null,
      notifyDriver: p.notifyDriver,
      notifyAdmin: p.notifyAdmin,
      lastAlertSentAt: p.lastAlertSentAt ? p.lastAlertSentAt.toISOString() : null,
      active: p.active,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    }));

    const maintenanceRecords: MaintenanceRecord[] = recordRows.map((r) => ({
      id: r.id,
      tenantId: r.tenantId,
      vehicleId: r.vehicleId,
      planId: r.planId,
      workOrderId: r.workOrderId,
      maintenanceType: r.maintenanceType as MaintenanceType,
      title: r.title,
      description: r.description,
      performedAt: r.performedAt.toISOString(),
      odometerAtService: r.odometerAtService,
      laborCost: r.laborCost,
      partsCost: r.partsCost,
      totalCost: r.totalCost,
      performedBy: r.performedBy,
      receiptUrl: r.receiptUrl,
      createdAt: r.createdAt.toISOString(),
    }));

    const workOrders: BackupWorkOrderRecord[] = workOrderRows.map((w) => ({
      id: w.id,
      tenantId: w.tenantId,
      code: w.code,
      vehicleId: w.vehicleId,
      reportedById: w.reportedById,
      assignedMechanicId: w.assignedMechanicId,
      externalWorkshop: w.externalWorkshop,
      title: w.title,
      failureDescription: w.failureDescription,
      maintenanceType: w.maintenanceType as MaintenanceType,
      priority: w.priority as WorkOrderPriority,
      status: w.status as WorkOrderStatus,
      odometerAtReport: w.odometerAtReport,
      laborCost: w.laborCost,
      partsCost: w.partsCost,
      totalCost: w.totalCost,
      evidenceUrls: w.evidenceUrls,
      resolutionNotes: w.resolutionNotes,
      startedAt: w.startedAt ? w.startedAt.toISOString() : null,
      completedAt: w.completedAt ? w.completedAt.toISOString() : null,
      createdAt: w.createdAt.toISOString(),
      updatedAt: w.updatedAt.toISOString(),
    }));

    const spareParts: SparePart[] = partRows.map((s) => ({
      id: s.id,
      tenantId: s.tenantId,
      workOrderId: s.workOrderId,
      sku: s.sku,
      name: s.name,
      category: s.category,
      quantity: s.quantity,
      unitCost: s.unitCost,
      totalCost: s.totalCost,
      supplier: s.supplier,
      createdAt: s.createdAt.toISOString(),
    }));

    const fuelLogs: FuelLog[] = fuelRows.map((f) => ({
      id: f.id,
      tenantId: f.tenantId,
      vehicleId: f.vehicleId,
      driverId: f.driverId,
      loggedAt: f.loggedAt.toISOString(),
      odometerKm: f.odometerKm,
      previousOdometerKm: f.previousOdometerKm,
      distanceKm: f.distanceKm,
      volumeUnits: f.volumeUnits,
      unitPrice: f.unitPrice,
      totalCost: f.totalCost,
      kmPerUnit: f.kmPerUnit,
      isAnomalous: f.isAnomalous,
      anomalyReason: f.anomalyReason,
      stationName: f.stationName,
      receiptUrl: f.receiptUrl,
      notes: f.notes,
      createdAt: f.createdAt.toISOString(),
    }));

    const auditLogs: BackupAuditEntry[] = auditRows.map((a) => ({
      id: a.id,
      tenantId: a.tenantId,
      userId: a.userId,
      userEmail: a.userEmail,
      action: a.action,
      entity: a.entity,
      entityId: a.entityId,
      metadata: a.metadata,
      ip: a.ip,
      timestamp: a.timestamp.toISOString(),
    }));

    return {
      tenant,
      data: {
        tenants,
        users,
        vehicles,
        maintenancePlans,
        maintenanceRecords,
        workOrders,
        spareParts,
        fuelLogs,
        auditLogs,
      },
    };
  }

  async restoreBackupData(params: {
    scope: BackupScope;
    targetTenantId: string | null;
    actorRole: Role;
    restoreBranding: boolean;
    backup: BackupDocumentDTO;
  }): Promise<RestoreBackupStats> {
    const stats: RestoreBackupStats = {
      tenantsRestored: 0,
      usersImported: 0,
      vehiclesImported: 0,
      plansImported: 0,
      maintsImported: 0,
      workOrdersImported: 0,
      sparePartsImported: 0,
      fuelLogsImported: 0,
    };

    const parseOptionalDate = (val?: string | null): Date | null => {
      if (!val) return null;
      const dt = new Date(val);
      return Number.isNaN(dt.getTime()) ? null : dt;
    };

    const parseDateOrNow = (val?: string | null): Date => parseOptionalDate(val) ?? new Date();

    const { backup, scope, actorRole, restoreBranding } = params;
    const isGlobalRestore = scope === 'global' && actorRole === 'super_admin';

    if (scope === 'tenant' && !params.targetTenantId) {
      throw new Error('TENANT_REQUIRED');
    }

    if (!isDatabaseConnected()) {
      const db = getMemoryDb();
      const targetIds = new Set<string>();

      if (isGlobalRestore) {
        for (const t of backup.data.tenants) {
          const idx = db.tenants.findIndex((existing) => existing.id === t.id || existing.slug === t.slug);
          const nowIso = new Date().toISOString();
          if (idx >= 0) {
            const cur = db.tenants[idx];
            db.tenants[idx] = {
              ...cur,
              ...(restoreBranding
                ? {
                    brandName: t.brandName ?? cur.brandName,
                    shortName: t.shortName ?? cur.shortName,
                    logoUrl: t.logoUrl !== undefined ? t.logoUrl : cur.logoUrl,
                    faviconUrl: t.faviconUrl !== undefined ? t.faviconUrl : cur.faviconUrl,
                    primaryColor: t.primaryColor ?? cur.primaryColor,
                    secondaryColor: t.secondaryColor ?? cur.secondaryColor,
                    customDomain: t.customDomain !== undefined ? t.customDomain : cur.customDomain,
                  }
                : {}),
              phone: t.phone !== undefined ? (t.phone || undefined) : cur.phone,
              address: t.address !== undefined ? (t.address || undefined) : cur.address,
              timezone: t.timezone ?? cur.timezone,
              currency: t.currency ?? cur.currency,
              distanceUnit: t.distanceUnit ?? cur.distanceUnit,
              volumeUnit: t.volumeUnit ?? cur.volumeUnit,
              plan: t.plan ?? cur.plan,
              status: t.status ?? cur.status,
              maxVehicles: t.maxVehicles ?? cur.maxVehicles,
              maxDrivers: t.maxDrivers ?? cur.maxDrivers,
              updatedAt: nowIso,
            };
            targetIds.add(cur.id);
          } else {
            db.tenants.push({
              id: t.id,
              slug: t.slug,
              brandName: t.brandName || t.shortName || 'FleetCore OS',
              shortName: t.shortName || t.slug.slice(0, 10).toUpperCase(),
              logoUrl: t.logoUrl ?? null,
              faviconUrl: t.faviconUrl ?? null,
              primaryColor: t.primaryColor || '#0f172a',
              secondaryColor: t.secondaryColor || '#2563eb',
              customDomain: t.customDomain ?? null,
              contactEmail: t.contactEmail || '',
              phone: t.phone || undefined,
              address: t.address || undefined,
              timezone: t.timezone || 'America/Bogota',
              currency: t.currency || 'USD',
              distanceUnit: t.distanceUnit || 'km',
              volumeUnit: t.volumeUnit || 'L',
              plan: t.plan || 'pro',
              status: t.status || 'ACTIVE',
              trialEndsAt: t.trialEndsAt || new Date(Date.now() + 14 * 86_400_000).toISOString(),
              maxVehicles: t.maxVehicles ?? 100,
              maxDrivers: t.maxDrivers ?? 50,
              createdAt: nowIso,
              updatedAt: nowIso,
            });
            targetIds.add(t.id);
          }
          stats.tenantsRestored += 1;
        }
      } else if (params.targetTenantId) {
        const idx = db.tenants.findIndex((existing) => existing.id === params.targetTenantId);
        if (idx === -1) throw new Error('TENANT_NOT_FOUND');
        targetIds.add(params.targetTenantId);
        const sourceTenant = backup.tenant ?? backup.data.tenants[0] ?? null;
        if (sourceTenant) {
          const cur = db.tenants[idx];
          db.tenants[idx] = {
            ...cur,
            ...(restoreBranding
              ? {
                  brandName: sourceTenant.brandName ?? cur.brandName,
                  shortName: sourceTenant.shortName ?? cur.shortName,
                  logoUrl: sourceTenant.logoUrl !== undefined ? sourceTenant.logoUrl : cur.logoUrl,
                  faviconUrl: sourceTenant.faviconUrl !== undefined ? sourceTenant.faviconUrl : cur.faviconUrl,
                  primaryColor: sourceTenant.primaryColor ?? cur.primaryColor,
                  secondaryColor: sourceTenant.secondaryColor ?? cur.secondaryColor,
                  customDomain: sourceTenant.customDomain !== undefined ? sourceTenant.customDomain : cur.customDomain,
                }
              : {}),
            phone: sourceTenant.phone !== undefined ? (sourceTenant.phone || undefined) : cur.phone,
            address: sourceTenant.address !== undefined ? (sourceTenant.address || undefined) : cur.address,
            timezone: sourceTenant.timezone ?? cur.timezone,
            currency: sourceTenant.currency ?? cur.currency,
            distanceUnit: sourceTenant.distanceUnit ?? cur.distanceUnit,
            volumeUnit: sourceTenant.volumeUnit ?? cur.volumeUnit,
            updatedAt: new Date().toISOString(),
          };
          stats.tenantsRestored = 1;
        }
      }

      const resolveTenant = (itemTenantId?: string | null): string | null => {
        if (!isGlobalRestore) return params.targetTenantId;
        if (itemTenantId && targetIds.has(itemTenantId)) return itemTenantId;
        return null;
      };

      const userIdMap = new Map<string, string>();
      for (const u of backup.data.users) {
        const mappedTenantId = u.role === 'super_admin' && isGlobalRestore ? null : resolveTenant(u.tenantId);
        if (!isGlobalRestore && u.role === 'super_admin') continue;
        if (!isGlobalRestore && !mappedTenantId) continue;

        const normalizedEmail = u.email.trim().toLowerCase();
        const existingIdx = db.users.findIndex((cur) => cur.email.toLowerCase() === normalizedEmail);
        if (existingIdx >= 0) {
          const existing = db.users[existingIdx];
          if (!isGlobalRestore && existing.tenantId !== mappedTenantId) {
            continue;
          }
          db.users[existingIdx] = {
            ...existing,
            name: u.name,
            role: existing.role === 'super_admin' ? existing.role : u.role,
            phone: u.phone || undefined,
            licenseNumber: u.licenseNumber || undefined,
            specialty: u.specialty || undefined,
            active: u.active,
          };
          userIdMap.set(u.id, existing.id);
          stats.usersImported += 1;
        } else {
          const salt = generatePasswordSalt();
          const randomInitPassword = crypto.randomBytes(24).toString('hex');
          const idTaken = db.users.some((cur) => cur.id === u.id);
          const nextId = idTaken ? `usr-${crypto.randomBytes(6).toString('hex')}` : u.id;
          db.users.push({
            id: nextId,
            tenantId: mappedTenantId,
            email: normalizedEmail,
            role: u.role,
            name: u.name,
            phone: u.phone || undefined,
            licenseNumber: u.licenseNumber || undefined,
            specialty: u.specialty || undefined,
            active: u.active,
            mustChangePassword: true,
            salt,
            passwordHash: hashPassword(randomInitPassword, salt),
            createdAt: new Date().toISOString(),
          });
          userIdMap.set(u.id, nextId);
          stats.usersImported += 1;
        }
      }

      const vehicleIdMap = new Map<string, string>();
      for (const v of backup.data.vehicles) {
        const tenantId = resolveTenant(v.tenantId);
        if (!tenantId) continue;
        const plateUpper = v.plate.trim().toUpperCase();
        const vinUpper = v.vin.trim().toUpperCase();
        const assignedDriverId = v.assignedDriverId ? (userIdMap.get(v.assignedDriverId) ?? null) : null;
        const existingIdx = db.vehicles.findIndex(
          (cur) => cur.tenantId === tenantId && (cur.id === v.id || cur.plate === plateUpper || cur.vin === vinUpper),
        );
        const nowIso = new Date().toISOString();
        if (existingIdx >= 0) {
          const cur = db.vehicles[existingIdx];
          db.vehicles[existingIdx] = {
            ...cur,
            plate: plateUpper,
            brand: v.brand,
            model: v.model,
            year: v.year,
            vin: vinUpper,
            fuelType: v.fuelType,
            currentOdometer: v.currentOdometer,
            baselineKmPerUnit: v.baselineKmPerUnit,
            status: v.status,
            assignedDriverId,
            notes: v.notes ?? null,
            updatedAt: nowIso,
          };
          vehicleIdMap.set(v.id, cur.id);
        } else {
          const idTaken = db.vehicles.some((cur) => cur.id === v.id);
          const nextId = idTaken ? `veh-${crypto.randomBytes(6).toString('hex')}` : v.id;
          db.vehicles.push({
            id: nextId,
            tenantId,
            plate: plateUpper,
            brand: v.brand,
            model: v.model,
            year: v.year,
            vin: vinUpper,
            fuelType: v.fuelType,
            currentOdometer: v.currentOdometer,
            baselineKmPerUnit: v.baselineKmPerUnit,
            status: v.status,
            assignedDriverId,
            assignedDriverName: db.users.find((usr) => usr.id === assignedDriverId)?.name ?? null,
            notes: v.notes ?? null,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
          vehicleIdMap.set(v.id, nextId);
        }
        stats.vehiclesImported += 1;
      }

      const planIdMap = new Map<string, string>();
      for (const p of backup.data.maintenancePlans) {
        const tenantId = resolveTenant(p.tenantId);
        const vehicleId = vehicleIdMap.get(p.vehicleId);
        if (!tenantId || !vehicleId) continue;
        const nowIso = new Date().toISOString();
        const existingIdx = db.maintenancePlans.findIndex((cur) => cur.tenantId === tenantId && cur.id === p.id);
        if (existingIdx >= 0) {
          const cur = db.maintenancePlans[existingIdx];
          db.maintenancePlans[existingIdx] = {
            ...cur,
            vehicleId,
            name: p.name,
            description: p.description ?? null,
            maintenanceType: p.maintenanceType,
            intervalKm: p.intervalKm ?? null,
            intervalDays: p.intervalDays ?? null,
            warningThresholdKm: p.warningThresholdKm,
            warningThresholdDays: p.warningThresholdDays,
            lastPerformedKm: p.lastPerformedKm,
            lastPerformedAt: p.lastPerformedAt || cur.lastPerformedAt,
            nextDueKm: p.nextDueKm ?? null,
            nextDueAt: p.nextDueAt ?? null,
            notifyDriver: p.notifyDriver,
            notifyAdmin: p.notifyAdmin,
            lastAlertSentAt: p.lastAlertSentAt ?? null,
            active: p.active,
            updatedAt: nowIso,
          };
          planIdMap.set(p.id, cur.id);
        } else {
          const idTaken = db.maintenancePlans.some((cur) => cur.id === p.id);
          const nextId = idTaken ? `plan-${crypto.randomBytes(6).toString('hex')}` : p.id;
          db.maintenancePlans.push({
            id: nextId,
            tenantId,
            vehicleId,
            name: p.name,
            description: p.description ?? null,
            maintenanceType: p.maintenanceType,
            intervalKm: p.intervalKm ?? null,
            intervalDays: p.intervalDays ?? null,
            warningThresholdKm: p.warningThresholdKm,
            warningThresholdDays: p.warningThresholdDays,
            lastPerformedKm: p.lastPerformedKm,
            lastPerformedAt: p.lastPerformedAt || nowIso,
            nextDueKm: p.nextDueKm ?? null,
            nextDueAt: p.nextDueAt ?? null,
            notifyDriver: p.notifyDriver,
            notifyAdmin: p.notifyAdmin,
            lastAlertSentAt: p.lastAlertSentAt ?? null,
            active: p.active,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
          planIdMap.set(p.id, nextId);
        }
        stats.plansImported += 1;
      }

      const workOrderIdMap = new Map<string, string>();
      for (const wo of backup.data.workOrders) {
        const tenantId = resolveTenant(wo.tenantId);
        const vehicleId = vehicleIdMap.get(wo.vehicleId);
        if (!tenantId || !vehicleId) continue;
        const reportedById = wo.reportedById ? (userIdMap.get(wo.reportedById) ?? null) : null;
        const assignedMechanicId = wo.assignedMechanicId ? (userIdMap.get(wo.assignedMechanicId) ?? null) : null;
        const nowIso = new Date().toISOString();
        const existingIdx = db.workOrders.findIndex(
          (cur) => cur.tenantId === tenantId && (cur.id === wo.id || cur.code === wo.code),
        );
        if (existingIdx >= 0) {
          const cur = db.workOrders[existingIdx];
          db.workOrders[existingIdx] = {
            ...cur,
            code: wo.code,
            vehicleId,
            reportedById,
            assignedMechanicId,
            externalWorkshop: wo.externalWorkshop ?? null,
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
            resolutionNotes: wo.resolutionNotes ?? null,
            startedAt: wo.startedAt ?? null,
            completedAt: wo.completedAt ?? null,
            updatedAt: nowIso,
          };
          workOrderIdMap.set(wo.id, cur.id);
        } else {
          const idTaken = db.workOrders.some((cur) => cur.id === wo.id);
          const nextId = idTaken ? `wo-${crypto.randomBytes(6).toString('hex')}` : wo.id;
          db.workOrders.push({
            id: nextId,
            tenantId,
            code: wo.code,
            vehicleId,
            reportedById,
            assignedMechanicId,
            externalWorkshop: wo.externalWorkshop ?? null,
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
            resolutionNotes: wo.resolutionNotes ?? null,
            startedAt: wo.startedAt ?? null,
            completedAt: wo.completedAt ?? null,
            createdAt: nowIso,
            updatedAt: nowIso,
          });
          workOrderIdMap.set(wo.id, nextId);
        }
        stats.workOrdersImported += 1;
      }

      for (const sp of backup.data.spareParts) {
        const tenantId = resolveTenant(sp.tenantId);
        const workOrderId = workOrderIdMap.get(sp.workOrderId);
        if (!tenantId || !workOrderId) continue;
        const existingIdx = db.spareParts.findIndex((cur) => cur.tenantId === tenantId && cur.id === sp.id);
        const nowIso = new Date().toISOString();
        if (existingIdx >= 0) {
          db.spareParts[existingIdx] = {
            ...db.spareParts[existingIdx],
            workOrderId,
            sku: sp.sku ?? null,
            name: sp.name,
            category: sp.category,
            quantity: sp.quantity,
            unitCost: sp.unitCost,
            totalCost: sp.totalCost,
            supplier: sp.supplier ?? null,
          };
        } else {
          const idTaken = db.spareParts.some((cur) => cur.id === sp.id);
          db.spareParts.push({
            id: idTaken ? `part-${crypto.randomBytes(6).toString('hex')}` : sp.id,
            tenantId,
            workOrderId,
            sku: sp.sku ?? null,
            name: sp.name,
            category: sp.category,
            quantity: sp.quantity,
            unitCost: sp.unitCost,
            totalCost: sp.totalCost,
            supplier: sp.supplier ?? null,
            createdAt: nowIso,
          });
        }
        stats.sparePartsImported += 1;
      }

      for (const rec of backup.data.maintenanceRecords) {
        const tenantId = resolveTenant(rec.tenantId);
        const vehicleId = vehicleIdMap.get(rec.vehicleId);
        if (!tenantId || !vehicleId) continue;
        const planId = rec.planId ? (planIdMap.get(rec.planId) ?? null) : null;
        const workOrderId = rec.workOrderId ? (workOrderIdMap.get(rec.workOrderId) ?? null) : null;
        const existingIdx = db.maintenanceRecords.findIndex((cur) => cur.tenantId === tenantId && cur.id === rec.id);
        const nowIso = new Date().toISOString();
        if (existingIdx >= 0) {
          db.maintenanceRecords[existingIdx] = {
            ...db.maintenanceRecords[existingIdx],
            vehicleId,
            planId,
            workOrderId,
            maintenanceType: rec.maintenanceType,
            title: rec.title,
            description: rec.description ?? null,
            performedAt: rec.performedAt || nowIso,
            odometerAtService: rec.odometerAtService,
            laborCost: rec.laborCost,
            partsCost: rec.partsCost,
            totalCost: rec.totalCost,
            performedBy: rec.performedBy,
            receiptUrl: rec.receiptUrl ?? null,
          };
        } else {
          const idTaken = db.maintenanceRecords.some((cur) => cur.id === rec.id);
          db.maintenanceRecords.push({
            id: idTaken ? `rec-${crypto.randomBytes(6).toString('hex')}` : rec.id,
            tenantId,
            vehicleId,
            planId,
            workOrderId,
            maintenanceType: rec.maintenanceType,
            title: rec.title,
            description: rec.description ?? null,
            performedAt: rec.performedAt || nowIso,
            odometerAtService: rec.odometerAtService,
            laborCost: rec.laborCost,
            partsCost: rec.partsCost,
            totalCost: rec.totalCost,
            performedBy: rec.performedBy,
            receiptUrl: rec.receiptUrl ?? null,
            createdAt: nowIso,
          });
        }
        stats.maintsImported += 1;
      }

      for (const fl of backup.data.fuelLogs) {
        const tenantId = resolveTenant(fl.tenantId);
        const vehicleId = vehicleIdMap.get(fl.vehicleId);
        if (!tenantId || !vehicleId) continue;
        const driverId = fl.driverId ? (userIdMap.get(fl.driverId) ?? null) : null;
        const existingIdx = db.fuelLogs.findIndex((cur) => cur.tenantId === tenantId && cur.id === fl.id);
        const nowIso = new Date().toISOString();
        if (existingIdx >= 0) {
          db.fuelLogs[existingIdx] = {
            ...db.fuelLogs[existingIdx],
            vehicleId,
            driverId,
            loggedAt: fl.loggedAt || nowIso,
            odometerKm: fl.odometerKm,
            previousOdometerKm: fl.previousOdometerKm ?? null,
            distanceKm: fl.distanceKm,
            volumeUnits: fl.volumeUnits,
            unitPrice: fl.unitPrice,
            totalCost: fl.totalCost,
            kmPerUnit: fl.kmPerUnit ?? null,
            isAnomalous: fl.isAnomalous,
            anomalyReason: fl.anomalyReason ?? null,
            stationName: fl.stationName ?? null,
            receiptUrl: fl.receiptUrl ?? null,
            notes: fl.notes ?? null,
          };
        } else {
          const idTaken = db.fuelLogs.some((cur) => cur.id === fl.id);
          db.fuelLogs.push({
            id: idTaken ? `fuel-${crypto.randomBytes(6).toString('hex')}` : fl.id,
            tenantId,
            vehicleId,
            driverId,
            loggedAt: fl.loggedAt || nowIso,
            odometerKm: fl.odometerKm,
            previousOdometerKm: fl.previousOdometerKm ?? null,
            distanceKm: fl.distanceKm,
            volumeUnits: fl.volumeUnits,
            unitPrice: fl.unitPrice,
            totalCost: fl.totalCost,
            kmPerUnit: fl.kmPerUnit ?? null,
            isAnomalous: fl.isAnomalous,
            anomalyReason: fl.anomalyReason ?? null,
            stationName: fl.stationName ?? null,
            receiptUrl: fl.receiptUrl ?? null,
            notes: fl.notes ?? null,
            createdAt: nowIso,
          });
        }
        stats.fuelLogsImported += 1;
      }

      return stats;
    }

    // ---------------- POSTGRESQL ATOMIC TRANSACTION ----------------
    return prisma.$transaction(
      async (tx) => {
        const tenantIdMap = new Map<string, string>();

        if (isGlobalRestore) {
          for (const t of backup.data.tenants) {
            const existingById = await tx.tenant.findUnique({ where: { id: t.id } });
            const existingBySlug = await tx.tenant.findUnique({ where: { slug: t.slug } });
            const existing = existingById ?? existingBySlug;
            if (existing) {
              await tx.tenant.update({
                where: { id: existing.id },
                data: {
                  ...(restoreBranding
                    ? {
                        brandName: t.brandName ?? existing.brandName,
                        shortName: t.shortName ?? existing.shortName,
                        logoUrl: t.logoUrl !== undefined ? t.logoUrl : existing.logoUrl,
                        faviconUrl: t.faviconUrl !== undefined ? t.faviconUrl : existing.faviconUrl,
                        primaryColor: t.primaryColor ?? existing.primaryColor,
                        secondaryColor: t.secondaryColor ?? existing.secondaryColor,
                        customDomain: t.customDomain !== undefined ? t.customDomain : existing.customDomain,
                      }
                    : {}),
                  ...(t.phone !== undefined ? { phone: t.phone || null } : {}),
                  ...(t.address !== undefined ? { address: t.address || null } : {}),
                  ...(t.timezone ? { timezone: t.timezone } : {}),
                  ...(t.currency ? { currency: t.currency } : {}),
                  ...(t.distanceUnit ? { distanceUnit: t.distanceUnit } : {}),
                  ...(t.volumeUnit ? { volumeUnit: t.volumeUnit } : {}),
                  ...(t.plan ? { plan: t.plan } : {}),
                  ...(t.status ? { status: t.status } : {}),
                  ...(typeof t.maxVehicles === 'number' ? { maxVehicles: t.maxVehicles } : {}),
                  ...(typeof t.maxDrivers === 'number' ? { maxDrivers: t.maxDrivers } : {}),
                },
              });
              tenantIdMap.set(t.id, existing.id);
            } else {
              const created = await tx.tenant.create({
                data: {
                  id: t.id,
                  slug: t.slug,
                  brandName: t.brandName || t.shortName || 'FleetCore OS',
                  shortName: t.shortName || t.slug.slice(0, 10).toUpperCase(),
                  logoUrl: t.logoUrl ?? null,
                  faviconUrl: t.faviconUrl ?? null,
                  primaryColor: t.primaryColor || '#0f172a',
                  secondaryColor: t.secondaryColor || '#2563eb',
                  customDomain: t.customDomain ?? null,
                  contactEmail: t.contactEmail || '',
                  phone: t.phone || null,
                  address: t.address || null,
                  timezone: t.timezone || 'America/Bogota',
                  currency: t.currency || 'USD',
                  distanceUnit: t.distanceUnit || 'km',
                  volumeUnit: t.volumeUnit || 'L',
                  plan: t.plan || 'pro',
                  status: t.status || 'ACTIVE',
                  trialEndsAt: parseOptionalDate(t.trialEndsAt) ?? new Date(Date.now() + 14 * 86_400_000),
                  maxVehicles: t.maxVehicles ?? 100,
                  maxDrivers: t.maxDrivers ?? 50,
                },
              });
              tenantIdMap.set(t.id, created.id);
            }
            stats.tenantsRestored += 1;
          }
        } else if (params.targetTenantId) {
          const targetRow = await tx.tenant.findUnique({ where: { id: params.targetTenantId } });
          if (!targetRow) throw new Error('TENANT_NOT_FOUND');

          const sourceTenant = backup.tenant ?? backup.data.tenants[0] ?? null;
          if (sourceTenant) {
            tenantIdMap.set(sourceTenant.id, targetRow.id);
            await tx.tenant.update({
              where: { id: targetRow.id },
              data: {
                ...(restoreBranding
                  ? {
                      brandName: sourceTenant.brandName ?? targetRow.brandName,
                      shortName: sourceTenant.shortName ?? targetRow.shortName,
                      logoUrl: sourceTenant.logoUrl !== undefined ? sourceTenant.logoUrl : targetRow.logoUrl,
                      faviconUrl: sourceTenant.faviconUrl !== undefined ? sourceTenant.faviconUrl : targetRow.faviconUrl,
                      primaryColor: sourceTenant.primaryColor ?? targetRow.primaryColor,
                      secondaryColor: sourceTenant.secondaryColor ?? targetRow.secondaryColor,
                      customDomain:
                        sourceTenant.customDomain !== undefined ? sourceTenant.customDomain : targetRow.customDomain,
                    }
                  : {}),
                ...(sourceTenant.phone !== undefined ? { phone: sourceTenant.phone || null } : {}),
                ...(sourceTenant.address !== undefined ? { address: sourceTenant.address || null } : {}),
                ...(sourceTenant.timezone ? { timezone: sourceTenant.timezone } : {}),
                ...(sourceTenant.currency ? { currency: sourceTenant.currency } : {}),
                ...(sourceTenant.distanceUnit ? { distanceUnit: sourceTenant.distanceUnit } : {}),
                ...(sourceTenant.volumeUnit ? { volumeUnit: sourceTenant.volumeUnit } : {}),
                // Solo super_admin puede restaurar plan, límites o estado comercial
                ...(actorRole === 'super_admin'
                  ? {
                      ...(sourceTenant.plan ? { plan: sourceTenant.plan } : {}),
                      ...(sourceTenant.status ? { status: sourceTenant.status } : {}),
                      ...(typeof sourceTenant.maxVehicles === 'number'
                        ? { maxVehicles: sourceTenant.maxVehicles }
                        : {}),
                      ...(typeof sourceTenant.maxDrivers === 'number'
                        ? { maxDrivers: sourceTenant.maxDrivers }
                        : {}),
                    }
                  : {}),
              },
            });
            stats.tenantsRestored = 1;
          }
        }

        const resolveTargetTenantId = (itemTenantId?: string | null): string | null => {
          if (!isGlobalRestore) return params.targetTenantId;
          if (!itemTenantId) return null;
          return tenantIdMap.get(itemTenantId) ?? null;
        };

        // 1. Users (excluyendo elevación a super_admin en restores de tenant y protegiendo contraseñas activas)
        const userIdMap = new Map<string, string>();
        for (const u of backup.data.users) {
          if (!isGlobalRestore && u.role === 'super_admin') continue;
          const resolvedTenantId = u.role === 'super_admin' && isGlobalRestore ? null : resolveTargetTenantId(u.tenantId);
          if (!isGlobalRestore && !resolvedTenantId) continue;

          const normalizedEmail = u.email.trim().toLowerCase();
          const existingByEmail = await tx.user.findFirst({
            where: { email: { equals: normalizedEmail, mode: 'insensitive' } },
          });

          if (existingByEmail) {
            if (!isGlobalRestore && existingByEmail.tenantId !== resolvedTenantId) {
              continue;
            }
            await tx.user.update({
              where: { id: existingByEmail.id },
              data: {
                name: u.name,
                role: existingByEmail.role === 'super_admin' ? existingByEmail.role : u.role,
                phone: u.phone || null,
                licenseNumber: u.licenseNumber || null,
                specialty: u.specialty || null,
                active: u.active,
              },
            });
            userIdMap.set(u.id, existingByEmail.id);
            stats.usersImported += 1;
            continue;
          }

          const existingById = await tx.user.findUnique({ where: { id: u.id }, select: { id: true } });
          const targetUserId = existingById ? `usr-${crypto.randomBytes(6).toString('hex')}` : u.id;
          const salt = generatePasswordSalt();
          const randomInitPassword = crypto.randomBytes(24).toString('hex');

          const created = await tx.user.create({
            data: {
              id: targetUserId,
              tenantId: resolvedTenantId,
              email: normalizedEmail,
              passwordHash: hashPassword(randomInitPassword, salt),
              salt,
              mustChangePassword: true,
              role: u.role,
              name: u.name,
              phone: u.phone || null,
              licenseNumber: u.licenseNumber || null,
              specialty: u.specialty || null,
              active: u.active,
            },
          });
          userIdMap.set(u.id, created.id);
          stats.usersImported += 1;
        }

        // 2. Vehicles (con remapeo seguro de IDs si otro tenant ya usa ese ID)
        const vehicleIdMap = new Map<string, string>();
        for (const v of backup.data.vehicles) {
          const tenantId = resolveTargetTenantId(v.tenantId);
          if (!tenantId) continue;

          const plateUpper = v.plate.trim().toUpperCase();
          const vinUpper = v.vin.trim().toUpperCase();
          const assignedDriverId = v.assignedDriverId ? (userIdMap.get(v.assignedDriverId) ?? null) : null;

          const existingById = await tx.vehicle.findUnique({ where: { id: v.id } });
          const existingByUnique = await tx.vehicle.findFirst({
            where: {
              tenantId,
              OR: [{ plate: plateUpper }, { vin: vinUpper }],
            },
          });

          const sameTenantMatch =
            existingByUnique ?? (existingById && existingById.tenantId === tenantId ? existingById : null);

          if (sameTenantMatch) {
            const updated = await tx.vehicle.update({
              where: { id: sameTenantMatch.id },
              data: {
                plate: plateUpper,
                brand: v.brand,
                model: v.model,
                year: v.year,
                vin: vinUpper,
                fuelType: v.fuelType,
                currentOdometer: v.currentOdometer,
                baselineKmPerUnit: v.baselineKmPerUnit,
                status: v.status,
                assignedDriverId,
                notes: v.notes ?? null,
              },
            });
            vehicleIdMap.set(v.id, updated.id);
          } else {
            const nextVehicleId = existingById ? `veh-${crypto.randomBytes(6).toString('hex')}` : v.id;
            const created = await tx.vehicle.create({
              data: {
                id: nextVehicleId,
                tenantId,
                plate: plateUpper,
                brand: v.brand,
                model: v.model,
                year: v.year,
                vin: vinUpper,
                fuelType: v.fuelType,
                currentOdometer: v.currentOdometer,
                baselineKmPerUnit: v.baselineKmPerUnit,
                status: v.status,
                assignedDriverId,
                notes: v.notes ?? null,
              },
            });
            vehicleIdMap.set(v.id, created.id);
          }
          stats.vehiclesImported += 1;
        }

        // 3. Maintenance Plans
        const planIdMap = new Map<string, string>();
        for (const p of backup.data.maintenancePlans) {
          const tenantId = resolveTargetTenantId(p.tenantId);
          const vehicleId = vehicleIdMap.get(p.vehicleId);
          if (!tenantId || !vehicleId) continue;

          const existingById = await tx.maintenancePlan.findUnique({ where: { id: p.id } });
          if (existingById && existingById.tenantId === tenantId) {
            const updated = await tx.maintenancePlan.update({
              where: { id: existingById.id },
              data: {
                vehicleId,
                name: p.name,
                description: p.description ?? null,
                maintenanceType: p.maintenanceType,
                intervalKm: p.intervalKm ?? null,
                intervalDays: p.intervalDays ?? null,
                warningThresholdKm: p.warningThresholdKm,
                warningThresholdDays: p.warningThresholdDays,
                lastPerformedKm: p.lastPerformedKm,
                lastPerformedAt: parseDateOrNow(p.lastPerformedAt),
                nextDueKm: p.nextDueKm ?? null,
                nextDueAt: parseOptionalDate(p.nextDueAt),
                notifyDriver: p.notifyDriver,
                notifyAdmin: p.notifyAdmin,
                lastAlertSentAt: parseOptionalDate(p.lastAlertSentAt),
                active: p.active,
              },
            });
            planIdMap.set(p.id, updated.id);
          } else {
            const nextPlanId = existingById ? `plan-${crypto.randomBytes(6).toString('hex')}` : p.id;
            const created = await tx.maintenancePlan.create({
              data: {
                id: nextPlanId,
                tenantId,
                vehicleId,
                name: p.name,
                description: p.description ?? null,
                maintenanceType: p.maintenanceType,
                intervalKm: p.intervalKm ?? null,
                intervalDays: p.intervalDays ?? null,
                warningThresholdKm: p.warningThresholdKm,
                warningThresholdDays: p.warningThresholdDays,
                lastPerformedKm: p.lastPerformedKm,
                lastPerformedAt: parseDateOrNow(p.lastPerformedAt),
                nextDueKm: p.nextDueKm ?? null,
                nextDueAt: parseOptionalDate(p.nextDueAt),
                notifyDriver: p.notifyDriver,
                notifyAdmin: p.notifyAdmin,
                lastAlertSentAt: parseOptionalDate(p.lastAlertSentAt),
                active: p.active,
              },
            });
            planIdMap.set(p.id, created.id);
          }
          stats.plansImported += 1;
        }

        // 4. Work Orders
        const workOrderIdMap = new Map<string, string>();
        for (const wo of backup.data.workOrders) {
          const tenantId = resolveTargetTenantId(wo.tenantId);
          const vehicleId = vehicleIdMap.get(wo.vehicleId);
          if (!tenantId || !vehicleId) continue;

          const reportedById = wo.reportedById ? (userIdMap.get(wo.reportedById) ?? null) : null;
          const assignedMechanicId = wo.assignedMechanicId ? (userIdMap.get(wo.assignedMechanicId) ?? null) : null;

          const existingById = await tx.workOrder.findUnique({ where: { id: wo.id } });
          const existingByCode = await tx.workOrder.findUnique({
            where: { tenantId_code: { tenantId, code: wo.code } },
          });
          const sameTenantMatch =
            existingByCode ?? (existingById && existingById.tenantId === tenantId ? existingById : null);

          if (sameTenantMatch) {
            const updated = await tx.workOrder.update({
              where: { id: sameTenantMatch.id },
              data: {
                code: wo.code,
                vehicleId,
                reportedById,
                assignedMechanicId,
                externalWorkshop: wo.externalWorkshop ?? null,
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
                resolutionNotes: wo.resolutionNotes ?? null,
                startedAt: parseOptionalDate(wo.startedAt),
                completedAt: parseOptionalDate(wo.completedAt),
              },
            });
            workOrderIdMap.set(wo.id, updated.id);
          } else {
            const nextWorkOrderId = existingById ? `wo-${crypto.randomBytes(6).toString('hex')}` : wo.id;
            const created = await tx.workOrder.create({
              data: {
                id: nextWorkOrderId,
                tenantId,
                code: wo.code,
                vehicleId,
                reportedById,
                assignedMechanicId,
                externalWorkshop: wo.externalWorkshop ?? null,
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
                resolutionNotes: wo.resolutionNotes ?? null,
                startedAt: parseOptionalDate(wo.startedAt),
                completedAt: parseOptionalDate(wo.completedAt),
              },
            });
            workOrderIdMap.set(wo.id, created.id);
          }
          stats.workOrdersImported += 1;
        }

        // 5. Spare Parts
        for (const sp of backup.data.spareParts) {
          const tenantId = resolveTargetTenantId(sp.tenantId);
          const workOrderId = workOrderIdMap.get(sp.workOrderId);
          if (!tenantId || !workOrderId) continue;

          const existingById = await tx.sparePart.findUnique({ where: { id: sp.id } });
          if (existingById && existingById.tenantId === tenantId) {
            await tx.sparePart.update({
              where: { id: existingById.id },
              data: {
                workOrderId,
                sku: sp.sku ?? null,
                name: sp.name,
                category: sp.category,
                quantity: sp.quantity,
                unitCost: sp.unitCost,
                totalCost: sp.totalCost,
                supplier: sp.supplier ?? null,
              },
            });
          } else {
            const nextPartId = existingById ? `part-${crypto.randomBytes(6).toString('hex')}` : sp.id;
            await tx.sparePart.create({
              data: {
                id: nextPartId,
                tenantId,
                workOrderId,
                sku: sp.sku ?? null,
                name: sp.name,
                category: sp.category,
                quantity: sp.quantity,
                unitCost: sp.unitCost,
                totalCost: sp.totalCost,
                supplier: sp.supplier ?? null,
              },
            });
          }
          stats.sparePartsImported += 1;
        }

        // 6. Maintenance Records
        for (const rec of backup.data.maintenanceRecords) {
          const tenantId = resolveTargetTenantId(rec.tenantId);
          const vehicleId = vehicleIdMap.get(rec.vehicleId);
          if (!tenantId || !vehicleId) continue;

          const planId = rec.planId ? (planIdMap.get(rec.planId) ?? null) : null;
          const workOrderId = rec.workOrderId ? (workOrderIdMap.get(rec.workOrderId) ?? null) : null;

          const existingById = await tx.maintenanceRecord.findUnique({ where: { id: rec.id } });
          if (existingById && existingById.tenantId === tenantId) {
            await tx.maintenanceRecord.update({
              where: { id: existingById.id },
              data: {
                vehicleId,
                planId,
                workOrderId,
                maintenanceType: rec.maintenanceType,
                title: rec.title,
                description: rec.description ?? null,
                performedAt: parseDateOrNow(rec.performedAt),
                odometerAtService: rec.odometerAtService,
                laborCost: rec.laborCost,
                partsCost: rec.partsCost,
                totalCost: rec.totalCost,
                performedBy: rec.performedBy,
                receiptUrl: rec.receiptUrl ?? null,
              },
            });
          } else {
            const nextRecId = existingById ? `rec-${crypto.randomBytes(6).toString('hex')}` : rec.id;
            await tx.maintenanceRecord.create({
              data: {
                id: nextRecId,
                tenantId,
                vehicleId,
                planId,
                workOrderId,
                maintenanceType: rec.maintenanceType,
                title: rec.title,
                description: rec.description ?? null,
                performedAt: parseDateOrNow(rec.performedAt),
                odometerAtService: rec.odometerAtService,
                laborCost: rec.laborCost,
                partsCost: rec.partsCost,
                totalCost: rec.totalCost,
                performedBy: rec.performedBy,
                receiptUrl: rec.receiptUrl ?? null,
              },
            });
          }
          stats.maintsImported += 1;
        }

        // 7. Fuel Logs
        for (const fl of backup.data.fuelLogs) {
          const tenantId = resolveTargetTenantId(fl.tenantId);
          const vehicleId = vehicleIdMap.get(fl.vehicleId);
          if (!tenantId || !vehicleId) continue;

          const driverId = fl.driverId ? (userIdMap.get(fl.driverId) ?? null) : null;
          const existingById = await tx.fuelLog.findUnique({ where: { id: fl.id } });
          if (existingById && existingById.tenantId === tenantId) {
            await tx.fuelLog.update({
              where: { id: existingById.id },
              data: {
                vehicleId,
                driverId,
                loggedAt: parseDateOrNow(fl.loggedAt),
                odometerKm: fl.odometerKm,
                previousOdometerKm: fl.previousOdometerKm ?? null,
                distanceKm: fl.distanceKm,
                volumeUnits: fl.volumeUnits,
                unitPrice: fl.unitPrice,
                totalCost: fl.totalCost,
                kmPerUnit: fl.kmPerUnit ?? null,
                isAnomalous: fl.isAnomalous,
                anomalyReason: fl.anomalyReason ?? null,
                stationName: fl.stationName ?? null,
                receiptUrl: fl.receiptUrl ?? null,
                notes: fl.notes ?? null,
              },
            });
          } else {
            const nextFuelId = existingById ? `fuel-${crypto.randomBytes(6).toString('hex')}` : fl.id;
            await tx.fuelLog.create({
              data: {
                id: nextFuelId,
                tenantId,
                vehicleId,
                driverId,
                loggedAt: parseDateOrNow(fl.loggedAt),
                odometerKm: fl.odometerKm,
                previousOdometerKm: fl.previousOdometerKm ?? null,
                distanceKm: fl.distanceKm,
                volumeUnits: fl.volumeUnits,
                unitPrice: fl.unitPrice,
                totalCost: fl.totalCost,
                kmPerUnit: fl.kmPerUnit ?? null,
                isAnomalous: fl.isAnomalous,
                anomalyReason: fl.anomalyReason ?? null,
                stationName: fl.stationName ?? null,
                receiptUrl: fl.receiptUrl ?? null,
                notes: fl.notes ?? null,
              },
            });
          }
          stats.fuelLogsImported += 1;
        }

        return stats;
      },
      { maxWait: 10_000, timeout: 60_000 },
    );
  }
}

export const fleetRepo = new FleetRepository();
