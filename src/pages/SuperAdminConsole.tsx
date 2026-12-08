import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Building2,
  CalendarPlus,
  CheckCircle2,
  DatabaseBackup,
  Download,
  Eye,
  EyeOff,
  ImagePlus,
  Key,
  KeyRound,
  Loader2,
  LogIn,
  LogOut,
  Palette,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/fleet/BrandLogo';
import { BrandingSettingsView } from '../components/fleet/BrandingSettingsView';
import { PWAInstallButton } from '../components/fleet/PWAInstallButton';
import { ResetPasswordModal, type ResetPasswordTarget } from '../components/fleet/ResetPasswordModal';
import { RestoreBackupSection } from '../components/fleet/RestoreBackupSection';
import { daysUntil, fileToDataUrl, formatShortDate } from '../lib/formatters';
import { type TenantWithCounts, useFleetStore } from '../store/useFleetStore';
import type { TenantStatus } from '../types/fleet';

const TENANT_STATUS_LABEL: Record<TenantStatus, { label: string; cls: string }> = {
  TRIAL: { label: 'Prueba 14 días', cls: 'text-sky-700 bg-sky-50 border-sky-200' },
  ACTIVE: { label: 'Activo', cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  SUSPENDED: { label: 'Suspendido', cls: 'text-red-700 bg-red-50 border-red-200' },
  EXPIRED: { label: 'Trial Expirado', cls: 'text-amber-700 bg-amber-50 border-amber-200' },
};

type PlanTier = 'BASIC' | 'PRO' | 'ENTERPRISE';

const PLAN_PRESETS: Record<PlanTier, { label: string; maxVehicles: number; maxDrivers: number }> = {
  BASIC: { label: 'BASIC (Hasta 25 veh.)', maxVehicles: 25, maxDrivers: 15 },
  PRO: { label: 'PRO (Hasta 100 veh.)', maxVehicles: 100, maxDrivers: 50 },
  ENTERPRISE: { label: 'ENTERPRISE (Hasta 500 veh.)', maxVehicles: 500, maxDrivers: 250 },
};

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const ALLOWED_LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];

function slugifyCompanyName(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function generateSecureTempPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let result = 'Fc#';
  for (let i = 0; i < 9; i += 1) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return result;
}

interface SuperAdminConsoleProps {
  initialTab?: 'tenants' | 'branding';
}

export const SuperAdminConsole: React.FC<SuperAdminConsoleProps> = ({ initialTab = 'tenants' }) => {
  const {
    user,
    platformTenants,
    logout,
    fetchTenants,
    createTenant,
    updateTenantStatus,
    impersonateTenantAdmin,
    downloadDatabaseBackup,
  } = useFleetStore();
  const navigate = useNavigate();
  const location = useLocation();
  const [tab, setTab] = useState<'tenants' | 'branding'>(initialTab);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [backupTarget, setBackupTarget] = useState<string | null>(null);
  const [restoreModalTenant, setRestoreModalTenant] = useState<TenantWithCounts | null | undefined>(undefined);
  const [resetPasswordTarget, setResetPasswordTarget] = useState<ResetPasswordTarget | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | TenantStatus>('ALL');

  // Create Tenant Modal
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [plan, setPlan] = useState<PlanTier>('PRO');
  const [status, setStatus] = useState<'ACTIVE' | 'TRIAL' | 'SUSPENDED'>('ACTIVE');
  const [maxVehicles, setMaxVehicles] = useState(PLAN_PRESETS.PRO.maxVehicles);
  const [maxDrivers, setMaxDrivers] = useState(PLAN_PRESETS.PRO.maxDrivers);
  const [primaryColor, setPrimaryColor] = useState('#0f172a');
  const [secondaryColor, setSecondaryColor] = useState('#2563eb');
  const [logoDataUrl, setLogoDataUrl] = useState<string | undefined>(undefined);

  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [phone, setPhone] = useState('');

  // Edit Tenant Limits / Plan Modal
  const [editingTenant, setEditingTenant] = useState<TenantWithCounts | null>(null);
  const [editBrandName, setEditBrandName] = useState('');
  const [editPlan, setEditPlan] = useState<PlanTier>('PRO');
  const [editStatus, setEditStatus] = useState<TenantStatus>('ACTIVE');
  const [editMaxVehicles, setEditMaxVehicles] = useState(100);
  const [editMaxDrivers, setEditMaxDrivers] = useState(50);
  const [editExtendDays, setEditExtendDays] = useState(0);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  useEffect(() => {
    if (location.pathname === '/settings/branding') {
      setTab('branding');
    } else {
      setTab(initialTab);
    }
  }, [location.pathname, initialTab]);

  useEffect(() => {
    if (user?.role === 'super_admin' && platformTenants.length === 0) {
      void fetchTenants();
    }
  }, [user?.role, platformTenants.length, fetchTenants]);

  const switchTab = (next: 'tenants' | 'branding') => {
    setTab(next);
    if (next === 'branding') {
      if (location.pathname !== '/settings/branding') navigate('/settings/branding');
    } else if (location.pathname !== '/super-admin') {
      navigate('/super-admin');
    }
  };

  const resetCreateForm = () => {
    setName('');
    setSlug('');
    setSlugTouched(false);
    setPlan('PRO');
    setStatus('ACTIVE');
    setMaxVehicles(PLAN_PRESETS.PRO.maxVehicles);
    setMaxDrivers(PLAN_PRESETS.PRO.maxDrivers);
    setPrimaryColor('#0f172a');
    setSecondaryColor('#2563eb');
    setLogoDataUrl(undefined);
    setAdminName('');
    setAdminEmail('');
    setAdminPassword('');
    setPhone('');
    setShowPassword(false);
    setCreateError(null);
  };

  const openCreateModal = () => {
    resetCreateForm();
    setIsCreateModalOpen(true);
  };

  const handleNameChange = (value: string) => {
    setName(value);
    if (!slugTouched) {
      setSlug(slugifyCompanyName(value));
    }
  };

  const handlePlanChange = (nextPlan: PlanTier) => {
    setPlan(nextPlan);
    setMaxVehicles(PLAN_PRESETS[nextPlan].maxVehicles);
    setMaxDrivers(PLAN_PRESETS[nextPlan].maxDrivers);
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCreateError(null);

    if (!ALLOWED_LOGO_TYPES.includes(file.type)) {
      setCreateError('Formato de logo no permitido. Usa PNG, JPG, SVG o WebP.');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setCreateError('El logo supera el límite permitido de 2 MB.');
      return;
    }

    try {
      const dataUrl = await fileToDataUrl(file);
      setLogoDataUrl(dataUrl);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'No se pudo procesar el logo.');
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    const cleanName = name.trim();
    const cleanSlug = slugifyCompanyName(slug.trim() || cleanName);
    if (cleanName.length < 2) {
      setCreateError('Ingresa el nombre comercial de la empresa.');
      return;
    }
    if (cleanSlug.length < 2) {
      setCreateError('El slug debe tener al menos 2 caracteres alfanuméricos.');
      return;
    }
    if (adminName.trim().length < 2) {
      setCreateError('Ingresa el nombre completo del administrador principal.');
      return;
    }
    if (!adminEmail.trim().includes('@')) {
      setCreateError('Ingresa un correo electrónico válido para el administrador.');
      return;
    }
    if (adminPassword.length < 8) {
      setCreateError('La contraseña del administrador debe tener al menos 8 caracteres.');
      return;
    }

    setCreating(true);
    try {
      const created = await createTenant({
        name: cleanName,
        slug: cleanSlug,
        plan,
        status,
        maxVehicles: Number(maxVehicles) || PLAN_PRESETS[plan].maxVehicles,
        maxDrivers: Number(maxDrivers) || PLAN_PRESETS[plan].maxDrivers,
        primaryColor,
        secondaryColor,
        logoDataUrl,
        adminName: adminName.trim(),
        adminEmail: adminEmail.trim().toLowerCase(),
        adminPassword,
        phone: phone.trim() || undefined,
      });
      setIsCreateModalOpen(false);
      setBanner({
        type: 'success',
        text: `Empresa "${created.tenant.brandName}" registrada con éxito. Administrador inicial: ${created.adminUser.email}.`,
      });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'No se pudo registrar la empresa.');
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (t: TenantWithCounts) => {
    const normalizedPlan = t.plan.toUpperCase();
    const validPlan: PlanTier =
      normalizedPlan === 'BASIC' || normalizedPlan === 'PRO' || normalizedPlan === 'ENTERPRISE'
        ? normalizedPlan
        : normalizedPlan === 'STARTER'
          ? 'BASIC'
          : 'PRO';

    setEditingTenant(t);
    setEditBrandName(t.brandName);
    setEditPlan(validPlan);
    setEditStatus(t.status);
    setEditMaxVehicles(t.maxVehicles);
    setEditMaxDrivers(t.maxDrivers);
    setEditExtendDays(0);
    setEditError(null);
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTenant) return;
    setEditError(null);
    setSavingEdit(true);
    try {
      await updateTenantStatus(editingTenant.id, {
        brandName: editBrandName.trim(),
        plan: editPlan,
        status: editStatus,
        maxVehicles: Number(editMaxVehicles),
        maxDrivers: Number(editMaxDrivers),
        extendTrialDays: editExtendDays > 0 ? editExtendDays : undefined,
      });
      setBanner({
        type: 'success',
        text: `Configuración actualizada para "${editBrandName.trim()}".`,
      });
      setEditingTenant(null);
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Error al actualizar la empresa.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleQuickAction = async (
    tenantId: string,
    patch: { status?: TenantStatus; extendTrialDays?: number },
  ) => {
    setBusyId(tenantId);
    setBanner(null);
    try {
      await updateTenantStatus(tenantId, patch);
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo aplicar la acción.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleImpersonate = async (t: TenantWithCounts) => {
    setBusyId(t.id);
    setBanner(null);
    try {
      await impersonateTenantAdmin(t.id);
      navigate('/workspace');
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo iniciar sesión en esta empresa.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleExportBackup = async (tenantTarget?: TenantWithCounts) => {
    const key = tenantTarget ? tenantTarget.id : 'global';
    setBackupTarget(key);
    setBanner(null);
    try {
      const result = await downloadDatabaseBackup(
        tenantTarget ? { tenantId: tenantTarget.id, scope: 'tenant' } : { scope: 'global' },
      );
      const kb = Math.max(1, Math.round(result.sizeBytes / 1024));
      setBanner({
        type: 'success',
        text: `Copia de seguridad descargada: ${result.filename} (${kb} KB).`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'No se pudo generar el respaldo de base de datos.',
      });
    } finally {
      setBackupTarget(null);
    }
  };

  const filteredTenants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return platformTenants.filter((t) => {
      if (statusFilter !== 'ALL' && t.status !== statusFilter) return false;
      if (!q) return true;
      return (
        t.brandName.toLowerCase().includes(q) ||
        t.slug.toLowerCase().includes(q) ||
        t.contactEmail.toLowerCase().includes(q) ||
        (t.primaryAdmin?.email.toLowerCase().includes(q) ?? false) ||
        (t.primaryAdmin?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [platformTenants, searchQuery, statusFilter]);

  const totalVehicles = platformTenants.reduce((s, t) => s + t.vehiclesCount, 0);
  const totalDrivers = platformTenants.reduce((s, t) => s + (t.driversCount ?? 0), 0);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-6">
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <div className="w-8 h-8 rounded-lg bg-slate-900 flex items-center justify-center">
            <Truck className="w-4 h-4 text-white" />
          </div>
          <span className="font-display text-lg font-bold tracking-tight">FleetCore OS</span>
        </div>

        <nav className="flex items-center gap-2 text-sm font-medium">
          <button
            type="button"
            onClick={() => switchTab('tenants')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              tab === 'tenants' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Empresas y Trial</span>
          </button>
          <button
            type="button"
            onClick={() => switchTab('branding')}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
              tab === 'branding' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Palette className="w-3.5 h-3.5" />
            <span>Marca Blanca</span>
          </button>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <PWAInstallButton variant="outline" compact />
          <span className="text-xs text-slate-500 hidden sm:inline">{user?.name}</span>
          <button
            type="button"
            onClick={logout}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Cerrar Sesión</span>
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6 space-y-6">
        {tab === 'branding' ? (
          <BrandingSettingsView />
        ) : (
          <>
            {banner ? (
              <div
                className={`px-4 py-3 rounded-xl border text-sm flex items-center justify-between gap-4 ${
                  banner.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-800'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  {banner.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <ShieldAlert className="w-4 h-4 shrink-0" />
                  )}
                  <span>{banner.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setBanner(null)}
                  className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : null}

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs font-medium text-slate-500">Empresas (Tenants)</div>
                <div className="font-mono-tabular text-2xl font-bold text-slate-900 mt-1">
                  {platformTenants.length}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs font-medium text-slate-500">En Prueba (Trial 14d)</div>
                <div className="font-mono-tabular text-2xl font-bold text-sky-700 mt-1">
                  {platformTenants.filter((t) => t.status === 'TRIAL').length}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs font-medium text-slate-500">Suscripciones Activas</div>
                <div className="font-mono-tabular text-2xl font-bold text-emerald-700 mt-1">
                  {platformTenants.filter((t) => t.status === 'ACTIVE').length}
                </div>
              </div>
              <div className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="text-xs font-medium text-slate-500">Flota / Conductores Totales</div>
                <div className="font-mono-tabular text-2xl font-bold text-slate-900 mt-1">
                  {totalVehicles} <span className="text-sm font-normal text-slate-500">veh.</span> · {totalDrivers}{' '}
                  <span className="text-sm font-normal text-slate-500">cond.</span>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div className="flex items-center gap-2.5">
                  <Building2 className="w-4 h-4 text-slate-600 shrink-0" />
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900">
                      Directorio de Empresas
                    </h2>
                    <p className="text-xs text-slate-500">
                      Provisionamiento multi-tenant, límites de flota y acceso directo a cuentas administrativas.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar empresa, slug o admin..."
                      className="pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15 w-56"
                    />
                  </div>
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as 'ALL' | TenantStatus)}
                    className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-700 focus:outline-none"
                  >
                    <option value="ALL">Todos los estados</option>
                    <option value="ACTIVE">Activas</option>
                    <option value="TRIAL">En Trial 14d</option>
                    <option value="SUSPENDED">Suspendidas</option>
                    <option value="EXPIRED">Expiradas</option>
                  </select>
                  <button
                    type="button"
                    disabled={backupTarget !== null}
                    onClick={() => void handleExportBackup()}
                    title="Exportar respaldo global de PostgreSQL en JSON"
                    className="px-3.5 py-2 text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    {backupTarget === 'global' ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Respaldando...</span>
                      </>
                    ) : (
                      <>
                        <DatabaseBackup className="w-3.5 h-3.5" />
                        <span>Respaldar Plataforma</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setRestoreModalTenant(null)}
                    title="Restaurar respaldo JSON de plataforma o empresa"
                    className="px-3.5 py-2 text-xs font-semibold bg-amber-50 border border-amber-300 hover:bg-amber-100 text-amber-900 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restaurar JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={openCreateModal}
                    className="px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer shadow-sm"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Nueva Empresa</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                    <tr>
                      <th className="text-left py-3 px-4">Empresa / Admin Principal</th>
                      <th className="text-left py-3 px-4">Plan & Marca</th>
                      <th className="text-right py-3 px-4">Uso / Límites</th>
                      <th className="text-left py-3 px-4">Estado & Trial</th>
                      <th className="text-right py-3 px-4">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredTenants.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-xs text-slate-500">
                          No hay empresas que coincidan con el filtro actual.
                        </td>
                      </tr>
                    ) : (
                      filteredTenants.map((t) => {
                        const st = TENANT_STATUS_LABEL[t.status];
                        const remaining = daysUntil(t.trialEndsAt);
                        const isBusy = busyId === t.id;
                        return (
                          <tr key={t.id} className="hover:bg-slate-50/70">
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-3">
                                <BrandLogo logoUrl={t.logoUrl} brandName={t.brandName} size="sm" />
                                <div className="min-w-0">
                                  <div className="font-semibold text-slate-900 truncate">{t.brandName}</div>
                                  <div className="text-xs text-slate-500 font-mono-tabular truncate">
                                    /{t.slug}
                                  </div>
                                  <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1 truncate">
                                    <UserCheck className="w-3 h-3 text-slate-400 shrink-0" />
                                    <span className="truncate">
                                      {t.primaryAdmin
                                        ? `${t.primaryAdmin.name} (${t.primaryAdmin.email})`
                                        : t.contactEmail}
                                    </span>
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <span className="inline-flex px-2 py-0.5 rounded bg-slate-100 text-slate-800 uppercase text-[11px] font-bold tracking-wide">
                                {t.plan}
                              </span>
                              <div className="flex items-center gap-1.5 mt-1.5">
                                <span
                                  className="w-3.5 h-3.5 rounded border border-slate-200"
                                  style={{ backgroundColor: t.primaryColor }}
                                  title={`Primario: ${t.primaryColor}`}
                                />
                                <span
                                  className="w-3.5 h-3.5 rounded border border-slate-200"
                                  style={{ backgroundColor: t.secondaryColor }}
                                  title={`Secundario: ${t.secondaryColor}`}
                                />
                                <span className="text-[11px] font-mono-tabular text-slate-500">
                                  {t.primaryColor}
                                </span>
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-right font-mono-tabular text-xs text-slate-700">
                              <div>
                                <span className="font-semibold text-slate-900">{t.vehiclesCount}</span> /{' '}
                                {t.maxVehicles} veh.
                              </div>
                              <div className="text-slate-500 mt-0.5">
                                <span className="font-semibold text-slate-700">{t.driversCount ?? 0}</span> /{' '}
                                {t.maxDrivers} cond. · {t.usersCount} usr.
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <span className={`inline-flex px-2 py-0.5 text-xs font-semibold rounded border ${st.cls}`}>
                                {st.label}
                              </span>
                              <div className="text-[11px] text-slate-500 mt-1">
                                {t.status === 'TRIAL'
                                  ? `${Math.max(0, remaining)} días rest. (${formatShortDate(t.trialEndsAt)})`
                                  : `Vencimiento ref: ${formatShortDate(t.trialEndsAt)}`}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="inline-flex flex-wrap justify-end items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={isBusy || backupTarget !== null}
                                  onClick={() => void handleExportBackup(t)}
                                  title="Exportar copia de seguridad JSON de esta empresa"
                                  className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:opacity-60"
                                >
                                  {backupTarget === t.id ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Download className="w-3.5 h-3.5" />
                                  )}
                                  <span>Backup</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => openEditModal(t)}
                                  title="Editar límites y plan"
                                  className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                >
                                  <SlidersHorizontal className="w-3.5 h-3.5" />
                                  <span>Límites</span>
                                </button>
                                {t.primaryAdmin ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      setResetPasswordTarget({
                                        id: t.primaryAdmin!.id,
                                        name: t.primaryAdmin!.name,
                                        email: t.primaryAdmin!.email,
                                        roleLabel: `Admin de ${t.brandName}`,
                                      })
                                    }
                                    title={`Restablecer contraseña de ${t.primaryAdmin.email}`}
                                    className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                  >
                                    <Key className="w-3.5 h-3.5 text-amber-600" />
                                    <span>Clave</span>
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleImpersonate(t)}
                                  title="Iniciar sesión como Tenant Admin"
                                  className="px-2.5 py-1.5 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                >
                                  <LogIn className="w-3.5 h-3.5" />
                                  <span>Entrar</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleQuickAction(t.id, { status: 'TRIAL', extendTrialDays: 14 })}
                                  className="px-2.5 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                >
                                  <CalendarPlus className="w-3.5 h-3.5" />
                                  <span>+14d</span>
                                </button>
                                {t.status !== 'ACTIVE' ? (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleQuickAction(t.id, { status: 'ACTIVE' })}
                                    className="px-2.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-md inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                                  >
                                    <ShieldCheck className="w-3.5 h-3.5" />
                                    <span>Activar</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleQuickAction(t.id, { status: 'SUSPENDED' })}
                                    className="px-2.5 py-1.5 text-xs font-semibold bg-red-600 hover:bg-red-700 text-white rounded-md whitespace-nowrap cursor-pointer"
                                  >
                                    Suspender
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </main>

      {/* Modal: Alta de Nueva Empresa de Flota */}
      {isCreateModalOpen ? (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl my-8 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Alta de Nueva Empresa
                </h3>
                <p className="text-xs text-slate-500">
                  Crea la organización aislada (tenant) y su primer Administrador de Flota en una transacción atómica.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-800 hover:bg-slate-200/70 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
              {createError ? (
                <div className="px-3.5 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>{createError}</span>
                </div>
              ) : null}

              {/* Sección 1: Empresa, Plan y Marca */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    1. Datos de la Empresa y Plan
                  </span>
                  <span className="text-[11px] text-slate-400">Bucket: tenant-assets</span>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nombre de la Empresa *
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => handleNameChange(e.target.value)}
                      placeholder="Ej: Transportes del Norte S.A."
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Slug de la Empresa *
                    </label>
                    <input
                      type="text"
                      required
                      value={slug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        setSlug(slugifyCompanyName(e.target.value));
                      }}
                      placeholder="transportes-norte"
                      className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Plan de Suscripción</label>
                    <select
                      value={plan}
                      onChange={(e) => handlePlanChange(e.target.value as PlanTier)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    >
                      <option value="BASIC">{PLAN_PRESETS.BASIC.label}</option>
                      <option value="PRO">{PLAN_PRESETS.PRO.label}</option>
                      <option value="ENTERPRISE">{PLAN_PRESETS.ENTERPRISE.label}</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Estado Inicial</label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as 'ACTIVE' | 'TRIAL' | 'SUSPENDED')}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    >
                      <option value="ACTIVE">Activo (Suscripción habilitada)</option>
                      <option value="TRIAL">Prueba 14 días (Trial)</option>
                      <option value="SUSPENDED">Suspendido</option>
                    </select>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Límite de Vehículos</label>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      required
                      value={maxVehicles}
                      onChange={(e) => setMaxVehicles(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Límite de Conductores</label>
                    <input
                      type="number"
                      min={1}
                      max={25000}
                      required
                      value={maxDrivers}
                      onChange={(e) => setMaxDrivers(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    />
                  </div>
                </div>

                {/* Branding & Logo */}
                <div className="grid sm:grid-cols-3 gap-4 items-center bg-slate-50 border border-slate-200 rounded-xl p-4">
                  <div className="sm:col-span-2 flex items-center gap-3">
                    <div className="w-14 h-14 rounded-xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden shrink-0 p-1.5">
                      {logoDataUrl ? (
                        <img
                          src={logoDataUrl}
                          alt="Vista previa logo"
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <ImagePlus className="w-5 h-5 text-slate-400" />
                      )}
                    </div>
                    <div className="space-y-1.5 min-w-0">
                      <div className="text-xs font-semibold text-slate-800">Logo Corporativo (Opcional)</div>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer inline-flex items-center gap-1.5 whitespace-nowrap">
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>{logoDataUrl ? 'Cambiar logo' : 'Subir logo'}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/svg+xml"
                            onChange={handleLogoFileChange}
                            className="hidden"
                          />
                        </label>
                        {logoDataUrl ? (
                          <button
                            type="button"
                            onClick={() => setLogoDataUrl(undefined)}
                            className="px-2 py-1.5 text-xs text-red-600 hover:bg-red-50 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Quitar</span>
                          </button>
                        ) : null}
                      </div>
                      <p className="text-[11px] text-slate-500">PNG, JPG, WebP o SVG · Máx. 2 MB</p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-600">Primario</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={primaryColor}
                          onChange={(e) => setPrimaryColor(e.target.value)}
                          className="w-7 h-7 rounded border border-slate-200 cursor-pointer"
                        />
                        <span className="text-[11px] font-mono-tabular text-slate-600">{primaryColor}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-600">Acento</span>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="color"
                          value={secondaryColor}
                          onChange={(e) => setSecondaryColor(e.target.value)}
                          className="w-7 h-7 rounded border border-slate-200 cursor-pointer"
                        />
                        <span className="text-[11px] font-mono-tabular text-slate-600">{secondaryColor}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Sección 2: Administrador Inicial */}
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    2. Administrador Principal de Flota (Tenant Admin)
                  </span>
                  <span className="text-[11px] text-slate-400">Rol asignado: tenant_admin</span>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre del Administrador Inicial *</label>
                    <input
                      type="text"
                      required
                      value={adminName}
                      onChange={(e) => setAdminName(e.target.value)}
                      placeholder="Ej: Carlos Pérez"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Teléfono / WhatsApp</label>
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+57 300 555 0199"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    />
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Correo Electrónico del Administrador *
                    </label>
                    <input
                      type="email"
                      required
                      value={adminEmail}
                      onChange={(e) => setAdminEmail(e.target.value)}
                      placeholder="admin@transportesnorte.com"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-slate-700">Contraseña Inicial *</label>
                      <button
                        type="button"
                        onClick={() => {
                          setAdminPassword(generateSecureTempPassword());
                          setShowPassword(true);
                        }}
                        className="text-[11px] font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <KeyRound className="w-3 h-3" />
                        <span>Generar segura</span>
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        minLength={8}
                        value={adminPassword}
                        onChange={(e) => setAdminPassword(e.target.value)}
                        placeholder="Mínimo 8 caracteres"
                        className="w-full pl-3 pr-9 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((prev) => !prev)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2.5 text-xs font-semibold bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white rounded-lg inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{creating ? 'Provisionando empresa...' : 'Crear Empresa y Administrador'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Modal: Editar Límites y Plan */}
      {editingTenant ? (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Editar Plan y Límites · {editingTenant.brandName}
                </h3>
                <p className="text-[11px] text-slate-500 font-mono-tabular">/{editingTenant.slug}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTenant(null)}
                className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="p-5 space-y-4">
              {editError ? (
                <div className="px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  {editError}
                </div>
              ) : null}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre Comercial</label>
                <input
                  type="text"
                  required
                  value={editBrandName}
                  onChange={(e) => setEditBrandName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900/15"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Plan</label>
                  <select
                    value={editPlan}
                    onChange={(e) => {
                      const next = e.target.value as PlanTier;
                      setEditPlan(next);
                      setEditMaxVehicles(PLAN_PRESETS[next].maxVehicles);
                      setEditMaxDrivers(PLAN_PRESETS[next].maxDrivers);
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="BASIC">BASIC</option>
                    <option value="PRO">PRO</option>
                    <option value="ENTERPRISE">ENTERPRISE</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Estado</label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as TenantStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="ACTIVE">Activo</option>
                    <option value="TRIAL">Prueba (Trial)</option>
                    <option value="SUSPENDED">Suspendido</option>
                    <option value="EXPIRED">Expirado</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Máx. Vehículos</label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    required
                    value={editMaxVehicles}
                    onChange={(e) => setEditMaxVehicles(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Máx. Conductores</label>
                  <input
                    type="number"
                    min={1}
                    max={25000}
                    required
                    value={editMaxDrivers}
                    onChange={(e) => setEditMaxDrivers(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Extender Trial (días adicionales, opcional)
                </label>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={editExtendDays}
                  onChange={(e) => setEditExtendDays(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-200 rounded-lg"
                />
              </div>

              <div className="pt-2 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTenant(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 text-xs font-semibold bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white rounded-lg whitespace-nowrap cursor-pointer"
                >
                  {savingEdit ? 'Guardando...' : 'Guardar Cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Restore Backup Modal */}
      {restoreModalTenant !== undefined ? (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center">
                  <RotateCcw className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Restaurar Respaldo de Seguridad (JSON)
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Importación segura para plataforma o empresa individual
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRestoreModalTenant(undefined)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 max-h-[80vh] overflow-y-auto">
              <RestoreBackupSection
                compactModal
                targetTenant={restoreModalTenant}
                isSuperAdmin={true}
                onSuccess={(_result, message) => {
                  setBanner({ type: 'success', text: message });
                }}
                onError={(message) => {
                  setBanner({ type: 'error', text: message });
                }}
                onCloseModal={() => setRestoreModalTenant(undefined)}
              />
            </div>
          </div>
        </div>
      ) : null}

      <ResetPasswordModal
        target={resetPasswordTarget}
        onClose={() => setResetPasswordTarget(null)}
        onResetSuccess={(result) => {
          setBanner({
            type: 'success',
            text: `Contraseña temporal generada para ${result.email}. Deberá cambiarla en su próximo ingreso.`,
          });
        }}
      />
    </div>
  );
};
