import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarCheck,
  Fuel,
  LayoutDashboard,
  LogOut,
  Menu,
  Palette,
  Truck,
  Users,
  Wrench,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/fleet/BrandLogo';
import { BrandingSettingsView } from '../components/fleet/BrandingSettingsView';
import { ExecutiveDashboardView } from '../components/fleet/ExecutiveDashboardView';
import { FuelControlView } from '../components/fleet/FuelControlView';
import { PreventiveMaintenanceView } from '../components/fleet/PreventiveMaintenanceView';
import { PWAInstallButton } from '../components/fleet/PWAInstallButton';
import { TeamManagementView } from '../components/fleet/TeamManagementView';
import { VehiclesInventoryView } from '../components/fleet/VehiclesInventoryView';
import { WorkOrdersView } from '../components/fleet/WorkOrdersView';
import { useTenantTheme } from '../hooks/useTenantTheme';
import { daysUntil } from '../lib/formatters';
import { useFleetStore } from '../store/useFleetStore';

type TabKey = 'dashboard' | 'vehicles' | 'maintenance' | 'work-orders' | 'fuel' | 'team' | 'branding';

interface WorkspaceShellProps {
  initialTab?: TabKey;
}

export const WorkspaceShell: React.FC<WorkspaceShellProps> = ({ initialTab }) => {
  const { user, tenant, logout, impersonatorSession, exitImpersonation } = useFleetStore();
  const { branding } = useTenantTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const isAdmin = user?.role === 'tenant_admin';
  const [activeTab, setActiveTab] = useState<TabKey>(initialTab ?? (isAdmin ? 'dashboard' : 'work-orders'));
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (location.pathname === '/settings/branding' && isAdmin) {
      setActiveTab('branding');
    } else if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [location.pathname, initialTab, isAdmin]);

  const handleSelectTab = (tab: TabKey) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
    if (tab === 'branding') {
      if (location.pathname !== '/settings/branding') navigate('/settings/branding');
    } else if (location.pathname === '/settings/branding') {
      navigate('/workspace');
    }
  };

  const navItems = useMemo(() => {
    const items: Array<{ id: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
      { id: 'dashboard', label: 'Panel Ejecutivo', icon: LayoutDashboard },
      { id: 'vehicles', label: 'Flotas y Vehículos', icon: Truck },
      { id: 'maintenance', label: 'Preventivo (Semáforo)', icon: CalendarCheck },
      { id: 'work-orders', label: 'Órdenes de Trabajo', icon: Wrench },
      { id: 'fuel', label: 'Combustible', icon: Fuel },
    ];
    if (isAdmin) {
      items.push({ id: 'team', label: 'Equipo y Roles', icon: Users });
      items.push({ id: 'branding', label: 'Marca y Apariencia', icon: Palette });
    }
    return items;
  }, [isAdmin]);

  const currentLabel = navItems.find((i) => i.id === activeTab)?.label || 'Panel';
  const trialDaysLeft = tenant?.status === 'TRIAL' ? Math.max(0, daysUntil(tenant.trialEndsAt)) : null;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-white border-r border-slate-200 shrink-0 no-print">
        <div className="p-5 border-b border-slate-200 flex items-center gap-3">
          <BrandLogo logoUrl={branding.logoUrl} brandName={branding.brandName} size="md" />
          <div className="min-w-0">
            <div className="font-display text-base font-bold text-slate-900 truncate">
              {branding.brandName}
            </div>
            <div className="text-xs text-slate-500 truncate">
              {user?.role === 'mechanic' ? 'Taller / Mecánico' : 'Administración de Flota'}
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                style={
                  active
                    ? { backgroundColor: 'var(--primary-color)', color: 'var(--primary-foreground)' }
                    : undefined
                }
                className={`w-full px-3.5 py-2.5 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap cursor-pointer ${
                  active ? 'shadow-sm' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-3">
          {trialDaysLeft !== null ? (
            <div
              className="p-3 rounded-lg border text-xs"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--secondary-color) 10%, #ffffff)',
                borderColor: 'color-mix(in srgb, var(--secondary-color) 30%, #e2e8f0)',
                color: '#0f172a',
              }}
            >
              <div className="font-semibold">Periodo Trial Activo</div>
              <div className="opacity-80 mt-0.5">{trialDaysLeft} días restantes de prueba</div>
            </div>
          ) : null}

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 truncate">{user?.name}</div>
              <div className="text-[11px] text-slate-500 truncate">{user?.email}</div>
            </div>
            <button
              type="button"
              onClick={logout}
              title="Cerrar sesión"
              className="p-2 text-slate-500 hover:text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileMenuOpen(false)} />
          <div className="relative z-10 w-64 bg-white h-full p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-200 mb-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <BrandLogo logoUrl={branding.logoUrl} brandName={branding.brandName} size="sm" />
                  <span className="font-display font-bold text-slate-900 truncate">{branding.brandName}</span>
                </div>
                <button type="button" onClick={() => setMobileMenuOpen(false)}>
                  <X className="w-5 h-5 text-slate-500" />
                </button>
              </div>
              <div className="space-y-1">
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectTab(item.id)}
                      style={
                        active
                          ? { backgroundColor: 'var(--primary-color)', color: 'var(--primary-foreground)' }
                          : undefined
                      }
                      className={`w-full px-3 py-2.5 rounded-lg text-sm font-medium flex items-center gap-3 ${
                        active ? '' : 'text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="button"
              onClick={logout}
              className="w-full py-2.5 px-3 text-xs font-semibold text-red-700 bg-red-50 rounded-lg flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" />
              <span>Cerrar Sesión</span>
            </button>
          </div>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {impersonatorSession ? (
          <div className="bg-slate-900 text-white px-6 py-2 text-xs flex flex-wrap items-center justify-between gap-3 no-print">
            <span>
              Vista de soporte como Admin de Flota · SuperAdmin:{' '}
              <strong className="font-semibold">{impersonatorSession.user.email}</strong>
            </span>
            <button
              type="button"
              onClick={() => {
                void exitImpersonation().then(() => navigate('/super-admin'));
              }}
              className="px-3 py-1 bg-white text-slate-900 hover:bg-slate-100 rounded-md font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Volver a SuperAdmin</span>
            </button>
          </div>
        ) : null}
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-4 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs text-slate-500 flex items-center gap-2 truncate">
              <span className="font-semibold text-slate-800 truncate">{branding.brandName}</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold truncate" style={{ color: 'var(--secondary-color)' }}>
                {currentLabel}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <PWAInstallButton variant="outline" compact />
            <span className="text-xs text-slate-500 hidden sm:inline">
              {user?.role === 'tenant_admin' ? 'Rol: Admin Flota' : 'Rol: Mecánico'}
            </span>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' ? <ExecutiveDashboardView onNavigateTab={(t) => handleSelectTab(t as TabKey)} /> : null}
          {activeTab === 'vehicles' ? <VehiclesInventoryView /> : null}
          {activeTab === 'maintenance' ? <PreventiveMaintenanceView /> : null}
          {activeTab === 'work-orders' ? <WorkOrdersView /> : null}
          {activeTab === 'fuel' ? <FuelControlView /> : null}
          {activeTab === 'team' && isAdmin ? <TeamManagementView /> : null}
          {activeTab === 'branding' && isAdmin ? <BrandingSettingsView /> : null}
        </main>
      </div>
    </div>
  );
};
