import { create } from 'zustand';
import type {
  DashboardKPIs,
  FuelLog,
  FuelType,
  MaintenancePlanWithStatus,
  MaintenanceRecord,
  MaintenanceType,
  RestoreBackupResult,
  Role,
  SafeUser,
  Tenant,
  TenantStatus,
  Vehicle,
  VehicleStatus,
  WorkOrder,
  WorkOrderPriority,
  WorkOrderStatus,
} from '../types/fleet';

export interface TenantWithCounts extends Tenant {
  vehiclesCount: number;
  driversCount: number;
  usersCount: number;
  primaryAdmin?: {
    id: string;
    name: string;
    email: string;
    phone?: string;
  } | null;
}

export interface CreateTenantBySuperAdminPayload {
  name: string;
  slug: string;
  plan: 'BASIC' | 'PRO' | 'ENTERPRISE';
  status: 'ACTIVE' | 'TRIAL' | 'SUSPENDED';
  maxVehicles: number;
  maxDrivers: number;
  primaryColor?: string;
  secondaryColor?: string;
  logoDataUrl?: string;
  adminName: string;
  adminEmail: string;
  adminPassword: string;
  phone?: string;
  trialDays?: number;
}

export interface UpdateTenantBySuperAdminPatch {
  status?: TenantStatus;
  extendTrialDays?: number;
  plan?: string;
  maxVehicles?: number;
  maxDrivers?: number;
  brandName?: string;
}

interface ApiEnvelope<T> {
  success: boolean;
  message?: string;
  data?: T;
}

interface FleetState {
  accessToken: string | null;
  user: SafeUser | null;
  tenant: Tenant | null;
  impersonatorSession: { accessToken: string; user: SafeUser } | null;
  authError: string | null;
  loadingAuth: boolean;

  vehicles: Vehicle[];
  maintenancePlans: MaintenancePlanWithStatus[];
  maintenanceRecords: MaintenanceRecord[];
  workOrders: WorkOrder[];
  fuelLogs: FuelLog[];
  teamUsers: SafeUser[];
  dashboard: DashboardKPIs | null;
  platformTenants: TenantWithCounts[];
  loadingData: boolean;

  login: (email: string, password: string) => Promise<boolean>;
  onboardTrial: (payload: {
    brandName: string;
    slug: string;
    adminName: string;
    contactEmail: string;
    adminPassword: string;
    plan: 'starter' | 'pro' | 'enterprise';
  }) => Promise<boolean>;
  logout: () => void;
  clearAuthError: () => void;

  apiRequest: <T>(path: string, init?: RequestInit) => Promise<T>;
  refreshWorkspaceData: () => Promise<void>;
  fetchTenants: () => Promise<void>;
  refreshPlatformTenants: () => Promise<void>;
  createTenant: (
    payload: CreateTenantBySuperAdminPayload,
  ) => Promise<{ tenant: Tenant; adminUser: SafeUser }>;
  updateTenantStatus: (tenantId: string, patch: UpdateTenantBySuperAdminPatch) => Promise<Tenant>;
  updateTenantGovernance: (tenantId: string, patch: UpdateTenantBySuperAdminPatch) => Promise<void>;
  impersonateTenantAdmin: (tenantId: string) => Promise<void>;
  exitImpersonation: () => Promise<void>;
  setTenant: (tenant: Tenant | null) => void;
  updateTenantBranding: (payload: {
    targetTenantId?: string;
    brandName?: string;
    primaryColor?: string;
    secondaryColor?: string;
    customDomain?: string | null;
    logoDataUrl?: string;
    faviconDataUrl?: string;
    removeLogo?: boolean;
    removeFavicon?: boolean;
  }) => Promise<Tenant>;
  downloadDatabaseBackup: (opts?: {
    tenantId?: string;
    scope?: 'tenant' | 'global';
  }) => Promise<{ filename: string; sizeBytes: number }>;
  restoreDatabaseBackup: (payload: {
    backup: unknown;
    targetTenantId?: string;
    restoreBranding?: boolean;
  }) => Promise<RestoreBackupResult>;
  resetUserPassword: (userId: string) => Promise<{
    userId: string;
    email: string;
    temporaryPassword: string;
    mustChangePassword: boolean;
  }>;
  changeMyPassword: (payload: { currentPassword: string; newPassword: string }) => Promise<SafeUser>;
  updateVehicle: (
    vehicleId: string,
    payload: Partial<{
      plate: string;
      brand: string;
      model: string;
      year: number;
      vin: string;
      fuelType: FuelType;
      currentOdometer: number;
      baselineKmPerUnit: number;
      status: VehicleStatus;
      assignedDriverId: string | null;
      notes: string | null;
    }>,
  ) => Promise<Vehicle>;
  deleteVehicle: (vehicleId: string) => Promise<void>;
  updateWorkOrder: (
    workOrderId: string,
    payload: Partial<{
      vehicleId: string;
      title: string;
      failureDescription: string;
      maintenanceType: MaintenanceType;
      priority: WorkOrderPriority;
      status: WorkOrderStatus;
      odometerAtReport: number;
      assignedMechanicId: string | null;
      externalWorkshop: string | null;
      laborCost: number;
      resolutionNotes: string | null;
      evidenceUrls: string[];
    }>,
  ) => Promise<WorkOrder>;
  deleteWorkOrder: (workOrderId: string) => Promise<void>;
  updateSparePart: (
    workOrderId: string,
    partId: string,
    payload: Partial<{
      sku: string | null;
      name: string;
      category: string;
      quantity: number;
      unitCost: number;
      supplier: string | null;
    }>,
  ) => Promise<WorkOrder>;
  deleteSparePart: (workOrderId: string, partId: string) => Promise<WorkOrder>;
  updateTeamUser: (
    userId: string,
    payload: Partial<{
      name: string;
      email: string;
      role: Exclude<Role, 'super_admin'>;
      phone: string | null;
      licenseNumber: string | null;
      specialty: string | null;
      active: boolean;
    }>,
  ) => Promise<SafeUser>;
  deleteTeamUser: (userId: string) => Promise<void>;
}

export const useFleetStore = create<FleetState>((set, get) => ({
  accessToken: null,
  user: null,
  tenant: null,
  impersonatorSession: null,
  authError: null,
  loadingAuth: false,

  vehicles: [],
  maintenancePlans: [],
  maintenanceRecords: [],
  workOrders: [],
  fuelLogs: [],
  teamUsers: [],
  dashboard: null,
  platformTenants: [],
  loadingData: false,

  clearAuthError: () => set({ authError: null }),

  apiRequest: async <T,>(path: string, init?: RequestInit): Promise<T> => {
    const token = get().accessToken;
    const headers = new Headers(init?.headers || {});
    if (!headers.has('Content-Type') && init?.body && !(init.body instanceof FormData)) {
      headers.set('Content-Type', 'application/json');
    }
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    const res = await fetch(path, { ...init, headers });
    const json = (await res.json().catch(() => ({}))) as ApiEnvelope<T>;
    if (!res.ok || !json.success) {
      throw new Error(json.message || `Error HTTP ${res.status}`);
    }
    return json.data as T;
  },

  login: async (email, password) => {
    set({ loadingAuth: true, authError: null });
    try {
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = (await res.json()) as ApiEnvelope<{ accessToken: string; user: SafeUser; tenant: Tenant | null }>;
      if (!res.ok || !json.success || !json.data) {
        set({ loadingAuth: false, authError: json.message || 'No se pudo iniciar sesión.' });
        return false;
      }

      set({
        accessToken: json.data.accessToken,
        user: json.data.user,
        tenant: json.data.tenant,
        impersonatorSession: null,
        loadingAuth: false,
        authError: null,
      });

      if (!json.data.user.mustChangePassword) {
        try {
          if (json.data.user.role === 'super_admin') {
            await get().fetchTenants();
          } else {
            await get().refreshWorkspaceData();
          }
        } catch (hydrateErr) {
          console.warn('[FleetCore] Error cargando datos iniciales tras login:', hydrateErr);
        }
      }
      return true;
    } catch (err) {
      set({
        loadingAuth: false,
        authError: err instanceof Error ? err.message : 'Error de red al autenticar.',
      });
      return false;
    }
  },

  onboardTrial: async (payload) => {
    set({ loadingAuth: true, authError: null });
    try {
      const res = await fetch('/api/auth/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as ApiEnvelope<{ accessToken: string; user: SafeUser; tenant: Tenant }>;
      if (!res.ok || !json.success || !json.data) {
        set({ loadingAuth: false, authError: json.message || 'No se pudo crear la empresa.' });
        return false;
      }

      set({
        accessToken: json.data.accessToken,
        user: json.data.user,
        tenant: json.data.tenant,
        impersonatorSession: null,
        loadingAuth: false,
        authError: null,
      });
      await get().refreshWorkspaceData();
      return true;
    } catch (err) {
      set({
        loadingAuth: false,
        authError: err instanceof Error ? err.message : 'Error creando cuenta.',
      });
      return false;
    }
  },

  logout: () => {
    set({
      accessToken: null,
      user: null,
      tenant: null,
      impersonatorSession: null,
      authError: null,
      vehicles: [],
      maintenancePlans: [],
      maintenanceRecords: [],
      workOrders: [],
      fuelLogs: [],
      teamUsers: [],
      dashboard: null,
      platformTenants: [],
    });
  },

  refreshWorkspaceData: async () => {
    const { user, apiRequest } = get();
    if (!user || user.role === 'super_admin') return;
    set({ loadingData: true });
    try {
      const requests: Array<Promise<void>> = [
        apiRequest<Vehicle[]>('/api/vehicles').then((vehicles) => set({ vehicles })),
        apiRequest<MaintenancePlanWithStatus[]>('/api/maintenance/plans').then((maintenancePlans) =>
          set({ maintenancePlans }),
        ),
        apiRequest<WorkOrder[]>('/api/work-orders').then((workOrders) => set({ workOrders })),
        apiRequest<FuelLog[]>('/api/fuel').then((fuelLogs) => set({ fuelLogs })),
      ];

      if (user.role === 'tenant_admin' || user.role === 'mechanic') {
        requests.push(
          apiRequest<DashboardKPIs>('/api/dashboard').then((dashboard) => set({ dashboard })),
          apiRequest<MaintenanceRecord[]>('/api/maintenance/records').then((maintenanceRecords) =>
            set({ maintenanceRecords }),
          ),
          apiRequest<SafeUser[]>('/api/users').then((teamUsers) => set({ teamUsers })),
        );
      }

      await Promise.all(requests);
    } finally {
      set({ loadingData: false });
    }
  },

  fetchTenants: async () => {
    const { user, apiRequest } = get();
    if (!user || user.role !== 'super_admin') return;
    set({ loadingData: true });
    try {
      const platformTenants = await apiRequest<TenantWithCounts[]>('/api/superadmin/tenants');
      set({ platformTenants });
    } finally {
      set({ loadingData: false });
    }
  },

  refreshPlatformTenants: async () => {
    await get().fetchTenants();
  },

  createTenant: async (payload) => {
    const created = await get().apiRequest<{ tenant: Tenant; adminUser: SafeUser }>('/api/superadmin/tenants', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await get().fetchTenants();
    return created;
  },

  updateTenantStatus: async (tenantId, patch) => {
    const updated = await get().apiRequest<Tenant>(`/api/superadmin/tenants/${tenantId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    await get().fetchTenants();
    return updated;
  },

  updateTenantGovernance: async (tenantId, patch) => {
    await get().updateTenantStatus(tenantId, patch);
  },

  impersonateTenantAdmin: async (tenantId) => {
    const currentToken = get().accessToken;
    const currentUser = get().user;
    if (!currentToken || !currentUser || currentUser.role !== 'super_admin') {
      throw new Error('Solo el Super Admin puede iniciar sesión como administrador de empresa.');
    }

    const session = await get().apiRequest<{ accessToken: string; user: SafeUser; tenant: Tenant }>(
      `/api/superadmin/tenants/${tenantId}/impersonate`,
      { method: 'POST' },
    );

    set({
      impersonatorSession: { accessToken: currentToken, user: currentUser },
      accessToken: session.accessToken,
      user: session.user,
      tenant: session.tenant,
      vehicles: [],
      maintenancePlans: [],
      maintenanceRecords: [],
      workOrders: [],
      fuelLogs: [],
      teamUsers: [],
      dashboard: null,
    });
    await get().refreshWorkspaceData();
  },

  exitImpersonation: async () => {
    const imp = get().impersonatorSession;
    if (!imp) return;
    set({
      accessToken: imp.accessToken,
      user: imp.user,
      tenant: null,
      impersonatorSession: null,
      vehicles: [],
      maintenancePlans: [],
      maintenanceRecords: [],
      workOrders: [],
      fuelLogs: [],
      teamUsers: [],
      dashboard: null,
    });
    await get().fetchTenants();
  },

  setTenant: (tenant) => set({ tenant }),

  updateTenantBranding: async (payload) => {
    const data = await get().apiRequest<{ tenant: Tenant; storageMode: string | null }>('/api/tenant/branding', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    const currentUser = get().user;
    if (currentUser?.role === 'super_admin') {
      await get().fetchTenants();
      if (get().tenant?.id === data.tenant.id) {
        set({ tenant: data.tenant });
      }
    } else {
      set({ tenant: data.tenant });
    }
    return data.tenant;
  },

  downloadDatabaseBackup: async (opts) => {
    const token = get().accessToken;
    if (!token) {
      throw new Error('Debes iniciar sesión para exportar un respaldo.');
    }

    const params = new URLSearchParams();
    if (opts?.tenantId) params.set('tenantId', opts.tenantId);
    if (opts?.scope) params.set('scope', opts.scope);
    const qs = params.toString();

    const res = await fetch(`/api/v1/tenant/backup${qs ? `?${qs}` : ''}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    if (!res.ok) {
      const errJson = (await res.json().catch(() => ({}))) as { message?: string };
      throw new Error(errJson.message || `Error HTTP ${res.status} al generar respaldo.`);
    }

    const disposition = res.headers.get('content-disposition') || '';
    const match = disposition.match(/filename="?([^";]+)"?/i);
    const headerFilename = res.headers.get('x-backup-filename');
    const fallbackSlug = opts?.scope === 'global' ? 'global' : (get().tenant?.slug || 'tenant');
    const filename =
      match?.[1] ||
      headerFilename ||
      `fleetcore-backup-${fallbackSlug}-${new Date().toISOString().slice(0, 10)}.json`;

    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

    return { filename, sizeBytes: blob.size };
  },

  restoreDatabaseBackup: async (payload) => {
    const result = await get().apiRequest<RestoreBackupResult>('/api/v1/tenant/restore', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    const currentUser = get().user;
    if (currentUser?.role === 'super_admin') {
      await get().fetchTenants();
      if (get().tenant) {
        const matched = get().platformTenants.find((t) => t.id === get().tenant?.id);
        if (matched) set({ tenant: matched });
      }
    } else {
      try {
        const me = await get().apiRequest<{ user: SafeUser; tenant: Tenant | null }>('/api/auth/me');
        set({ user: me.user, tenant: me.tenant });
      } catch {
        // Ignore if /api/auth/me refresh fails
      }
      await get().refreshWorkspaceData();
    }

    return result;
  },

  resetUserPassword: async (userId) => {
    const data = await get().apiRequest<{
      userId: string;
      email: string;
      temporaryPassword: string;
      mustChangePassword: boolean;
    }>(`/api/v1/users/${encodeURIComponent(userId)}/reset-password`, {
      method: 'POST',
    });

    set((state) => ({
      teamUsers: state.teamUsers.map((u) =>
        u.id === userId ? { ...u, mustChangePassword: true } : u,
      ),
    }));

    return data;
  },

  changeMyPassword: async (payload) => {
    const data = await get().apiRequest<{ accessToken: string; user: SafeUser }>('/api/v1/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    set({
      accessToken: data.accessToken,
      user: data.user,
    });

    try {
      if (data.user.role === 'super_admin') {
        await get().fetchTenants();
      } else {
        await get().refreshWorkspaceData();
      }
    } catch (hydrateErr) {
      console.warn('[FleetCore] Error cargando datos tras cambio de contraseña:', hydrateErr);
    }

    return data.user;
  },

  updateVehicle: async (vehicleId, payload) => {
    const updated = await get().apiRequest<Vehicle>(`/api/vehicles/${encodeURIComponent(vehicleId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    set((state) => ({
      vehicles: state.vehicles.map((v) => (v.id === vehicleId ? updated : v)),
    }));
    await get().refreshWorkspaceData();
    return updated;
  },

  deleteVehicle: async (vehicleId) => {
    await get().apiRequest(`/api/vehicles/${encodeURIComponent(vehicleId)}`, {
      method: 'DELETE',
    });
    set((state) => ({
      vehicles: state.vehicles.filter((v) => v.id !== vehicleId),
      maintenancePlans: state.maintenancePlans.filter((p) => p.vehicleId !== vehicleId),
      workOrders: state.workOrders.filter((w) => w.vehicleId !== vehicleId),
      fuelLogs: state.fuelLogs.filter((f) => f.vehicleId !== vehicleId),
    }));
    await get().refreshWorkspaceData();
  },

  updateWorkOrder: async (workOrderId, payload) => {
    const updated = await get().apiRequest<WorkOrder>(`/api/work-orders/${encodeURIComponent(workOrderId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    set((state) => ({
      workOrders: state.workOrders.map((w) => (w.id === workOrderId ? updated : w)),
    }));
    await get().refreshWorkspaceData();
    return updated;
  },

  deleteWorkOrder: async (workOrderId) => {
    await get().apiRequest(`/api/work-orders/${encodeURIComponent(workOrderId)}`, {
      method: 'DELETE',
    });
    set((state) => ({
      workOrders: state.workOrders.filter((w) => w.id !== workOrderId),
    }));
    await get().refreshWorkspaceData();
  },

  updateSparePart: async (workOrderId, partId, payload) => {
    const updatedOrder = await get().apiRequest<WorkOrder>(
      `/api/work-orders/${encodeURIComponent(workOrderId)}/parts/${encodeURIComponent(partId)}`,
      {
        method: 'PUT',
        body: JSON.stringify(payload),
      },
    );
    set((state) => ({
      workOrders: state.workOrders.map((w) => (w.id === workOrderId ? updatedOrder : w)),
    }));
    await get().refreshWorkspaceData();
    return updatedOrder;
  },

  deleteSparePart: async (workOrderId, partId) => {
    const updatedOrder = await get().apiRequest<WorkOrder>(
      `/api/work-orders/${encodeURIComponent(workOrderId)}/parts/${encodeURIComponent(partId)}`,
      {
        method: 'DELETE',
      },
    );
    set((state) => ({
      workOrders: state.workOrders.map((w) => (w.id === workOrderId ? updatedOrder : w)),
    }));
    await get().refreshWorkspaceData();
    return updatedOrder;
  },

  updateTeamUser: async (userId, payload) => {
    const updated = await get().apiRequest<SafeUser>(`/api/users/${encodeURIComponent(userId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    set((state) => ({
      teamUsers: state.teamUsers.map((u) => (u.id === userId ? updated : u)),
      user: state.user?.id === userId ? updated : state.user,
    }));
    await get().refreshWorkspaceData();
    return updated;
  },

  deleteTeamUser: async (userId) => {
    await get().apiRequest(`/api/users/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    });
    set((state) => ({
      teamUsers: state.teamUsers.filter((u) => u.id !== userId),
      vehicles: state.vehicles.map((v) =>
        v.assignedDriverId === userId ? { ...v, assignedDriverId: null, assignedDriverName: null } : v,
      ),
      workOrders: state.workOrders.map((w) =>
        w.assignedMechanicId === userId ? { ...w, assignedMechanicId: null, assignedMechanicName: null } : w,
      ),
    }));
    await get().refreshWorkspaceData();
  },
}));
