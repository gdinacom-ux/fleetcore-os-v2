import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { FUEL_TYPE_LABELS } from '../../lib/formatters';
import { useFleetStore } from '../../store/useFleetStore';
import type { FuelType, SafeUser, Vehicle, VehicleStatus } from '../../types/fleet';

interface EditVehicleModalProps {
  vehicle: Vehicle | null;
  drivers: SafeUser[];
  onClose: () => void;
  onSuccess?: (updated: Vehicle) => void;
}

export const EditVehicleModal: React.FC<EditVehicleModalProps> = ({
  vehicle,
  drivers,
  onClose,
  onSuccess,
}) => {
  const { updateVehicle } = useFleetStore();
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    plate: '',
    brand: '',
    model: '',
    year: String(new Date().getFullYear()),
    vin: '',
    fuelType: 'DIESEL' as FuelType,
    currentOdometer: '0',
    baselineKmPerUnit: '10',
    status: 'ACTIVE' as VehicleStatus,
    assignedDriverId: '',
    notes: '',
  });

  useEffect(() => {
    if (vehicle) {
      setErrorMsg(null);
      setForm({
        plate: vehicle.plate,
        brand: vehicle.brand,
        model: vehicle.model,
        year: String(vehicle.year),
        vin: vehicle.vin,
        fuelType: vehicle.fuelType,
        currentOdometer: String(vehicle.currentOdometer),
        baselineKmPerUnit: String(vehicle.baselineKmPerUnit),
        status: vehicle.status,
        assignedDriverId: vehicle.assignedDriverId || '',
        notes: vehicle.notes || '',
      });
    }
  }, [vehicle]);

  if (!vehicle) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await updateVehicle(vehicle.id, {
        plate: form.plate.trim().toUpperCase(),
        brand: form.brand.trim(),
        model: form.model.trim(),
        year: Number(form.year),
        vin: form.vin.trim().toUpperCase(),
        fuelType: form.fuelType,
        currentOdometer: Number(form.currentOdometer),
        baselineKmPerUnit: Number(form.baselineKmPerUnit),
        status: form.status,
        assignedDriverId: form.assignedDriverId || null,
        notes: form.notes.trim() ? form.notes.trim() : null,
      });
      onSuccess?.(updated);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo actualizar el vehículo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900">Editar Vehículo</h3>
            <p className="text-xs font-mono text-slate-500 mt-0.5">{vehicle.plate}</p>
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
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Placa</label>
              <input
                required
                value={form.plate}
                onChange={(e) => setForm({ ...form, plate: e.target.value.toUpperCase() })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Año</label>
              <input
                type="number"
                required
                min={1980}
                max={2030}
                value={form.year}
                onChange={(e) => setForm({ ...form, year: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Marca</label>
              <input
                required
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Modelo</label>
              <input
                required
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Número VIN / Chasis</label>
            <input
              required
              value={form.vin}
              onChange={(e) => setForm({ ...form, vin: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Combustible</label>
              <select
                value={form.fuelType}
                onChange={(e) => setForm({ ...form, fuelType: e.target.value as FuelType })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {Object.entries(FUEL_TYPE_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Odómetro (km)</label>
              <input
                type="number"
                required
                min={0}
                value={form.currentOdometer}
                onChange={(e) => setForm({ ...form, currentOdometer: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Base km/L</label>
              <input
                type="number"
                step="0.1"
                required
                min={0.1}
                value={form.baselineKmPerUnit}
                onChange={(e) => setForm({ ...form, baselineKmPerUnit: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Estado operativo</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as VehicleStatus })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="ACTIVE">Activo</option>
                <option value="IN_SHOP">En taller</option>
                <option value="INACTIVE">Inactivo</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Conductor principal</label>
              <select
                value={form.assignedDriverId}
                onChange={(e) => setForm({ ...form, assignedDriverId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Sin conductor asignado</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Notas técnicas (opcional)</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              placeholder="Observaciones de la unidad..."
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
