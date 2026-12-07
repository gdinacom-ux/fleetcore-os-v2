import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  Globe,
  ImagePlus,
  Loader2,
  Palette,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { getAccessibleForeground, useTenantTheme } from '../../hooks/useTenantTheme';
import { fileToDataUrl } from '../../lib/formatters';
import { useFleetStore } from '../../store/useFleetStore';
import { BrandLogo } from './BrandLogo';
import { RestoreBackupSection } from './RestoreBackupSection';

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/svg+xml',
]);

const THEME_PRESETS = [
  { label: 'Andina Clásico', primary: '#0f172a', secondary: '#2563eb' },
  { label: 'Carga Express', primary: '#1e1b4b', secondary: '#0284c7' },
  { label: 'Logística Verde', primary: '#064e3b', secondary: '#10b981' },
  { label: 'Flota Industrial', primary: '#1c1917', secondary: '#ea580c' },
];

export const BrandingSettingsView: React.FC = () => {
  const { user, tenant, platformTenants, updateTenantBranding, downloadDatabaseBackup } = useFleetStore();
  const { setLivePreviewBranding, refreshPublicTenants } = useTenantTheme();

  const isSuperAdmin = user?.role === 'super_admin';
  const [selectedTenantId, setSelectedTenantId] = useState<string>(
    tenant?.id || platformTenants[0]?.id || '',
  );

  const activeTargetTenant = useMemo(() => {
    if (isSuperAdmin) {
      return platformTenants.find((t) => t.id === selectedTenantId) || platformTenants[0] || null;
    }
    return tenant;
  }, [isSuperAdmin, platformTenants, selectedTenantId, tenant]);

  const [brandName, setBrandName] = useState(activeTargetTenant?.brandName || 'FleetCore OS');
  const [primaryColor, setPrimaryColor] = useState(activeTargetTenant?.primaryColor || '#0f172a');
  const [secondaryColor, setSecondaryColor] = useState(activeTargetTenant?.secondaryColor || '#2563eb');
  const [customDomain, setCustomDomain] = useState(activeTargetTenant?.customDomain || '');

  const [pendingLogoDataUrl, setPendingLogoDataUrl] = useState<string | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);

  const [pendingFaviconDataUrl, setPendingFaviconDataUrl] = useState<string | null>(null);
  const [removeFavicon, setRemoveFavicon] = useState(false);

  const [saving, setSaving] = useState(false);
  const [exportingBackup, setExportingBackup] = useState<'tenant' | 'global' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!activeTargetTenant) return;
    setBrandName(activeTargetTenant.brandName || 'FleetCore OS');
    setPrimaryColor(activeTargetTenant.primaryColor || '#0f172a');
    setSecondaryColor(activeTargetTenant.secondaryColor || '#2563eb');
    setCustomDomain(activeTargetTenant.customDomain || '');
    setPendingLogoDataUrl(null);
    setRemoveLogo(false);
    setPendingFaviconDataUrl(null);
    setRemoveFavicon(false);
  }, [activeTargetTenant?.id]);

  const effectiveLogoUrl = removeLogo
    ? null
    : pendingLogoDataUrl ?? activeTargetTenant?.logoUrl ?? null;

  const effectiveFaviconUrl = removeFavicon
    ? null
    : pendingFaviconDataUrl ?? activeTargetTenant?.faviconUrl ?? null;

  // Live preview directly reflected on :root CSS custom properties
  useEffect(() => {
    setLivePreviewBranding({
      brandName: brandName.trim() || 'FleetCore OS',
      primaryColor,
      secondaryColor,
      logoUrl: effectiveLogoUrl,
      faviconUrl: effectiveFaviconUrl,
      customDomain: customDomain.trim() || null,
    });
  }, [brandName, primaryColor, secondaryColor, effectiveLogoUrl, effectiveFaviconUrl, customDomain, setLivePreviewBranding]);

  useEffect(() => {
    return () => {
      setLivePreviewBranding(null);
    };
  }, [setLivePreviewBranding]);

  const handleImageSelect = async (file: File, kind: 'logo' | 'favicon') => {
    setFeedback(null);
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      setFeedback({
        type: 'err',
        text: 'Formato no permitido. Solo se aceptan imágenes PNG, JPG, SVG o WebP.',
      });
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setFeedback({
        type: 'err',
        text: 'El archivo excede el límite de 2 MB.',
      });
      return;
    }
    try {
      const dataUrl = await fileToDataUrl(file);
      if (kind === 'logo') {
        setPendingLogoDataUrl(dataUrl);
        setRemoveLogo(false);
      } else {
        setPendingFaviconDataUrl(dataUrl);
        setRemoveFavicon(false);
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo procesar el archivo.',
      });
    }
  };

  const handleReset = () => {
    if (!activeTargetTenant) return;
    setBrandName(activeTargetTenant.brandName || 'FleetCore OS');
    setPrimaryColor(activeTargetTenant.primaryColor || '#0f172a');
    setSecondaryColor(activeTargetTenant.secondaryColor || '#2563eb');
    setCustomDomain(activeTargetTenant.customDomain || '');
    setPendingLogoDataUrl(null);
    setRemoveLogo(false);
    setPendingFaviconDataUrl(null);
    setRemoveFavicon(false);
    setFeedback(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTargetTenant) return;
    setSaving(true);
    setFeedback(null);

    try {
      const updated = await updateTenantBranding({
        ...(isSuperAdmin ? { targetTenantId: activeTargetTenant.id } : {}),
        brandName: brandName.trim(),
        primaryColor,
        secondaryColor,
        customDomain: customDomain.trim() ? customDomain.trim().toLowerCase() : null,
        ...(pendingLogoDataUrl ? { logoDataUrl: pendingLogoDataUrl } : {}),
        ...(removeLogo ? { removeLogo: true } : {}),
        ...(pendingFaviconDataUrl ? { faviconDataUrl: pendingFaviconDataUrl } : {}),
        ...(removeFavicon ? { removeFavicon: true } : {}),
      });

      setPendingLogoDataUrl(null);
      setRemoveLogo(false);
      setPendingFaviconDataUrl(null);
      setRemoveFavicon(false);
      setBrandName(updated.brandName);
      setPrimaryColor(updated.primaryColor);
      setSecondaryColor(updated.secondaryColor);
      setCustomDomain(updated.customDomain || '');
      await refreshPublicTenants();

      setFeedback({
        type: 'ok',
        text: 'Identidad visual guardada y aplicada en tiempo real para toda tu organización.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudieron guardar los cambios de marca.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleExportBackup = async (scope: 'tenant' | 'global') => {
    if (!activeTargetTenant && scope === 'tenant') return;
    setExportingBackup(scope);
    setFeedback(null);
    try {
      const result = await downloadDatabaseBackup(
        scope === 'global'
          ? { scope: 'global' }
          : isSuperAdmin && activeTargetTenant
            ? { tenantId: activeTargetTenant.id, scope: 'tenant' }
            : undefined,
      );
      const kb = Math.max(1, Math.round(result.sizeBytes / 1024));
      setFeedback({
        type: 'ok',
        text: `Respaldo generado y descargado correctamente: ${result.filename} (${kb} KB).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'No se pudo exportar la copia de seguridad.',
      });
    } finally {
      setExportingBackup(null);
    }
  };

  if (!activeTargetTenant) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600">
        No hay una empresa seleccionada para configurar la identidad visual.
      </div>
    );
  }

  const previewPrimaryFg = getAccessibleForeground(primaryColor);
  const previewSecondaryFg = getAccessibleForeground(secondaryColor);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900">Identidad Visual y Marca Blanca</h1>
          <p className="text-sm text-slate-500 mt-1">
            Personaliza el logotipo corporativo, colores de sistema y dominio de acceso para{' '}
            <span className="font-semibold text-slate-800">{activeTargetTenant.brandName}</span>.
          </p>
        </div>

        {isSuperAdmin && platformTenants.length > 0 ? (
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">Empresa (Tenant):</label>
            <select
              value={activeTargetTenant.id}
              onChange={(e) => setSelectedTenantId(e.target.value)}
              className="px-3 py-2 text-sm font-medium bg-white border border-slate-300 rounded-lg input-tenant-focus"
            >
              {platformTenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.brandName} ({t.slug})
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {feedback ? (
        <div
          className={`p-4 rounded-xl border text-sm flex items-start gap-3 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Configuration Form */}
        <form onSubmit={handleSave} className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <ImagePlus className="w-4 h-4 text-slate-700" />
              <h2 className="font-display text-base font-bold text-slate-900">Logotipo e Icono Corporativo</h2>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-5">
              <div className="w-24 h-24 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-center p-2 shrink-0 overflow-hidden">
                {effectiveLogoUrl ? (
                  <img
                    src={effectiveLogoUrl}
                    alt="Vista previa del logotipo"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <BrandLogo brandName={brandName} size="lg" />
                )}
              </div>

              <div className="space-y-2.5 flex-1">
                <div className="text-xs text-slate-600">
                  Sube el logotipo de tu empresa o taller. Se valida por magic-bytes en el servidor y se almacena en{' '}
                  <span className="font-mono-tabular font-semibold text-slate-800">
                    tenant-assets/{activeTargetTenant.id}/logo.png
                  </span>
                  .
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <label className="px-3.5 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 cursor-pointer inline-flex items-center gap-2 whitespace-nowrap">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Subir Logo (PNG, JPG, SVG, WebP · máx 2MB)</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleImageSelect(file, 'logo');
                        e.target.value = '';
                      }}
                    />
                  </label>

                  {effectiveLogoUrl ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPendingLogoDataUrl(null);
                        setRemoveLogo(true);
                      }}
                      className="px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Quitar logo</span>
                    </button>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden p-1">
                  {effectiveFaviconUrl ? (
                    <img
                      src={effectiveFaviconUrl}
                      alt="Favicon"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-[10px] font-mono-tabular text-slate-400">ICO</span>
                  )}
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-800">Favicon personalizado (opcional)</div>
                  <div className="text-[11px] text-slate-500">Se muestra en la pestaña del navegador</div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <label className="px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer whitespace-nowrap">
                  <span>Cambiar favicon</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleImageSelect(file, 'favicon');
                      e.target.value = '';
                    }}
                  />
                </label>
                {effectiveFaviconUrl ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPendingFaviconDataUrl(null);
                      setRemoveFavicon(true);
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 rounded-lg"
                  >
                    Restaurar
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
              <Globe className="w-4 h-4 text-slate-700" />
              <h2 className="font-display text-base font-bold text-slate-900">Identidad Nominal y Dominio</h2>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nombre comercial (brandName)
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={brandName}
                  onChange={(e) => setBrandName(e.target.value)}
                  placeholder="Ej. TransLogística Andina"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg input-tenant-focus"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Dominio personalizado (customDomain)
                </label>
                <input
                  type="text"
                  value={customDomain}
                  onChange={(e) => setCustomDomain(e.target.value)}
                  placeholder="flota.tuempresa.com"
                  className="w-full px-3.5 py-2.5 text-sm font-mono-tabular border border-slate-300 rounded-lg input-tenant-focus"
                />
              </div>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Palette className="w-4 h-4 text-slate-700" />
                <h2 className="font-display text-base font-bold text-slate-900">Paleta de Colores Dinámica</h2>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {THEME_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setPrimaryColor(preset.primary);
                      setSecondaryColor(preset.secondary);
                    }}
                    className="px-2 py-1 text-[11px] font-medium border border-slate-200 rounded-md hover:bg-slate-50 flex items-center gap-1.5"
                    title={preset.label}
                  >
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: preset.primary }} />
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: preset.secondary }} />
                    <span className="hidden xl:inline text-slate-600">{preset.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Color Primario (--primary-color)
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(primaryColor) ? primaryColor : '#0f172a'}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="w-11 h-10 p-0.5 rounded-lg border border-slate-300 bg-white cursor-pointer"
                  />
                  <input
                    type="text"
                    required
                    pattern="^#[0-9a-fA-F]{6}$"
                    value={primaryColor}
                    onChange={(e) => setPrimaryColor(e.target.value)}
                    className="flex-1 px-3 py-2 text-sm font-mono-tabular uppercase bg-white border border-slate-300 rounded-lg input-tenant-focus"
                  />
                </div>
                <p className="text-[11px] text-slate-500">Sidebar activo, cabecera móvil y botones principales.</p>
              </div>

              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Color Secundario / Acento (--secondary-color)
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={/^#[0-9a-fA-F]{6}$/.test(secondaryColor) ? secondaryColor : '#2563eb'}
                    onChange={(e) => setSecondaryColor(e.target.value)}
                    className="w-11 h-10 p-0.5 rounded-lg border border-slate-300 bg-white cursor-pointer"
                  />
                  <input
                    type="text"
                    required
                    pattern="^#[0-9a-fA-F]{6}$"
                    value={secondaryColor}
                    onChange={(e) => setSecondaryColor(e.target.value)}
                    className="flex-1 px-3 py-2 text-sm font-mono-tabular uppercase bg-white border border-slate-300 rounded-lg input-tenant-focus"
                  />
                </div>
                <p className="text-[11px] text-slate-500">Foco de inputs, acciones de acento y destacados en Login.</p>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleReset}
              disabled={saving}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center gap-2 whitespace-nowrap"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Descartar cambios</span>
            </button>

            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 text-sm font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-60 shadow-sm cursor-pointer"
              style={{ backgroundColor: primaryColor, color: previewPrimaryFg }}
            >
              <Save className="w-4 h-4" />
              <span>{saving ? 'Guardando identidad...' : 'Guardar y Aplicar Cambios'}</span>
            </button>
          </div>
        </form>

        {/* Live Interactive Preview */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <span className="font-display text-sm font-bold text-slate-900">Vista Previa en Tiempo Real</span>
              <span className="text-[11px] font-mono-tabular text-slate-500">{activeTargetTenant.slug}</span>
            </div>

            <div className="p-5 space-y-5 bg-slate-50">
              {/* Mock Sidebar Header */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Barra Lateral & Navegación
                </div>
                <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
                  <BrandLogo logoUrl={effectiveLogoUrl} brandName={brandName} size="md" />
                  <div className="min-w-0">
                    <div className="font-display text-sm font-bold text-slate-900 truncate">
                      {brandName || 'FleetCore OS'}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">
                      {customDomain || `${activeTargetTenant.slug}.fleetcore.app`}
                    </div>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <div
                    className="px-3 py-2 rounded-lg text-xs font-semibold flex items-center justify-between"
                    style={{ backgroundColor: primaryColor, color: previewPrimaryFg }}
                  >
                    <span>Panel Ejecutivo</span>
                    <span className="text-[10px] opacity-80">Activo</span>
                  </div>
                  <div className="px-3 py-2 rounded-lg text-xs font-medium text-slate-600 bg-slate-50">
                    Flotas y Vehículos
                  </div>
                </div>
              </div>

              {/* Mock CTA & Focus Components */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Botones CTA & Pantalla de Acceso
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    className="px-4 py-2 rounded-lg text-xs font-semibold"
                    style={{ backgroundColor: primaryColor, color: previewPrimaryFg }}
                  >
                    Botón Primario
                  </button>
                  <button
                    type="button"
                    className="px-4 py-2 rounded-lg text-xs font-semibold"
                    style={{ backgroundColor: secondaryColor, color: previewSecondaryFg }}
                  >
                    Acción Secundaria
                  </button>
                </div>
                <div>
                  <input
                    type="text"
                    readOnly
                    value="Campo con anillo de foco dinámico"
                    className="w-full px-3 py-2 text-xs border rounded-lg bg-white text-slate-700"
                    style={{
                      borderColor: secondaryColor,
                      boxShadow: `0 0 0 2px ${secondaryColor}33`,
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Database Backup Card */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
                  <DatabaseBackup className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Respaldar Base de Datos
                  </h2>
                  <p className="text-xs text-slate-500">
                    Exportación JSON estructurada y verificada por rol
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                <ShieldCheck className="w-3 h-3" />
                <span>RBAC</span>
              </span>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Genera una copia de seguridad portátil con vehículos, planes preventivos, historiales de mantenimiento,
              órdenes de trabajo, repuestos, cargas de combustible, auditoría y usuarios de{' '}
              <span className="font-semibold text-slate-800">{activeTargetTenant.brandName}</span> (sin contraseñas ni
              hashes sensibles).
            </p>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                disabled={exportingBackup !== null}
                onClick={() => void handleExportBackup('tenant')}
                className="flex-1 px-4 py-2.5 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed shadow-sm"
                style={{ backgroundColor: primaryColor, color: previewPrimaryFg }}
              >
                {exportingBackup === 'tenant' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Compilando respaldo...</span>
                  </>
                ) : (
                  <>
                    <Download className="w-4 h-4" />
                    <span>Exportar Copia de Seguridad (.json)</span>
                  </>
                )}
              </button>

              {isSuperAdmin ? (
                <button
                  type="button"
                  disabled={exportingBackup !== null}
                  onClick={() => void handleExportBackup('global')}
                  className="px-4 py-2.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {exportingBackup === 'global' ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Exportando global...</span>
                    </>
                  ) : (
                    <>
                      <DatabaseBackup className="w-4 h-4" />
                      <span>Respaldo Global</span>
                    </>
                  )}
                </button>
              ) : null}
            </div>
          </div>

          <RestoreBackupSection
            targetTenant={activeTargetTenant}
            isSuperAdmin={isSuperAdmin}
            primaryColor={primaryColor}
            primaryFg={previewPrimaryFg}
            onSuccess={(_result, message) => {
              void refreshPublicTenants();
              setFeedback({ type: 'ok', text: message });
            }}
            onError={(message) => {
              setFeedback({ type: 'err', text: message });
            }}
          />
        </div>
      </div>
    </div>
  );
};
