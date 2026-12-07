import { fleetRepo } from '../repositories/fleet.repository.ts';
import type { BackupExportPayload, BackupScope, RestoreBackupResult } from '../../types/fleet.ts';
import type { RestoreBackupRequestDTO } from '../schemas/backup.schema.ts';
import type { StoredUserRecord } from './auth.service.ts';

function sanitizeFileSlug(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'tenant'
  );
}

export async function generateBackupExport(params: {
  actor: StoredUserRecord;
  requestedTenantId?: string;
  requestedScope?: BackupScope;
}): Promise<{
  filename: string;
  payload: BackupExportPayload;
}> {
  const { actor, requestedTenantId, requestedScope } = params;

  let scope: BackupScope;
  let targetTenantId: string | null = null;

  if (actor.role === 'super_admin') {
    if (requestedTenantId && requestedScope !== 'global') {
      scope = 'tenant';
      targetTenantId = requestedTenantId;
    } else if (requestedScope === 'tenant' && actor.tenantId) {
      scope = 'tenant';
      targetTenantId = actor.tenantId;
    } else {
      scope = 'global';
      targetTenantId = null;
    }
  } else if (actor.role === 'tenant_admin') {
    if (!actor.tenantId) {
      throw new Error('TENANT_REQUIRED');
    }
    if (requestedScope === 'global') {
      throw new Error('FORBIDDEN_GLOBAL_SCOPE');
    }
    if (requestedTenantId && requestedTenantId !== actor.tenantId) {
      throw new Error('FORBIDDEN_TENANT_SCOPE');
    }
    scope = 'tenant';
    targetTenantId = actor.tenantId;
  } else {
    throw new Error('FORBIDDEN_ROLE');
  }

  const exported = await fleetRepo.exportBackupData({
    scope,
    tenantId: targetTenantId,
  });

  if (!exported) {
    throw new Error('TENANT_NOT_FOUND');
  }

  const exportedAt = new Date().toISOString();
  const datePart = exportedAt.slice(0, 10);
  const slugPart =
    scope === 'global'
      ? 'global'
      : sanitizeFileSlug(exported.tenant?.slug || targetTenantId || 'tenant');

  const filename = `fleetcore-backup-${slugPart}-${datePart}.json`;

  const payload: BackupExportPayload = {
    format: 'fleetcore-os-backup',
    schemaVersion: '1.0.0',
    exportedAt,
    scope,
    exportedBy: {
      id: actor.id,
      email: actor.email,
      role: actor.role,
    },
    tenant: exported.tenant,
    summary: {
      tenants: exported.data.tenants.length,
      users: exported.data.users.length,
      vehicles: exported.data.vehicles.length,
      maintenancePlans: exported.data.maintenancePlans.length,
      maintenanceRecords: exported.data.maintenanceRecords.length,
      workOrders: exported.data.workOrders.length,
      spareParts: exported.data.spareParts.length,
      fuelLogs: exported.data.fuelLogs.length,
      auditLogs: exported.data.auditLogs.length,
    },
    data: exported.data,
  };

  return { filename, payload };
}

export async function restoreBackupFromPayload(params: {
  actor: StoredUserRecord;
  payload: RestoreBackupRequestDTO;
  queryTenantId?: string;
}): Promise<RestoreBackupResult> {
  const { actor, payload, queryTenantId } = params;
  const { backup, targetTenantId: bodyTargetTenantId, restoreBranding } = payload;

  let scope: BackupScope;
  let targetTenantId: string | null = null;

  if (actor.role === 'tenant_admin') {
    if (!actor.tenantId) {
      throw new Error('TENANT_REQUIRED');
    }
    if (backup.scope === 'global') {
      throw new Error('FORBIDDEN_GLOBAL_SCOPE');
    }
    if (
      (bodyTargetTenantId && bodyTargetTenantId !== actor.tenantId) ||
      (queryTenantId && queryTenantId !== actor.tenantId)
    ) {
      throw new Error('FORBIDDEN_TENANT_SCOPE');
    }
    if (backup.tenant?.id && backup.tenant.id !== actor.tenantId) {
      throw new Error('TENANT_MISMATCH');
    }
    if (
      backup.data.tenants.length > 1 ||
      (backup.data.tenants.length === 1 && backup.data.tenants[0].id !== actor.tenantId)
    ) {
      throw new Error('TENANT_MISMATCH');
    }

    scope = 'tenant';
    targetTenantId = actor.tenantId;
  } else if (actor.role === 'super_admin') {
    const resolvedTarget =
      bodyTargetTenantId ||
      queryTenantId ||
      (backup.scope === 'tenant'
        ? backup.tenant?.id || backup.data.tenants[0]?.id || null
        : null);

    if (resolvedTarget) {
      scope = 'tenant';
      targetTenantId = resolvedTarget;
    } else if (backup.scope === 'global') {
      scope = 'global';
      targetTenantId = null;
    } else {
      throw new Error('TENANT_REQUIRED');
    }
  } else {
    throw new Error('FORBIDDEN_ROLE');
  }

  const stats = await fleetRepo.restoreBackupData({
    scope,
    targetTenantId,
    actorRole: actor.role,
    restoreBranding: restoreBranding ?? true,
    backup,
  });

  return {
    scope,
    tenantId: targetTenantId,
    restoredAt: new Date().toISOString(),
    stats,
  };
}
