import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useFleetStore } from '../../store/useFleetStore';
import type {
  MaintenanceType,
  SafeUser,
  Vehicle,
  WorkOrder,
  WorkOrderPriority,
  WorkOrderStatus,
} from '../../types/fleet';

interface EditWorkOrderModalProps {
  workOrder: WorkOrder | null;
  vehicles: Vehicle[];
  mechanics: SafeUser[];
  isAdmin: boolean;
  onClose: () => void;
  onSuccess?: (updated: WorkOrder) => void;
}

export const EditWorkOrderModal: React.FC<EditWorkOrderModalProps> = ({
  workOrder,
  vehicles,
  mechanics,
  isAdmin,
  onClose,
  onSuccess,
}) => {
  const { updateWorkOrder, tenant } = useFleetStore();
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    vehicleId: '',
    title: '',
    failureDescription: '',
    maintenanceType: 'CORRECTIVE' as MaintenanceType,
    priority: 'MEDIUM' as WorkOrderPriority,
    status: 'PENDING' as WorkOrderStatus,
    odometerAtReport: '0',
    assignedMechanicId: '',
    externalWorkshop: '',
    laborCost: '0',
    resolutionNotes: '',
  });

  useEffect(() => {
    if (workOrder) {
      setErrorMsg(null);
      setForm({
        vehicleId: workOrder.vehicleId,
        title: workOrder.title,
        failureDescription: workOrder.failureDescription,
        maintenanceType: workOrder.maintenanceType,
        priority: workOrder.priority,
        status: workOrder.status,
        odometerAtReport: String(workOrder.odometerAtReport),
        assignedMechanicId: workOrder.assignedMechanicId || '',
        externalWorkshop: workOrder.externalWorkshop || '',
        laborCost: String(workOrder.laborCost),
        resolutionNotes: workOrder.resolutionNotes || '',
      });
    }
  }, [workOrder]);

  if (!workOrder) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      const payload: Parameters<typeof updateWorkOrder>[1] = {
        vehicleId: form.vehicleId,
        title: form.title.trim(),
        failureDescription: form.failureDescription.trim(),
        maintenanceType: form.maintenanceType,
        priority: form.priority,
        status: form.status,
        odometerAtReport: Number(form.odometerAtReport),
        externalWorkshop: form.externalWorkshop.trim() ? form.externalWorkshop.trim() : null,
        laborCost: Number(form.laborCost),
        resolutionNotes: form.resolutionNotes.trim() ? form.resolutionNotes.trim() : null,
      };
      if (isAdmin) {
        payload.assignedMechanicId = form.assignedMechanicId || null;
      }
      const updated = await updateWorkOrder(workOrder.id, payload);
      onSuccess?.(updated);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo actualizar la orden de trabajo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-xl p-6 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900">Editar Orden de Trabajo</h3>
            <p className="text-xs font-mono text-slate-500 mt-0.5">{workOrder.code}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg ? (
          <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{errorMsg}</div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Vehículo</label>
              <select
                required
                value={form.vehicleId}
                onChange={(e) => setForm({ ...form, vehicleId: e.target.value })}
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

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Título de la falla / trabajo</label>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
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
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tipo</label>
              <select
                value={form.maintenanceType}
                onChange={(e) => setForm({ ...form, maintenanceType: e.target.value as MaintenanceType })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="CORRECTIVE">Correctivo</option>
                <option value="PREVENTIVE">Preventivo</option>
                <option value="INSPECTION">Inspección</option>
              </select>
            </div>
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Estado</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as WorkOrderStatus })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="PENDING">Pendiente</option>
                <option value="IN_PROGRESS">En proceso</option>
                <option value="COMPLETED">Completado</option>
                <option value="CANCELLED">Cancelado</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {isAdmin ? (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mecánico asignado</label>
                <select
                  value={form.assignedMechanicId}
                  onChange={(e) => setForm({ ...form, assignedMechanicId: e.target.value })}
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
              <label className="block text-xs font-medium text-slate-700 mb-1">Taller externo</label>
              <input
                value={form.externalWorkshop}
                onChange={(e) => setForm({ ...form, externalWorkshop: e.target.value })}
                placeholder="Opcional"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mano de obra ({tenant?.currency || 'USD'})</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={form.laborCost}
                onChange={(e) => setForm({ ...form, laborCost: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notas de resolución</label>
            <textarea
              rows={2}
              value={form.resolutionNotes}
              onChange={(e) => setForm({ ...form, resolutionNotes: e.target.value })}
              placeholder="Diagnóstico o detalle de reparación..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Guardando...' : 'Guardar Cambios'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
