import React, { useState } from 'react';
import { ArrowRight, Building2, CheckCircle2, ShieldCheck, Wrench } from 'lucide-react';
import { BrandLogo } from '../components/fleet/BrandLogo';
import { PWAInstallButton } from '../components/fleet/PWAInstallButton';
import { useTenantTheme } from '../hooks/useTenantTheme';
import { useFleetStore } from '../store/useFleetStore';

const DEMO_ACCOUNTS = [
  {
    roleLabel: 'Admin Flota',
    company: 'TransLogística Andina',
    slug: 'translogistica-andina',
    email: 'admin@andina.com',
    password: 'Admin123!',
  },
  {
    roleLabel: 'Mecánico',
    company: 'TransLogística Andina',
    slug: 'translogistica-andina',
    email: 'taller@andina.com',
    password: 'Mecanico123!',
  },
  {
    roleLabel: 'Conductor (Móvil)',
    company: 'TransLogística Andina',
    slug: 'translogistica-andina',
    email: 'conductor@andina.com',
    password: 'Conductor123!',
  },
  {
    roleLabel: 'Admin CargaRápida',
    company: 'CargaRápida Express',
    slug: 'cargarapida-express',
    email: 'admin@cargarapida.mx',
    password: 'Admin123!',
  },
  {
    roleLabel: 'Super Admin',
    company: 'Plataforma Global',
    slug: null,
    email: 'superadmin@fleetcore.io',
    password: 'SuperAdmin123!',
  },
];

export const LoginPage: React.FC = () => {
  const { login, onboardTrial, loadingAuth, authError, clearAuthError } = useFleetStore();
  const { branding, publicTenants, selectedPublicTenant, selectPublicTenantBySlug } = useTenantTheme();

  const [mode, setMode] = useState<'login' | 'trial'>('login');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [brandName, setBrandName] = useState('');
  const [slug, setSlug] = useState('');
  const [adminName, setAdminName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [plan, setPlan] = useState<'starter' | 'pro' | 'enterprise'>('pro');

  const showDemo = import.meta.env.VITE_SHOW_DEMO_CREDENTIALS === 'true';

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    await login(email, password);
  };

  const handleOnboard = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanSlug =
      slug.trim() ||
      brandName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    await onboardTrial({
      brandName,
      slug: cleanSlug,
      adminName,
      contactEmail,
      adminPassword,
      plan,
    });
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 grid lg:grid-cols-12">
      {/* Left Brand & Architecture Panel (Themed dynamically by Tenant) */}
      <div
        className="lg:col-span-7 relative text-white flex flex-col justify-between overflow-hidden min-h-[320px] transition-colors duration-300"
        style={{ backgroundColor: 'var(--primary-color)' }}
      >
        <img
          src="/src/assets/images/fleet_logistics_hero_1796444538937.jpg"
          alt="Patio moderno de mantenimiento vehicular y flotas comerciales"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-40"
        />
        <div
          className="absolute inset-0"
          style={{
            background: `linear-gradient(180deg, color-mix(in srgb, var(--primary-color) 65%, transparent) 0%, color-mix(in srgb, var(--primary-color) 92%, #020617) 100%)`,
          }}
        />

        <div className="relative z-10 p-8 lg:p-12 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <BrandLogo logoUrl={branding.logoUrl} brandName={branding.brandName} size="md" useAccentBackground />
            <div>
              <span className="font-display text-xl font-bold tracking-tight block leading-tight">
                {branding.brandName}
              </span>
              {branding.customDomain ? (
                <span className="text-[11px] font-mono-tabular text-white/75">{branding.customDomain}</span>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-2">
            <PWAInstallButton variant="dark" compact />
            {publicTenants.length > 0 ? (
              <div className="flex items-center gap-2 bg-white/10 backdrop-blur-sm border border-white/20 rounded-lg px-2.5 py-1.5">
              <Building2 className="w-3.5 h-3.5 text-white/80 shrink-0" />
              <select
                aria-label="Seleccionar marca de empresa"
                value={selectedPublicTenant?.slug || '__platform__'}
                onChange={(e) => {
                  const val = e.target.value;
                  selectPublicTenantBySlug(val === '__platform__' ? null : val);
                }}
                className="bg-transparent text-xs font-medium text-white focus:outline-none cursor-pointer"
              >
                {publicTenants.map((t) => (
                  <option key={t.id} value={t.slug} className="text-slate-900 bg-white">
                    {t.brandName}
                  </option>
                ))}
                <option value="__platform__" className="text-slate-900 bg-white">
                  FleetCore OS (Base)
                </option>
              </select>
            </div>
            ) : (
              <span className="text-xs font-medium text-white/80">Multi-Tenant · PostgreSQL + Prisma</span>
            )}
          </div>
        </div>

        <div className="relative z-10 p-8 lg:p-12 max-w-2xl">
          <p
            className="text-xs font-semibold tracking-wider uppercase mb-3"
            style={{ color: 'color-mix(in srgb, var(--secondary-color) 65%, #ffffff)' }}
          >
            Registro y Control de Mantenimientos Vehiculares
          </p>
          <h1 className="font-display text-3xl lg:text-5xl font-bold tracking-tight leading-tight text-balance mb-5">
            Control preventivo, órdenes de taller y rendimiento de combustible en una sola plataforma.
          </h1>
          <div className="grid sm:grid-cols-3 gap-4 pt-4 border-t border-white/15 text-sm text-slate-200">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>Semáforo preventivo por km y fecha con alertas Resend</span>
            </div>
            <div className="flex items-start gap-2.5">
              <Wrench
                className="w-4 h-4 shrink-0 mt-0.5"
                style={{ color: 'color-mix(in srgb, var(--secondary-color) 70%, #ffffff)' }}
              />
              <span>Órdenes de trabajo, repuestos y evidencias en taller</span>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>Entorno white-label aislado por empresa y app móvil</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication & 14-Day Trial Panel */}
      <div className="lg:col-span-5 flex flex-col justify-center p-6 sm:p-10 lg:p-14 bg-white border-l border-slate-200">
        <div className="w-full max-w-md mx-auto">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-8">
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                setMode('login');
              }}
              className={`flex-1 py-2 px-3 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Iniciar Sesión
            </button>
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                setMode('trial');
              }}
              className={`flex-1 py-2 px-3 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                mode === 'trial' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Prueba 14 Días Gratis
            </button>
          </div>

          {authError ? (
            <div className="mb-5 p-3.5 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700">
              {authError}
            </div>
          ) : null}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div className="flex items-center gap-3">
                <BrandLogo logoUrl={branding.logoUrl} brandName={branding.brandName} size="md" />
                <div>
                  <h2 className="font-display text-2xl font-bold text-slate-900 leading-tight">
                    Acceso a {branding.brandName}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Ingresa tus credenciales corporativas asignadas por tu empresa.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Correo electrónico</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="nombre@empresa.com"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg input-tenant-focus"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Contraseña</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg input-tenant-focus"
                />
              </div>

              <button
                type="submit"
                disabled={loadingAuth}
                className="w-full py-2.5 px-4 btn-tenant-primary disabled:opacity-60 text-sm font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{loadingAuth ? 'Verificando acceso...' : 'Entrar al sistema'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              {showDemo ? (
                <div className="pt-6 mt-6 border-t border-slate-200">
                  <p className="text-xs font-semibold text-slate-500 mb-3">
                    Accesos de demostración por rol RBAC
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    {DEMO_ACCOUNTS.map((acc) => (
                      <button
                        key={acc.email}
                        type="button"
                        disabled={loadingAuth}
                        onClick={() => {
                          if (loadingAuth) return;
                          selectPublicTenantBySlug(acc.slug);
                          setEmail(acc.email);
                          setPassword(acc.password);
                          void login(acc.email, acc.password);
                        }}
                        className="text-left p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors input-tenant-focus cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        <div className="text-xs font-semibold text-slate-900">{acc.roleLabel}</div>
                        <div className="text-[11px] text-slate-500 truncate">{acc.company}</div>
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </form>
          ) : (
            <form onSubmit={handleOnboard} className="space-y-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-slate-900">Alta de empresa (14 días Trial)</h2>
                <p className="text-sm text-slate-500 mt-1">
                  Crea un entorno white-label aislado para tu flota con control preventivo y órdenes de trabajo.
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Nombre de la empresa</label>
                <input
                  type="text"
                  required
                  value={brandName}
                  onChange={(e) => {
                    setBrandName(e.target.value);
                    setSlug(
                      e.target.value
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, '-')
                        .replace(/^-+|-+$/g, ''),
                    );
                  }}
                  placeholder="Ej. Transportes del Norte S.A."
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg input-tenant-focus"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Slug URL</label>
                  <input
                    type="text"
                    required
                    value={slug}
                    onChange={(e) => setSlug(e.target.value.toLowerCase())}
                    placeholder="transportes-norte"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg input-tenant-focus"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Plan inicial</label>
                  <select
                    value={plan}
                    onChange={(e) => setPlan(e.target.value as 'starter' | 'pro' | 'enterprise')}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white input-tenant-focus"
                  >
                    <option value="starter">Starter (25 veh.)</option>
                    <option value="pro">Pro (100 veh.)</option>
                    <option value="enterprise">Enterprise (500 veh.)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Nombre del administrador</label>
                <input
                  type="text"
                  required
                  value={adminName}
                  onChange={(e) => setAdminName(e.target.value)}
                  placeholder="Laura Ramírez"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg input-tenant-focus"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Correo corporativo</label>
                <input
                  type="email"
                  required
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  placeholder="flota@empresa.com"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg input-tenant-focus"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Contraseña (mín. 8 caracteres)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={adminPassword}
                  onChange={(e) => setAdminPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg input-tenant-focus"
                />
              </div>

              <button
                type="submit"
                disabled={loadingAuth}
                className="w-full py-2.5 px-4 btn-tenant-secondary disabled:opacity-60 text-sm font-semibold rounded-lg flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{loadingAuth ? 'Creando entorno...' : 'Iniciar prueba de 14 días'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
