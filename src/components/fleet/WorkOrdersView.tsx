import React, { useMemo, useState } from 'react';
import { Camera, CheckCircle2, Pencil, Plus, Trash2, Wrench, X } from 'lucide-react';
import {
  PRIORITY_LABELS,
  WORK_ORDER_STATUS_META,
  fileToDataUrl,
  formatCurrency,
  formatKm,
  formatShortDate,
} from '../../lib/formatters';
import { useFleetStore } from '../../store/useFleetStore';
import type { SparePart, WorkOrder, WorkOrderPriority, WorkOrderStatus } from '../../types/fleet';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { EditSparePartModal } from './EditSparePartModal';
import { EditWorkOrderModal } from './EditWorkOrderModal';

export const WorkOrdersView: React.FC = () => {
  const {
    workOrders,
    vehicles,
    teamUsers,
    tenant,
    user,
    apiRequest,
    refreshWorkspaceData,
    deleteWorkOrder,
    deleteSparePart,
  } = useFleetStore();
  const [statusFilter, setStatusFilter] = useState<'ALL' | WorkOrderStatus>('ALL');
  const [showCreate, setShowCreate] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [editingOrder, setEditingOrder] = useState<WorkOrder | null>(null);
  const [deletingOrder, setDeletingOrder] = useState<WorkOrder | null>(null);
  const [editingPart, setEditingPart] = useState<SparePart | null>(null);
  const [deletingPart, setDeletingPart] = useState<SparePart | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    vehicleId: vehicles[0]?.id || '',
    title: '',
    failureDescription: '',
    priority: 'MEDIUM' as WorkOrderPriority,
    odometerAtReport: String(vehicles[0]?.currentOdometer || 0),
    assignedMechanicId: '',
    externalWorkshop: '',
    evidenceUrls: [] as string[],
  });

  const [partForm, setPartForm] = useState({
    sku: '',
    name: '',
    category: 'Frenos',
    quantity: '1',
    unitCost: '0',
    supplier: '',
  });

  const [laborEdit, setLaborEdit] = useState('');
  const [resolutionEdit, setResolutionEdit] = useState('');

  const mechanics = useMemo(() => teamUsers.filter((u) => u.role === 'mechanic' && u.active), [teamUsers]);
  const selectedOrder: WorkOrder | null = useMemo(
    () => workOrders.find((w) => w.id === selectedOrderId) || null,
    [workOrders, selectedOrderId],
  );

  const filtered = useMemo(
    () => workOrders.filter((w) => (statusFilter === 'ALL' ? true : w.status === statusFilter)),
    [workOrders, statusFilter],
  );

  const handleEvidenceFile = async (file: File, target: 'create' | 'detail') => {
    try {
      const dataUrl = await fileToDataUrl(file);
      const uploaded = await apiRequest<{ url: string }>('/api/uploads/evidence', {
        method: 'POST',
        body: JSON.stringify({ dataUrl, folder: 'work-orders' }),
      });
      if (target === 'create') {
        setForm((prev) => ({ ...prev, evidenceUrls: [...prev.evidenceUrls, uploaded.url] }));
      } else if (selectedOrder) {
        await apiRequest(`/api/work-orders/${selectedOrder.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ evidenceUrls: [...selectedOrder.evidenceUrls, uploaded.url] }),
        });
        await refreshWorkspaceData();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo cargar la foto de evidencia.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await apiRequest('/api/work-orders', {
        method: 'POST',
        body: JSON.stringify({
          vehicleId: form.vehicleId || vehicles[0]?.id,
          title: form.title,
          failureDescription: form.failureDescription,
          priority: form.priority,
          odometerAtReport: Number(form.odometerAtReport),
          assignedMechanicId: form.assignedMechanicId || null,
          externalWorkshop: form.externalWorkshop || null,
          evidenceUrls: form.evidenceUrls,
        }),
      });
      await refreshWorkspaceData();
      setShowCreate(false);
      setForm({
        vehicleId: vehicles[0]?.id || '',
        title: '',
        failureDescription: '',
        priority: 'MEDIUM',
        odometerAtReport: String(vehicles[0]?.currentOdometer || 0),
        assignedMechanicId: '',
        externalWorkshop: '',
        evidenceUrls: [],
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error creando orden de trabajo.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateOrder = async (patch: Record<string, unknown>) => {
    if (!selectedOrder) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await apiRequest(`/api/work-orders/${selectedOrder.id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      await refreshWorkspaceData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error actualizando orden.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddPart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await apiRequest(`/api/work-orders/${selectedOrder.id}/parts`, {
        method: 'POST',
        body: JSON.stringify({
          sku: partForm.sku || null,
          name: partForm.name,
          category: partForm.category,
          quantity: Number(partForm.quantity),
          unitCost: Number(partForm.unitCost),
          supplier: partForm.supplier || null,
        }),
      });
      await refreshWorkspaceData();
      setPartForm({ sku: '', name: '', category: 'Frenos', quantity: '1', unitCost: '0', supplier: '' });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error agregando repuesto.');
    } finally {
      setSaving(false);
    }
  };

  const isAdmin = user?.role === 'tenant_admin' || user?.role === 'super_admin';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">Mantenimiento Correctivo y Órdenes de Trabajo</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Reporte de averías, asignación a mecánico o taller externo, repuestos y evidencias fotográficas.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            const firstVeh = vehicles[0];
            setForm((f) => ({
              ...f,
              vehicleId: f.vehicleId || firstVeh?.id || '',
              odometerAtReport: String(firstVeh?.currentOdometer || 0),
            }));
            setShowCreate(true);
          }}
          className="px-4 py-2 btn-tenant-primary text-xs font-semibold rounded-lg flex items-center gap-2 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Nueva Orden de Trabajo</span>
        </button>
      </div>

      {statusNotice ? (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{statusNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : null}

      {/* Filter Bar */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        {(['ALL', 'PENDING', 'IN_PROGRESS', 'COMPLETED'] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {st === 'ALL' ? 'Todas' : WORK_ORDER_STATUS_META[st].label}
          </button>
        ))}
      </div>

      {/* Orders Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No hay órdenes de trabajo en esta categoría.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="text-left py-3 px-4">Orden</th>
                  <th className="text-left py-3 px-4">Vehículo</th>
                  <th className="text-left py-3 px-4">Falla Reportada</th>
                  <th className="text-left py-3 px-4">Responsable</th>
                  <th className="text-left py-3 px-4">Estado</th>
                  <th className="text-right py-3 px-4">Costo Total</th>
                  <th className="text-right py-3 px-4">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((wo) => {
                  const stMeta = WORK_ORDER_STATUS_META[wo.status];
                  return (
                    <tr key={wo.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-mono-tabular font-bold text-slate-900">{wo.code}</div>
                        <div className="text-xs text-slate-500">
                          {PRIORITY_LABELS[wo.priority]} · {formatShortDate(wo.createdAt)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono-tabular font-semibold text-slate-900">{wo.vehiclePlate}</div>
                        <div className="text-xs text-slate-500">{formatKm(wo.odometerAtReport)}</div>
                      </td>
                      <td className="py-3 px-4 max-w-xs">
                        <div className="font-medium text-slate-900 truncate">{wo.title}</div>
                        <div className="text-xs text-slate-500 truncate">{wo.failureDescription}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700">
                        {wo.assignedMechanicName || wo.externalWorkshop || (
                          <span className="text-slate-400">Sin asignar</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-flex px-2 py-0.5 text-xs font-medium rounded border ${stMeta.colorClass}`}>
                          {stMeta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                        {formatCurrency(wo.totalCost, tenant?.currency)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setErrorMsg(null);
                              setSelectedOrderId(wo.id);
                              setLaborEdit(String(wo.laborCost));
                              setResolutionEdit(wo.resolutionNotes || '');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md whitespace-nowrap cursor-pointer"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                            <span>Gestionar</span>
                          </button>
                          {isAdmin || (user?.role === 'mechanic' && wo.assignedMechanicId === user.id) ? (
                            <button
                              type="button"
                              onClick={() => setEditingOrder(wo)}
                              title={`Editar orden ${wo.code}`}
                              aria-label={`Editar orden ${wo.code}`}
                              className="p-1.5 text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 hover:text-slate-900 rounded-md cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          ) : null}
                          {isAdmin ? (
                            <button
                              type="button"
                              onClick={() => setDeletingOrder(wo)}
                              title={`Eliminar orden ${wo.code}`}
                              aria-label={`Eliminar orden ${wo.code}`}
                              className="p-1.5 text-red-600 bg-white border border-red-200 hover:bg-red-50 hover:text-red-700 rounded-md cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create Work Order Modal */}
      {showCreate ? (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-slate-900">Abrir Orden de Trabajo</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            {errorMsg ? (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{errorMsg}</div>
            ) : null}
            <form onSubmit={handleCreate} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Vehículo afectado</label>
                <select
                  required
                  value={form.vehicleId}
                  onChange={(e) => {
                    const v = vehicles.find((item) => item.id === e.target.value);
                    setForm({
                      ...form,
                      vehicleId: e.target.value,
                      odometerAtReport: String(v?.currentOdometer || 0),
                    });
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {vehicles.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.plate} — {v.brand} {v.model}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Título de la falla / trabajo</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Ej. Pérdida de presión en frenos traseros"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Descripción detallada</label>
                <textarea
                  required
                  rows={3}
                  value={form.failureDescription}
                  onChange={(e) => setForm({ ...form, failureDescription: e.target.value })}
                  placeholder="Describe ruidos, testigos en tablero o síntomas reportados..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Prioridad</label>
                  <select
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value as WorkOrderPriority })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="LOW">Baja</option>
                    <option value="MEDIUM">Media</option>
                    <option value="HIGH">Alta</option>
                    <option value="URGENT">Urgente</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Odómetro al reportar (km)</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={form.odometerAtReport}
                    onChange={(e) => setForm({ ...form, odometerAtReport: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mecánico interno</label>
                  <select
                    value={form.assignedMechanicId}
                    onChange={(e) => setForm({ ...form, assignedMechanicId: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Por asignar</option>
                    {mechanics.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">O taller externo</label>
                  <input
                    value={form.externalWorkshop}
                    onChange={(e) => setForm({ ...form, externalWorkshop: e.target.value })}
                    placeholder="Opcional"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Foto de avería / repuesto (opcional)</label>
                <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                  <Camera className="w-4 h-4 text-slate-600" />
                  <span>Adjuntar imagen</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleEvidenceFile(file, 'create');
                    }}
                  />
                </label>
                {form.evidenceUrls.length > 0 ? (
                  <p className="text-xs text-emerald-700 mt-1">{form.evidenceUrls.length} foto(s) adjunta(s)</p>
                ) : null}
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
                  {saving ? 'Creando...' : 'Crear Orden'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Work Order Detail & Spare Parts Modal */}
      {selectedOrder ? (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl p-6 max-h-[92vh] overflow-y-auto space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-mono-tabular text-slate-500">
                  {selectedOrder.code} · {selectedOrder.vehiclePlate} ({selectedOrder.vehicleLabel})
                </div>
                <h3 className="font-display text-xl font-bold text-slate-900 mt-0.5">{selectedOrder.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrderId(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {errorMsg ? (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{errorMsg}</div>
            ) : null}

            <p className="text-sm text-slate-700 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
              {selectedOrder.failureDescription}
            </p>

            {/* Status & Assignment Controls */}
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Estado de la orden</label>
                <select
                  value={selectedOrder.status}
                  disabled={saving}
                  onChange={(e) => void handleUpdateOrder({ status: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="PENDING">Pendiente</option>
                  <option value="IN_PROGRESS">En proceso (pone vehículo en taller)</option>
                  <option value="COMPLETED">Completado (libera vehículo)</option>
                  <option value="CANCELLED">Cancelado</option>
                </select>
              </div>

              {isAdmin ? (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mecánico asignado</label>
                  <select
                    value={selectedOrder.assignedMechanicId || ''}
                    disabled={saving}
                    onChange={(e) => void handleUpdateOrder({ assignedMechanicId: e.target.value || null })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Sin asignar</option>
                    {mechanics.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mano de obra ({tenant?.currency})</label>
                <div className="flex gap-1.5">
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={laborEdit}
                    onChange={(e) => setLaborEdit(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleUpdateOrder({ laborCost: Number(laborEdit), resolutionNotes: resolutionEdit })}
                    className="px-3 py-2 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800 whitespace-nowrap"
                  >
                    Guardar
                  </button>
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Notas de diagnóstico / reparación</label>
              <textarea
                rows={2}
                value={resolutionEdit}
                onChange={(e) => setResolutionEdit(e.target.value)}
                onBlur={() => {
                  if (resolutionEdit !== (selectedOrder.resolutionNotes || '')) {
                    void handleUpdateOrder({ resolutionNotes: resolutionEdit });
                  }
                }}
                placeholder="Detalle técnico del trabajo ejecutado..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            {/* Spare Parts Table */}
            <div className="border-t border-slate-200 pt-4">
              <div className="flex items-center justify-between mb-3">
                <h4 className="font-display text-sm font-bold text-slate-900">Repuestos Utilizados</h4>
                <div className="text-xs font-mono-tabular text-slate-600">
                  Repuestos: <strong>{formatCurrency(selectedOrder.partsCost, tenant?.currency)}</strong> · Total Orden:{' '}
                  <strong className="text-slate-900">{formatCurrency(selectedOrder.totalCost, tenant?.currency)}</strong>
                </div>
              </div>

              {selectedOrder.spareParts.length > 0 ? (
                <div className="border border-slate-200 rounded-lg overflow-hidden mb-3">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 text-slate-500">
                      <tr>
                        <th className="text-left py-2 px-3">Repuesto</th>
                        <th className="text-right py-2 px-3">Cant.</th>
                        <th className="text-right py-2 px-3">Unit.</th>
                        <th className="text-right py-2 px-3">Subtotal</th>
                        <th className="text-right py-2 px-3">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedOrder.spareParts.map((sp) => {
                        const canEditParts =
                          isAdmin ||
                          (user?.role === 'mechanic' && selectedOrder.assignedMechanicId === user.id);
                        return (
                          <tr key={sp.id}>
                            <td className="py-2 px-3">
                              <span className="font-medium text-slate-900">{sp.name}</span>
                              {sp.sku ? <span className="ml-2 font-mono text-slate-400">{sp.sku}</span> : null}
                            </td>
                            <td className="py-2 px-3 text-right font-mono-tabular">{sp.quantity}</td>
                            <td className="py-2 px-3 text-right font-mono-tabular">
                              {formatCurrency(sp.unitCost, tenant?.currency)}
                            </td>
                            <td className="py-2 px-3 text-right font-mono-tabular font-semibold">
                              {formatCurrency(sp.totalCost, tenant?.currency)}
                            </td>
                            <td className="py-2 px-3 text-right">
                              {canEditParts ? (
                                <div className="inline-flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setEditingPart(sp)}
                                    title={`Editar repuesto ${sp.name}`}
                                    aria-label={`Editar repuesto ${sp.name}`}
                                    className="p-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setDeletingPart(sp)}
                                    title={`Eliminar repuesto ${sp.name}`}
                                    aria-label={`Eliminar repuesto ${sp.name}`}
                                    className="p-1 text-red-600 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : null}

              <form onSubmit={handleAddPart} className="grid grid-cols-12 gap-2">
                <input
                  required
                  value={partForm.name}
                  onChange={(e) => setPartForm({ ...partForm, name: e.target.value })}
                  placeholder="Nombre del repuesto..."
                  className="col-span-5 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
                <input
                  value={partForm.sku}
                  onChange={(e) => setPartForm({ ...partForm, sku: e.target.value })}
                  placeholder="SKU"
                  className="col-span-2 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
                <input
                  type="number"
                  required
                  min={0.1}
                  step="0.1"
                  value={partForm.quantity}
                  onChange={(e) => setPartForm({ ...partForm, quantity: e.target.value })}
                  placeholder="Cant."
                  className="col-span-2 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
                <input
                  type="number"
                  required
                  min={0}
                  step="0.01"
                  value={partForm.unitCost}
                  onChange={(e) => setPartForm({ ...partForm, unitCost: e.target.value })}
                  placeholder="Costo"
                  className="col-span-2 px-2.5 py-1.5 text-xs font-mono border border-slate-300 rounded-lg"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="col-span-1 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg hover:bg-slate-800"
                >
                  +
                </button>
              </form>
            </div>

            {/* Evidence Photos */}
            <div className="border-t border-slate-200 pt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                {selectedOrder.evidenceUrls.map((url, idx) => (
                  <img
                    key={idx}
                    src={url}
                    alt={`Evidencia orden ${selectedOrder.code}`}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 object-cover rounded-lg border border-slate-200"
                  />
                ))}
                {selectedOrder.evidenceUrls.length === 0 ? (
                  <span className="text-xs text-slate-400">Sin fotografías de evidencia aún.</span>
                ) : null}
              </div>

              <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium border border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                <Camera className="w-4 h-4 text-slate-600" />
                <span>Subir Comprobante / Foto</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleEvidenceFile(file, 'detail');
                  }}
                />
              </label>
            </div>
          </div>
        </div>
      ) : null}

      <EditWorkOrderModal
        workOrder={editingOrder}
        vehicles={vehicles}
        mechanics={mechanics}
        isAdmin={isAdmin}
        onClose={() => setEditingOrder(null)}
        onSuccess={(updated) => setStatusNotice(`Orden ${updated.code} actualizada correctamente.`)}
      />

      <EditSparePartModal
        sparePart={editingPart}
        onClose={() => setEditingPart(null)}
        onSuccess={() => setStatusNotice('Repuesto actualizado y costos recalculados.')}
      />

      <ConfirmDeleteModal
        open={Boolean(deletingOrder)}
        title="Eliminar Orden de Trabajo"
        entityLabel={deletingOrder ? `${deletingOrder.code} · ${deletingOrder.title}` : ''}
        description="Se eliminará permanentemente esta orden de trabajo junto con todos sus repuestos asociados en la base de datos."
        confirmText="Eliminar orden"
        onClose={() => setDeletingOrder(null)}
        onConfirm={async () => {
          if (!deletingOrder) return;
          const code = deletingOrder.code;
          const id = deletingOrder.id;
          await deleteWorkOrder(id);
          if (selectedOrderId === id) {
            setSelectedOrderId(null);
          }
          setStatusNotice(`Orden ${code} eliminada.`);
        }}
      />

      <ConfirmDeleteModal
        open={Boolean(deletingPart)}
        title="Eliminar Repuesto"
        entityLabel={deletingPart ? `${deletingPart.name} (${deletingPart.quantity} und.)` : ''}
        description="Al eliminar este repuesto se descontará automáticamente de los costos de repuestos y del total de la orden de trabajo."
        confirmText="Eliminar repuesto"
        onClose={() => setDeletingPart(null)}
        onConfirm={async () => {
          if (!deletingPart) return;
          const partName = deletingPart.name;
          await deleteSparePart(deletingPart.workOrderId, deletingPart.id);
          setStatusNotice(`Repuesto "${partName}" eliminado de la orden.`);
        }}
      />
    </div>
  );
};
