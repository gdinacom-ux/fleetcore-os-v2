import React, { useMemo, useState } from 'react';
import { BellRing, CheckCircle2, Clock, Mail, Plus, ShieldAlert, X } from 'lucide-react';
import { TRAFFIC_LIGHT_META, formatCurrency, formatKm, formatShortDate } from '../../lib/formatters';
import { useFleetStore } from '../../store/useFleetStore';
import type { MaintenancePlanWithStatus, TrafficLightState } from '../../types/fleet';

export const PreventiveMaintenanceView: React.FC = () => {
  const { maintenancePlans, maintenanceRecords, vehicles, tenant, user, apiRequest, refreshWorkspaceData } =
    useFleetStore();
  const [lightFilter, setLightFilter] = useState<'ALL' | TrafficLightState>('ALL');
  const [showCreate, setShowCreate] = useState(false);
  const [completingPlan, setCompletingPlan] = useState<MaintenancePlanWithStatus | null>(null);
  const [alertFeedback, setAlertFeedback] = useState<string | null>(null);
  const [sendingAlerts, setSendingAlerts] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [planForm, setPlanForm] = useState({
    vehicleId: vehicles[0]?.id || '',
    name: '',
    description: '',
    intervalKm: '5000',
    intervalDays: '180',
    warningThresholdKm: '500',
    warningThresholdDays: '14',
    notifyDriver: true,
    notifyAdmin: true,
  });

  const [completeForm, setCompleteForm] = useState({
    odometerAtService: '',
    laborCost: '0',
    partsCost: '0',
    performedBy: user?.name || '',
    description: '',
  });

  const filtered = useMemo(
    () =>
      maintenancePlans.filter((p) => {
        if (lightFilter !== 'ALL' && p.trafficLight !== lightFilter) return false;
        return true;
      }),
    [maintenancePlans, lightFilter],
  );

  const counts = useMemo(
    () => ({
      RED: maintenancePlans.filter((p) => p.trafficLight === 'RED').length,
      YELLOW: maintenancePlans.filter((p) => p.trafficLight === 'YELLOW').length,
      GREEN: maintenancePlans.filter((p) => p.trafficLight === 'GREEN').length,
    }),
    [maintenancePlans],
  );

  const handleSendAlerts = async () => {
    setSendingAlerts(true);
    setAlertFeedback(null);
    try {
      const deliveries = await apiRequest<
        Array<{ vehiclePlate: string; trafficLight: string; recipientsCount: number; mocked: boolean }>
      >('/api/maintenance/notify-alerts', {
        method: 'POST',
        body: JSON.stringify({ includeYellow: true }),
      });
      if (deliveries.length === 0) {
        setAlertFeedback('No hay alertas amarillas o rojas pendientes por notificar.');
      } else {
        const mode = deliveries[0].mocked ? 'modo simulación Resend (sin RESEND_API_KEY)' : 'Resend API';
        setAlertFeedback(
          `Se enviaron ${deliveries.length} alertas preventivas a administradores y conductores vía ${mode}.`,
        );
      }
      await refreshWorkspaceData();
    } catch (err) {
      setAlertFeedback(err instanceof Error ? err.message : 'Error enviando alertas.');
    } finally {
      setSendingAlerts(false);
    }
  };

  const handleCreatePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await apiRequest('/api/maintenance/plans', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId: planForm.vehicleId || vehicles[0]?.id,
          name: planForm.name,
          description: planForm.description || null,
          intervalKm: planForm.intervalKm ? Number(planForm.intervalKm) : null,
          intervalDays: planForm.intervalDays ? Number(planForm.intervalDays) : null,
          warningThresholdKm: Number(planForm.warningThresholdKm),
          warningThresholdDays: Number(planForm.warningThresholdDays),
          notifyDriver: planForm.notifyDriver,
          notifyAdmin: planForm.notifyAdmin,
        }),
      });
      await refreshWorkspaceData();
      setShowCreate(false);
      setPlanForm({ ...planForm, name: '', description: '' });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo crear la regla.');
    } finally {
      setSaving(false);
    }
  };

  const handleCompletePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completingPlan) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await apiRequest(`/api/maintenance/plans/${completingPlan.id}/complete`, {
        method: 'POST',
        body: JSON.stringify({
          odometerAtService: Number(completeForm.odometerAtService),
          laborCost: Number(completeForm.laborCost),
          partsCost: Number(completeForm.partsCost),
          performedBy: completeForm.performedBy,
          description: completeForm.description,
        }),
      });
      await refreshWorkspaceData();
      setCompletingPlan(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo registrar el servicio.');
    } finally {
      setSaving(false);
    }
  };

  const isAdmin = user?.role === 'tenant_admin' || user?.role === 'super_admin';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">Mantenimiento Preventivo</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Semáforo automático por kilometraje y calendario con notificaciones vía Resend.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isAdmin ? (
            <>
              <button
                type="button"
                onClick={handleSendAlerts}
                disabled={sendingAlerts}
                className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg flex items-center gap-2 whitespace-nowrap disabled:opacity-60"
              >
                <Mail className="w-4 h-4 text-sky-600" />
                <span>{sendingAlerts ? 'Enviando alertas...' : 'Notificar Alertas (Resend)'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  setPlanForm((f) => ({ ...f, vehicleId: f.vehicleId || vehicles[0]?.id || '' }));
                  setShowCreate(true);
                }}
                className="px-4 py-2 btn-tenant-primary text-xs font-semibold rounded-lg flex items-center gap-2 whitespace-nowrap cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Nueva Regla Preventiva</span>
              </button>
            </>
          ) : null}
        </div>
      </div>

      {alertFeedback ? (
        <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-sm text-sky-900 flex items-center gap-2.5">
          <BellRing className="w-4 h-4 text-sky-700 shrink-0" />
          <span>{alertFeedback}</span>
        </div>
      ) : null}

      {/* Traffic Light Summary Filters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => setLightFilter('ALL')}
          className={`text-left p-4 rounded-xl border transition-colors ${
            lightFilter === 'ALL' ? 'bg-slate-900 text-white border-slate-900' : 'bg-white border-slate-200 hover:bg-slate-50'
          }`}
        >
          <div className={`text-xs font-medium ${lightFilter === 'ALL' ? 'text-slate-300' : 'text-slate-500'}`}>
            Todas las Reglas
          </div>
          <div className="font-mono-tabular text-2xl font-bold mt-1">{maintenancePlans.length}</div>
        </button>

        <button
          type="button"
          onClick={() => setLightFilter('RED')}
          className={`text-left p-4 rounded-xl border transition-colors ${
            lightFilter === 'RED' ? 'bg-red-50 border-red-400' : 'bg-white border-slate-200 hover:bg-red-50/40'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-red-700">
            <ShieldAlert className="w-4 h-4" />
            <span>Rojo · Vencido</span>
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-red-700 mt-1">{counts.RED}</div>
        </button>

        <button
          type="button"
          onClick={() => setLightFilter('YELLOW')}
          className={`text-left p-4 rounded-xl border transition-colors ${
            lightFilter === 'YELLOW' ? 'bg-amber-50 border-amber-400' : 'bg-white border-slate-200 hover:bg-amber-50/40'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-700">
            <Clock className="w-4 h-4" />
            <span>Amarillo · Próximo</span>
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-amber-700 mt-1">{counts.YELLOW}</div>
        </button>

        <button
          type="button"
          onClick={() => setLightFilter('GREEN')}
          className={`text-left p-4 rounded-xl border transition-colors ${
            lightFilter === 'GREEN' ? 'bg-emerald-50 border-emerald-400' : 'bg-white border-slate-200 hover:bg-emerald-50/40'
          }`}
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="w-4 h-4" />
            <span>Verde · Al día</span>
          </div>
          <div className="font-mono-tabular text-2xl font-bold text-emerald-700 mt-1">{counts.GREEN}</div>
        </button>
      </div>

      {/* Plans Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
              <tr>
                <th className="text-left py-3 px-4">Semáforo</th>
                <th className="text-left py-3 px-4">Vehículo</th>
                <th className="text-left py-3 px-4">Regla Preventiva</th>
                <th className="text-left py-3 px-4">Frecuencia</th>
                <th className="text-right py-3 px-4">Próximo Vencimiento</th>
                <th className="text-right py-3 px-4">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((plan) => {
                const meta = TRAFFIC_LIGHT_META[plan.trafficLight];
                return (
                  <tr key={plan.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded border ${meta.colorClass}`}>
                        <span className={`w-2 h-2 rounded-full ${meta.dotColor}`} />
                        <span>{meta.label}</span>
                      </span>
                      <div className="text-xs text-slate-500 mt-1">{plan.statusReason}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-mono-tabular font-bold text-slate-900">{plan.vehiclePlate}</div>
                      <div className="text-xs text-slate-500">
                        {plan.vehicleLabel} · {formatKm(plan.vehicleOdometer || 0)}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium text-slate-900">{plan.name}</div>
                      {plan.description ? <div className="text-xs text-slate-500 max-w-xs truncate">{plan.description}</div> : null}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 font-mono-tabular">
                      {plan.intervalKm ? `Cada ${plan.intervalKm.toLocaleString('es-ES')} km` : ''}
                      {plan.intervalKm && plan.intervalDays ? ' o ' : ''}
                      {plan.intervalDays ? `${plan.intervalDays} días` : ''}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-tabular text-xs text-slate-700">
                      {plan.nextDueKm ? <div>{formatKm(plan.nextDueKm)}</div> : null}
                      {plan.nextDueAt ? <div className="text-slate-500">{formatShortDate(plan.nextDueAt)}</div> : null}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setErrorMsg(null);
                          setCompletingPlan(plan);
                          setCompleteForm({
                            odometerAtService: String(plan.vehicleOdometer || plan.lastPerformedKm),
                            laborCost: '45',
                            partsCost: '60',
                            performedBy: user?.name || 'Taller interno',
                            description: '',
                          });
                        }}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md whitespace-nowrap"
                      >
                        Registrar Servicio
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Recent Maintenance History */}
      {maintenanceRecords.length > 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <h3 className="font-display text-base font-bold text-slate-900 mb-3">Historial Reciente de Servicios</h3>
          <div className="divide-y divide-slate-100">
            {maintenanceRecords.slice(0, 6).map((rec) => (
              <div key={rec.id} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-sm">
                <div>
                  <span className="font-mono-tabular font-semibold text-slate-900 mr-2">{rec.vehiclePlate}</span>
                  <span className="font-medium text-slate-800">{rec.title}</span>
                  <div className="text-xs text-slate-500">
                    {formatShortDate(rec.performedAt)} · {formatKm(rec.odometerAtService)} · Ejecutado por {rec.performedBy}
                  </div>
                </div>
                <div className="font-mono-tabular font-semibold text-slate-900">
                  {formatCurrency(rec.totalCost, tenant?.currency)}
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Create Plan Modal */}
      {showCreate ? (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-slate-900">Programar Regla Preventiva</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            {errorMsg ? (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{errorMsg}</div>
            ) : null}
            <form onSubmit={handleCreatePlan} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Vehículo</label>
                <select
                  required
                  value={planForm.vehicleId}
                  onChange={(e) => setPlanForm({ ...planForm, vehicleId: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.plate} — {v.brand} {v.model} ({formatKm(v.currentOdometer)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Nombre del servicio</label>
                <input
                  required
                  value={planForm.name}
                  onChange={(e) => setPlanForm({ ...planForm, name: e.target.value })}
                  placeholder="Ej. Cambio de aceite y filtro de combustible"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Cada cuántos km</label>
                  <input
                    type="number"
                    min={100}
                    value={planForm.intervalKm}
                    onChange={(e) => setPlanForm({ ...planForm, intervalKm: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">O cada cuántos días</label>
                  <input
                    type="number"
                    min={7}
                    value={planForm.intervalDays}
                    onChange={(e) => setPlanForm({ ...planForm, intervalDays: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Alerta amarilla (km antes)</label>
                  <input
                    type="number"
                    min={50}
                    value={planForm.warningThresholdKm}
                    onChange={(e) => setPlanForm({ ...planForm, warningThresholdKm: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Alerta amarilla (días antes)</label>
                  <input
                    type="number"
                    min={1}
                    value={planForm.warningThresholdDays}
                    onChange={(e) => setPlanForm({ ...planForm, warningThresholdDays: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="flex items-center gap-6 pt-1 text-xs text-slate-700">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={planForm.notifyAdmin}
                    onChange={(e) => setPlanForm({ ...planForm, notifyAdmin: e.target.checked })}
                  />
                  <span>Notificar administrador</span>
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={planForm.notifyDriver}
                    onChange={(e) => setPlanForm({ ...planForm, notifyDriver: e.target.checked })}
                  />
                  <span>Notificar conductor</span>
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-3">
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
                  {saving ? 'Guardando...' : 'Crear Regla'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Complete Preventive Service Modal */}
      {completingPlan ? (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Cerrar Servicio · {completingPlan.vehiclePlate}
              </h3>
              <button
                type="button"
                onClick={() => setCompletingPlan(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {errorMsg ? (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{errorMsg}</div>
            ) : null}
            <form onSubmit={handleCompletePlan} className="space-y-3.5">
              <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-200">
                Regla: <strong className="text-slate-900">{completingPlan.name}</strong>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Odómetro al realizar servicio (km)</label>
                <input
                  type="number"
                  required
                  min={0}
                  value={completeForm.odometerAtService}
                  onChange={(e) => setCompleteForm({ ...completeForm, odometerAtService: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mano de obra</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={completeForm.laborCost}
                    onChange={(e) => setCompleteForm({ ...completeForm, laborCost: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Insumos / Repuestos</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={completeForm.partsCost}
                    onChange={(e) => setCompleteForm({ ...completeForm, partsCost: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Responsable / Taller</label>
                <input
                  required
                  value={completeForm.performedBy}
                  onChange={(e) => setCompleteForm({ ...completeForm, performedBy: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCompletingPlan(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 disabled:opacity-60"
                >
                  {saving ? 'Registrando...' : 'Confirmar y Reprogramar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
};
