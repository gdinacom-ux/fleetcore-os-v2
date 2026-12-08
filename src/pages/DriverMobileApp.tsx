import React, { useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, Fuel, LogOut, Truck, Wrench } from 'lucide-react';
import { BrandLogo } from '../components/fleet/BrandLogo';
import { PWAInstallButton } from '../components/fleet/PWAInstallButton';
import { useTenantTheme } from '../hooks/useTenantTheme';
import { TRAFFIC_LIGHT_META, VEHICLE_STATUS_META, fileToDataUrl, formatCurrency, formatKm } from '../lib/formatters';
import { useFleetStore } from '../store/useFleetStore';

export const DriverMobileApp: React.FC = () => {
  const { user, tenant, vehicles, maintenancePlans, fuelLogs, workOrders, logout, apiRequest, refreshWorkspaceData } =
    useFleetStore();
  const { branding } = useTenantTheme();
  const [tab, setTab] = useState<'vehicle' | 'fuel' | 'fault'>('vehicle');
  const [selectedVehicleId, setSelectedVehicleId] = useState(vehicles[0]?.id || '');

  const activeVehicle = vehicles.find((v) => v.id === selectedVehicleId) || vehicles[0];

  const [fuelOdometer, setFuelOdometer] = useState('');
  const [fuelVolume, setFuelVolume] = useState('');
  const [fuelCost, setFuelCost] = useState('');
  const [fuelStation, setFuelStation] = useState('');
  const [fuelReceipt, setFuelReceipt] = useState('');

  const [faultTitle, setFaultTitle] = useState('');
  const [faultDesc, setFaultDesc] = useState('');
  const [faultOdometer, setFaultOdometer] = useState('');
  const [faultEvidence, setFaultEvidence] = useState<string[]>([]);

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleUpload = async (file: File, folder: 'fuel-receipts' | 'work-orders') => {
    try {
      const dataUrl = await fileToDataUrl(file);
      const uploaded = await apiRequest<{ url: string }>('/api/uploads/evidence', {
        method: 'POST',
        body: JSON.stringify({ dataUrl, folder }),
      });
      if (folder === 'fuel-receipts') setFuelReceipt(uploaded.url);
      else setFaultEvidence((prev) => [...prev, uploaded.url]);
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Error subiendo foto.' });
    }
  };

  const handleFuelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVehicle) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const created = await apiRequest<{ kmPerUnit?: number | null; isAnomalous: boolean; anomalyReason?: string | null }>(
        '/api/fuel',
        {
          method: 'POST',
          body: JSON.stringify({
            vehicleId: activeVehicle.id,
            odometerKm: Number(fuelOdometer),
            volumeUnits: Number(fuelVolume),
            totalCost: Number(fuelCost),
            stationName: fuelStation || null,
            receiptUrl: fuelReceipt || null,
          }),
        },
      );
      await refreshWorkspaceData();
      setFuelOdometer('');
      setFuelVolume('');
      setFuelCost('');
      setFuelStation('');
      setFuelReceipt('');
      setFeedback({
        type: created.isAnomalous ? 'err' : 'ok',
        text: created.isAnomalous
          ? `Recarga guardada con alerta: ${created.anomalyReason}`
          : `Recarga registrada (${created.kmPerUnit ? `${created.kmPerUnit.toFixed(2)} km/L` : 'Base inicial'}).`,
      });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Error guardando recarga.' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleFaultSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeVehicle) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      await apiRequest('/api/work-orders', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId: activeVehicle.id,
          title: faultTitle,
          failureDescription: faultDesc,
          priority: 'HIGH',
          odometerAtReport: Number(faultOdometer || activeVehicle.currentOdometer),
          evidenceUrls: faultEvidence,
        }),
      });
      await refreshWorkspaceData();
      setFaultTitle('');
      setFaultDesc('');
      setFaultOdometer('');
      setFaultEvidence([]);
      setFeedback({ type: 'ok', text: 'Falla reportada al taller. Se generó una Orden de Trabajo.' });
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'No se pudo enviar el reporte.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col items-center">
      {/* Compact Mobile Header (<= 10% viewport height) */}
      <header
        className="w-full max-w-lg px-4 py-3 flex items-center justify-between sticky top-0 z-30"
        style={{ backgroundColor: 'var(--primary-color)', color: 'var(--primary-foreground)' }}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandLogo logoUrl={branding.logoUrl} brandName={branding.brandName} size="sm" useAccentBackground />
          <div className="truncate">
            <div className="font-display text-sm font-bold leading-tight truncate">{branding.brandName}</div>
            <div className="text-[11px] opacity-80 truncate">Conductor · {user?.name}</div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton variant="dark" compact />
          <button
            type="button"
            onClick={logout}
            className="px-3 py-2 text-xs font-medium bg-white/15 hover:bg-white/25 rounded-lg flex items-center gap-1.5 shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Salir</span>
          </button>
        </div>
      </header>

      <main className="w-full max-w-lg flex-1 p-4 pb-24 space-y-4">
        {vehicles.length > 1 ? (
          <select
            value={activeVehicle?.id || ''}
            onChange={(e) => setSelectedVehicleId(e.target.value)}
            className="w-full px-3.5 py-3 text-sm font-semibold bg-white border border-slate-300 rounded-xl"
          >
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.plate} — {v.brand} {v.model}
              </option>
            ))}
          </select>
        ) : null}

        {feedback ? (
          <div
            className={`p-3.5 rounded-xl border text-sm flex items-start gap-2.5 ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        ) : null}

        {!activeVehicle ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-500">
            No tienes ningún vehículo asignado aún. Solicita la asignación al administrador de tu flota.
          </div>
        ) : null}

        {activeVehicle && tab === 'vehicle' ? (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-mono-tabular text-2xl font-bold text-slate-900">{activeVehicle.plate}</div>
                  <div className="text-sm text-slate-600">
                    {activeVehicle.brand} {activeVehicle.model} · {activeVehicle.year}
                  </div>
                </div>
                <span
                  className={`px-2.5 py-1 text-xs font-semibold rounded border ${
                    VEHICLE_STATUS_META[activeVehicle.status].colorClass
                  }`}
                >
                  {VEHICLE_STATUS_META[activeVehicle.status].label}
                </span>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-sm">
                <span className="text-slate-500">Odómetro actual</span>
                <span className="font-mono-tabular font-bold text-slate-900">
                  {formatKm(activeVehicle.currentOdometer)}
                </span>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
              <h3 className="font-display text-base font-bold text-slate-900">Alertas Preventivas</h3>
              {maintenancePlans.filter((p) => p.vehicleId === activeVehicle.id).length === 0 ? (
                <p className="text-xs text-slate-500">Sin mantenimientos programados.</p>
              ) : (
                <div className="space-y-2.5">
                  {maintenancePlans
                    .filter((p) => p.vehicleId === activeVehicle.id)
                    .map((p) => {
                      const meta = TRAFFIC_LIGHT_META[p.trafficLight];
                      return (
                        <div key={p.id} className="p-3 rounded-lg border border-slate-200 flex items-center justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold text-slate-900">{p.name}</div>
                            <div className="text-xs text-slate-500">{p.statusReason}</div>
                          </div>
                          <span className={`px-2 py-1 text-xs font-semibold rounded border shrink-0 ${meta.colorClass}`}>
                            {meta.label}
                          </span>
                        </div>
                      );
                    })}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5">
              <h3 className="font-display text-base font-bold text-slate-900">Mis Últimas Recargas</h3>
              {fuelLogs.slice(0, 3).map((fl) => (
                <div key={fl.id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 last:border-0">
                  <span className="font-mono-tabular text-slate-700">{formatKm(fl.odometerKm)}</span>
                  <span className="font-mono-tabular text-slate-600">{fl.volumeUnits} L</span>
                  <span className="font-mono-tabular font-semibold text-slate-900">
                    {formatCurrency(fl.totalCost, tenant?.currency)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {activeVehicle && tab === 'fuel' ? (
          <form onSubmit={handleFuelSubmit} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900">Cargar Combustible · {activeVehicle.plate}</h3>
              <p className="text-xs text-slate-500">Odómetro anterior: {formatKm(activeVehicle.currentOdometer)}</p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kilometraje actual</label>
              <input
                type="number"
                required
                min={activeVehicle.currentOdometer}
                value={fuelOdometer}
                onChange={(e) => setFuelOdometer(e.target.value)}
                placeholder={String(activeVehicle.currentOdometer + 300)}
                className="w-full px-3.5 py-3 text-base font-mono border border-slate-300 rounded-xl"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Cantidad ({tenant?.volumeUnit || 'L'})
                </label>
                <input
                  type="number"
                  step="0.1"
                  required
                  min={1}
                  value={fuelVolume}
                  onChange={(e) => setFuelVolume(e.target.value)}
                  placeholder="45.0"
                  className="w-full px-3.5 py-3 text-base font-mono border border-slate-300 rounded-xl"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Costo Total ({tenant?.currency || 'USD'})
                </label>
                <input
                  type="number"
                  step="0.01"
                  required
                  min={1}
                  value={fuelCost}
                  onChange={(e) => setFuelCost(e.target.value)}
                  placeholder="55.00"
                  className="w-full px-3.5 py-3 text-base font-mono border border-slate-300 rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Estación de servicio</label>
              <input
                value={fuelStation}
                onChange={(e) => setFuelStation(e.target.value)}
                placeholder="Nombre de estación"
                className="w-full px-3.5 py-3 text-sm border border-slate-300 rounded-xl"
              />
            </div>

            <label className="w-full py-3 px-4 border border-dashed border-slate-300 rounded-xl flex items-center justify-center gap-2 text-sm font-medium text-slate-700 cursor-pointer hover:bg-slate-50">
              <Camera className="w-5 h-5 text-slate-600" />
              <span>{fuelReceipt ? 'Foto de factura cargada' : 'Tomar / Subir foto de factura'}</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUpload(file, 'fuel-receipts');
                }}
              />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 btn-tenant-primary text-sm font-bold rounded-xl disabled:opacity-60"
            >
              {submitting ? 'Registrando...' : 'Registrar Recarga'}
            </button>
          </form>
        ) : null}

        {activeVehicle && tab === 'fault' ? (
          <form onSubmit={handleFaultSubmit} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900">Reportar Falla · {activeVehicle.plate}</h3>
              <p className="text-xs text-slate-500">Se abrirá automáticamente una Orden de Trabajo para el taller.</p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Resumen de la falla</label>
              <input
                required
                value={faultTitle}
                onChange={(e) => setFaultTitle(e.target.value)}
                placeholder="Ej. Testigo de batería o ruido en suspensión"
                className="w-full px-3.5 py-3 text-sm border border-slate-300 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Detalle observado</label>
              <textarea
                required
                rows={3}
                value={faultDesc}
                onChange={(e) => setFaultDesc(e.target.value)}
                placeholder="Describe qué ocurrió y si puedes continuar la ruta..."
                className="w-full px-3.5 py-3 text-sm border border-slate-300 rounded-xl"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kilometraje actual</label>
              <input
                type="number"
                min={activeVehicle.currentOdometer}
                value={faultOdometer}
                onChange={(e) => setFaultOdometer(e.target.value)}
                placeholder={String(activeVehicle.currentOdometer)}
                className="w-full px-3.5 py-3 text-base font-mono border border-slate-300 rounded-xl"
              />
            </div>

            <label className="w-full py-3 px-4 border border-dashed border-slate-300 rounded-xl flex items-center justify-center gap-2 text-sm font-medium text-slate-700 cursor-pointer hover:bg-slate-50">
              <Camera className="w-5 h-5 text-slate-600" />
              <span>
                {faultEvidence.length > 0 ? `${faultEvidence.length} foto(s) adjunta(s)` : 'Adjuntar foto de la avería'}
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUpload(file, 'work-orders');
                }}
              />
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3.5 bg-red-600 hover:bg-red-700 text-white text-sm font-bold rounded-xl disabled:opacity-60"
            >
              {submitting ? 'Enviando...' : 'Enviar Reporte al Taller'}
            </button>

            {workOrders.length > 0 ? (
              <div className="pt-3 border-t border-slate-100">
                <div className="text-xs font-semibold text-slate-500 mb-2">Reportes recientes</div>
                {workOrders.slice(0, 3).map((wo) => (
                  <div key={wo.id} className="text-xs py-1.5 flex items-center justify-between text-slate-700">
                    <span className="truncate pr-2">{wo.title}</span>
                    <span className="font-mono-tabular font-semibold shrink-0">{wo.status}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </form>
        ) : null}
      </main>

      {/* Bottom Mobile Thumb Navigation */}
      <nav className="w-full max-w-lg fixed bottom-0 bg-white border-t border-slate-200 px-2 py-1.5 pb-safe grid grid-cols-3 gap-1 z-30">
        <button
          type="button"
          onClick={() => setTab('vehicle')}
          className={`min-h-[44px] rounded-lg flex flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
            tab === 'vehicle' ? 'text-slate-900 bg-slate-100' : 'text-slate-500'
          }`}
        >
          <Truck className="w-4 h-4" />
          <span>Mi Unidad</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('fuel')}
          className={`min-h-[44px] rounded-lg flex flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
            tab === 'fuel' ? 'text-sky-700 bg-sky-50' : 'text-slate-500'
          }`}
        >
          <Fuel className="w-4 h-4" />
          <span>Combustible</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('fault')}
          className={`min-h-[44px] rounded-lg flex flex-col items-center justify-center gap-0.5 text-xs font-semibold ${
            tab === 'fault' ? 'text-red-700 bg-red-50' : 'text-slate-500'
          }`}
        >
          <Wrench className="w-4 h-4" />
          <span>Reportar Falla</span>
        </button>
      </nav>
    </div>
  );
};
