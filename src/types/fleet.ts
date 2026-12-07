export type TenantStatus = 'TRIAL' | 'ACTIVE' | 'SUSPENDED' | 'EXPIRED';

export type Role = 'super_admin' | 'tenant_admin' | 'mechanic' | 'driver';

export type VehicleStatus = 'ACTIVE' | 'IN_SHOP' | 'INACTIVE';

export type FuelType = 'GASOLINE' | 'DIESEL' | 'HYBRID' | 'ELECTRIC' | 'LPG';

export type MaintenanceType = 'PREVENTIVE' | 'CORRECTIVE' | 'INSPECTION';

export type TrafficLightState = 'GREEN' | 'YELLOW' | 'RED';

export type WorkOrderStatus = 'PENDING' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export type WorkOrderPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export interface TenantBranding {
  brandName: string;
  logoUrl?: string | null;
  faviconUrl?: string | null;
  primaryColor: string;
  secondaryColor: string;
  customDomain?: string | null;
}

export interface PublicTenantBranding extends TenantBranding {
  id: string;
  slug: string;
  shortName: string;
}

export interface Tenant {
  id: string;
  slug: string;
  brandName: string;
  shortName: string;
  logoUrl?: string | null;
  faviconUrl?: string | null;
  primaryColor: string;
  secondaryColor: string;
  customDomain?: string | null;
  contactEmail: string;
  phone?: string;
  address?: string;
  timezone: string;
  currency: string;
  distanceUnit: string;
  volumeUnit: string;
  plan: string;
  status: TenantStatus;
  trialEndsAt: string;
  maxVehicles: number;
  maxDrivers: number;
  createdAt: string;
  updatedAt: string;
}

export interface SafeUser {
  id: string;
  tenantId: string | null;
  email: string;
  role: Role;
  name: string;
  phone?: string;
  licenseNumber?: string;
  specialty?: string;
  active: boolean;
  mustChangePassword: boolean;
  createdAt: string;
}

export interface Vehicle {
  id: string;
  tenantId: string;
  plate: string;
  brand: string;
  model: string;
  year: number;
  vin: string;
  fuelType: FuelType;
  currentOdometer: number;
  baselineKmPerUnit: number;
  status: VehicleStatus;
  assignedDriverId?: string | null;
  assignedDriverName?: string | null;
  notes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenancePlanWithStatus {
  id: string;
  tenantId: string;
  vehicleId: string;
  vehiclePlate?: string;
  vehicleLabel?: string;
  vehicleOdometer?: number;
  driverEmail?: string | null;
  driverName?: string | null;
  name: string;
  description?: string | null;
  maintenanceType: MaintenanceType;
  intervalKm?: number | null;
  intervalDays?: number | null;
  warningThresholdKm: number;
  warningThresholdDays: number;
  lastPerformedKm: number;
  lastPerformedAt: string;
  nextDueKm?: number | null;
  nextDueAt?: string | null;
  notifyDriver: boolean;
  notifyAdmin: boolean;
  lastAlertSentAt?: string | null;
  active: boolean;
  trafficLight: TrafficLightState;
  remainingKm?: number | null;
  remainingDays?: number | null;
  statusReason: string;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceRecord {
  id: string;
  tenantId: string;
  vehicleId: string;
  vehiclePlate?: string;
  planId?: string | null;
  workOrderId?: string | null;
  maintenanceType: MaintenanceType;
  title: string;
  description?: string | null;
  performedAt: string;
  odometerAtService: number;
  laborCost: number;
  partsCost: number;
  totalCost: number;
  performedBy: string;
  receiptUrl?: string | null;
  createdAt: string;
}

export interface SparePart {
  id: string;
  tenantId: string;
  workOrderId: string;
  sku?: string | null;
  name: string;
  category: string;
  quantity: number;
  unitCost: number;
  totalCost: number;
  supplier?: string | null;
  createdAt: string;
}

export interface WorkOrder {
  id: string;
  tenantId: string;
  code: string;
  vehicleId: string;
  vehiclePlate?: string;
  vehicleLabel?: string;
  reportedById?: string | null;
  reportedByName?: string | null;
  assignedMechanicId?: string | null;
  assignedMechanicName?: string | null;
  externalWorkshop?: string | null;
  title: string;
  failureDescription: string;
  maintenanceType: MaintenanceType;
  priority: WorkOrderPriority;
  status: WorkOrderStatus;
  odometerAtReport: number;
  laborCost: number;
  partsCost: number;
  totalCost: number;
  evidenceUrls: string[];
  resolutionNotes?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  spareParts: SparePart[];
  createdAt: string;
  updatedAt: string;
}

export interface FuelLog {
  id: string;
  tenantId: string;
  vehicleId: string;
  vehiclePlate?: string;
  vehicleLabel?: string;
  driverId?: string | null;
  driverName?: string | null;
  loggedAt: string;
  odometerKm: number;
  previousOdometerKm?: number | null;
  distanceKm: number;
  volumeUnits: number;
  unitPrice: number;
  totalCost: number;
  kmPerUnit?: number | null;
  isAnomalous: boolean;
  anomalyReason?: string | null;
  stationName?: string | null;
  receiptUrl?: string | null;
  notes?: string | null;
  createdAt: string;
}

export interface DashboardKPIs {
  monthlySpendTotal: number;
  monthlyMaintenanceSpend: number;
  monthlyFuelSpend: number;
  totalDistanceKmMonth: number;
  avgCostPerKm: number;
  vehiclesTotal: number;
  vehiclesActive: number;
  vehiclesInShop: number;
  vehiclesInactive: number;
  pendingMaintenanceRed: number;
  upcomingMaintenanceYellow: number;
  healthyMaintenanceGreen: number;
  openWorkOrders: number;
  anomalousFuelLogs: number;
  avgFleetKmPerUnit: number;
  monthlyCostSeries: Array<{
    month: string;
    preventive: number;
    corrective: number;
    fuel: number;
  }>;
  vehicleEfficiencyRank: Array<{
    vehicleId: string;
    plate: string;
    label: string;
    avgKmPerUnit: number;
    baselineKmPerUnit: number;
    monthlyCost: number;
    anomalies: number;
  }>;
}

export type BackupScope = 'tenant' | 'global';

export interface BackupSummaryCounts {
  tenants: number;
  users: number;
  vehicles: number;
  maintenancePlans: number;
  maintenanceRecords: number;
  workOrders: number;
  spareParts: number;
  fuelLogs: number;
  auditLogs: number;
}

export interface BackupAuditEntry {
  id: string;
  tenantId: string;
  userId: string;
  userEmail: string;
  action: string;
  entity: string;
  entityId: string;
  metadata: unknown;
  ip?: string | null;
  timestamp: string;
}

export interface BackupMaintenancePlanRecord {
  id: string;
  tenantId: string;
  vehicleId: string;
  name: string;
  description?: string | null;
  maintenanceType: MaintenanceType;
  intervalKm?: number | null;
  intervalDays?: number | null;
  warningThresholdKm: number;
  warningThresholdDays: number;
  lastPerformedKm: number;
  lastPerformedAt: string;
  nextDueKm?: number | null;
  nextDueAt?: string | null;
  notifyDriver: boolean;
  notifyAdmin: boolean;
  lastAlertSentAt?: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BackupWorkOrderRecord {
  id: string;
  tenantId: string;
  code: string;
  vehicleId: string;
  reportedById?: string | null;
  assignedMechanicId?: string | null;
  externalWorkshop?: string | null;
  title: string;
  failureDescription: string;
  maintenanceType: MaintenanceType;
  priority: WorkOrderPriority;
  status: WorkOrderStatus;
  odometerAtReport: number;
  laborCost: number;
  partsCost: number;
  totalCost: number;
  evidenceUrls: string[];
  resolutionNotes?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BackupExportPayload {
  format: 'fleetcore-os-backup';
  schemaVersion: '1.0.0';
  exportedAt: string;
  scope: BackupScope;
  exportedBy: {
    id: string;
    email: string;
    role: Role;
  };
  tenant: Tenant | null;
  summary: BackupSummaryCounts;
  data: {
    tenants: Tenant[];
    users: SafeUser[];
    vehicles: Vehicle[];
    maintenancePlans: BackupMaintenancePlanRecord[];
    maintenanceRecords: MaintenanceRecord[];
    workOrders: BackupWorkOrderRecord[];
    spareParts: SparePart[];
    fuelLogs: FuelLog[];
    auditLogs: BackupAuditEntry[];
  };
}

export interface RestoreBackupStats {
  tenantsRestored: number;
  usersImported: number;
  vehiclesImported: number;
  plansImported: number;
  maintsImported: number;
  workOrdersImported: number;
  sparePartsImported: number;
  fuelLogsImported: number;
}

export interface RestoreBackupResult {
  scope: BackupScope;
  tenantId: string | null;
  restoredAt: string;
  stats: RestoreBackupStats;
}


