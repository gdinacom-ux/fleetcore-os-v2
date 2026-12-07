import React, { useMemo, useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, Fuel, Plus, X } from 'lucide-react';
import { fileToDataUrl, formatCurrency, formatKm, formatShortDate } from '../../lib/formatters';
import { useFleetStore } from '../../store/useFleetStore';

export const FuelControlView: React.FC = () => {
  const { fuelLogs, vehicles, tenant, user, apiRequest, refreshWorkspaceData } = useFleetStore();
  const [vehicleFilter, setVehicleFilter] = useState('ALL');
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    vehicleId: vehicles[0]?.id || '',
    odometerKm: String((vehicles[0]?.currentOdometer || 0) + 350),
    volumeUnits: '45',
    totalCost: '54',
    stationName: '',
    receiptUrl: '',
    notes: '',
  });

  const filtered = useMemo(
    () => fuelLogs.filter((f) => (vehicleFilter === 'ALL' ? true : f.vehicleId === vehicleFilter)),
    [fuelLogs, vehicleFilter],
  );

  const anomalyCount = useMemo(() => filtered.filter((f) => f.isAnomalous).length, [filtered]);

  const handleReceiptUpload = async (file: File) => {
    try {
      const dataUrl = await fileToDataUrl(file);
      const uploaded = await apiRequest<{ url: string }>('/api/uploads/evidence', {
        method: 'POST',
        body: JSON.stringify({ dataUrl, folder: 'fuel-receipts' }),
      });
      setForm((prev) => ({ ...prev, receiptUrl: uploaded.url }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo adjuntar la factura.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await apiRequest('/api/fuel', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId: form.vehicleId || vehicles[0]?.id,
          odometerKm: Number(form.odometerKm),
          volumeUnits: Number(form.volumeUnits),
          totalCost: Number(form.totalCost),
          stationName: form.stationName || null,
          receiptUrl: form.receiptUrl || null,
          notes: form.notes || null,
        }),
      });
      await refreshWorkspaceData();
      setShowCreate(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error registrando recarga.');
    } finally {
      setSaving(false);
    }
  };

  const canCreate = user?.role === 'tenant_admin' || user?.role === 'driver' || user?.role === 'super_admin';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">Control de Combustible y Eficiencia</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Cálculo automático de km por litro/galón y detección de consumos sospechosos frente a línea base.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={vehicleFilter}
            onChange={(e) => setVehicleFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-300 rounded-lg"
          >
            <option value="ALL">Todos los vehículos</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.plate} — {v.brand} {v.model}
              </option>
            ))}
          </select>

          {canCreate ? (
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                const v = vehicles[0];
                setForm({
                  vehicleId: v?.id || '',
                  odometerKm: String((v?.currentOdometer || 0) + 350),
                  volumeUnits: '45',
                  totalCost: '54',
                  stationName: '',
                  receiptUrl: '',
                  notes: '',
                });
                setShowCreate(true);
              }}
              className="px-4 py-2 btn-tenant-primary text-xs font-semibold rounded-lg flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Registrar Recarga</span>
            </button>
          ) : null}
        </div>
      </div>

      {anomalyCount > 0 ? (
        <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-center gap-3 text-sm text-red-800">
          <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
          <span>
            Se detectaron <strong>{anomalyCount} recarga(s) anómala(s)</strong> con rendimiento 25% o más por debajo del
            estándar del vehículo.
          </span>
        </div>
      ) : null}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
              <tr>
                <th className="text-left py-3 px-4">Fecha / Estación</th>
                <th className="text-left py-3 px-4">Vehículo / Conductor</th>
                <th className="text-right py-3 px-4">Odómetro / Recorrido</th>
                <th className="text-right py-3 px-4">Volumen</th>
                <th className="text-right py-3 px-4">Costo Total</th>
                <th className="text-right py-3 px-4">Rendimiento</th>
                <th className="text-left py-3 px-4">Auditoría</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((log) => (
                <tr key={log.id} className={log.isAnomalous ? 'bg-red-50/40' : 'hover:bg-slate-50/70'}>
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{formatShortDate(log.loggedAt)}</div>
                    <div className="text-xs text-slate-500">{log.stationName || 'Estación sin especificar'}</div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-mono-tabular font-bold text-slate-900">{log.vehiclePlate}</div>
                    <div className="text-xs text-slate-500">{log.driverName || 'Flota'}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono-tabular">
                    <div className="text-slate-900">{formatKm(log.odometerKm)}</div>
                    <div className="text-xs text-slate-500">+{log.distanceKm.toLocaleString('es-ES')} km</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono-tabular text-slate-700">
                    {log.volumeUnits.toFixed(1)} {tenant?.volumeUnit || 'L'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                    {formatCurrency(log.totalCost, tenant?.currency)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono-tabular font-bold">
                    {log.kmPerUnit ? (
                      <span className={log.isAnomalous ? 'text-red-700' : 'text-emerald-700'}>
                        {log.kmPerUnit.toFixed(2)} km/{tenant?.volumeUnit || 'L'}
                      </span>
                    ) : (
                      <span className="text-slate-400">Base</span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    {log.isAnomalous ? (
                      <div className="text-xs text-red-700 max-w-xs">
                        <span className="inline-flex items-center gap-1 font-semibold">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          <span>Anómalo</span>
                        </span>
                        <div className="text-[11px] mt-0.5">{log.anomalyReason}</div>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Normal</span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Fuel Log Modal */}
      {showCreate ? (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Fuel className="w-5 h-5 text-sky-600" />
                <h3 className="font-display text-lg font-bold text-slate-900">Registrar Recarga de Combustible</h3>
              </div>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg ? (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{errorMsg}</div>
            ) : null}

            <form onSubmit={handleCreate} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Vehículo</label>
                <select
                  required
                  value={form.vehicleId}
                  onChange={(e) => {
                    const v = vehicles.find((item) => item.id === e.target.value);
                    setForm({
                      ...form,
                      vehicleId: e.target.value,
                      odometerKm: String((v?.currentOdometer || 0) + 350),
                    });
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.plate} — Actual: {formatKm(v.currentOdometer)}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Odómetro al tanquear (km)</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={form.odometerKm}
                  onChange={(e) => setForm({ ...form, odometerKm: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Cantidad ({tenant?.volumeUnit || 'L'})
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    required
                    min={0.1}
                    value={form.volumeUnits}
                    onChange={(e) => setForm({ ...form, volumeUnits: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Costo Total ({tenant?.currency || 'USD'})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    min={0.1}
                    value={form.totalCost}
                    onChange={(e) => setForm({ ...form, totalCost: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Estación de servicio</label>
                <input
                  value={form.stationName}
                  onChange={(e) => setForm({ ...form, stationName: e.target.value })}
                  placeholder="Ej. Estación Terpel Autopista"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                  <Camera className="w-4 h-4 text-slate-600" />
                  <span>{form.receiptUrl ? 'Factura adjuntada' : 'Foto de factura (opcional)'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleReceiptUpload(file);
                    }}
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
                >
                  {saving ? 'Calculando...' : 'Guardar Recarga'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
};
