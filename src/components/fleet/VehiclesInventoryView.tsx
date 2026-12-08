import React, { useMemo, useState } from 'react';
import { CheckCircle2, Gauge, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { FUEL_TYPE_LABELS, VEHICLE_STATUS_META, formatKm } from '../../lib/formatters';
import { useFleetStore } from '../../store/useFleetStore';
import type { FuelType, Vehicle, VehicleStatus } from '../../types/fleet';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { EditVehicleModal } from './EditVehicleModal';

export const VehiclesInventoryView: React.FC = () => {
  const { vehicles, teamUsers, user, apiRequest, refreshWorkspaceData, deleteVehicle } = useFleetStore();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | VehicleStatus>('ALL');
  const [showCreate, setShowCreate] = useState(false);
  const [editingOdometer, setEditingOdometer] = useState<Vehicle | null>(null);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [deletingVehicle, setDeletingVehicle] = useState<Vehicle | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [newOdometer, setNewOdometer] = useState('');
  const [newStatus, setNewStatus] = useState<VehicleStatus>('ACTIVE');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    plate: '',
    brand: '',
    model: '',
    year: String(new Date().getFullYear()),
    vin: '',
    fuelType: 'DIESEL' as FuelType,
    currentOdometer: '0',
    baselineKmPerUnit: '9.5',
    assignedDriverId: '',
    notes: '',
  });

  const drivers = useMemo(() => teamUsers.filter((u) => u.role === 'driver' && u.active), [teamUsers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return vehicles.filter((v) => {
      if (statusFilter !== 'ALL' && v.status !== statusFilter) return false;
      if (!q) return true;
      return (
        v.plate.toLowerCase().includes(q) ||
        v.brand.toLowerCase().includes(q) ||
        v.model.toLowerCase().includes(q) ||
        v.vin.toLowerCase().includes(q)
      );
    });
  }, [vehicles, search, statusFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await apiRequest('/api/vehicles', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          year: Number(form.year),
          currentOdometer: Number(form.currentOdometer),
          baselineKmPerUnit: Number(form.baselineKmPerUnit),
          assignedDriverId: form.assignedDriverId || null,
        }),
      });
      await refreshWorkspaceData();
      setShowCreate(false);
      setForm({
        plate: '',
        brand: '',
        model: '',
        year: String(new Date().getFullYear()),
        vin: '',
        fuelType: 'DIESEL',
        currentOdometer: '0',
        baselineKmPerUnit: '9.5',
        assignedDriverId: '',
        notes: '',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error registrando vehículo.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveOdometer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOdometer) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      await apiRequest(`/api/vehicles/${editingOdometer.id}/odometer`, {
        method: 'PATCH',
        body: JSON.stringify({
          currentOdometer: Number(newOdometer),
          status: newStatus,
        }),
      });
      await refreshWorkspaceData();
      setEditingOdometer(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo actualizar el odómetro.');
    } finally {
      setSaving(false);
    }
  };

  const isAdmin = user?.role === 'tenant_admin' || user?.role === 'super_admin';

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">Flota y Vehículos</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Inventario activo, kilometraje actualizado y conductores asignados por empresa.
          </p>
        </div>

        {isAdmin ? (
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              setShowCreate(true);
            }}
            className="px-4 py-2 btn-tenant-primary text-xs font-semibold rounded-lg flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Registrar Vehículo</span>
          </button>
        ) : null}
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

      {/* Filters Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar placa, marca, modelo o VIN..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg input-tenant-focus"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {(['ALL', 'ACTIVE', 'IN_SHOP', 'INACTIVE'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'ALL' ? 'Todos' : VEHICLE_STATUS_META[st].label}
            </button>
          ))}
        </div>
      </div>

      {/* Inventory Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No se encontraron vehículos que coincidan con el filtro seleccionado.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="text-left py-3 px-4">Placa / VIN</th>
                  <th className="text-left py-3 px-4">Vehículo</th>
                  <th className="text-left py-3 px-4">Combustible</th>
                  <th className="text-right py-3 px-4">Odómetro</th>
                  <th className="text-left py-3 px-4">Conductor Principal</th>
                  <th className="text-left py-3 px-4">Estado</th>
                  <th className="text-right py-3 px-4">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((v) => {
                  const statusMeta = VEHICLE_STATUS_META[v.status];
                  return (
                    <tr key={v.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-mono-tabular font-bold text-slate-900">{v.plate}</div>
                        <div className="font-mono-tabular text-xs text-slate-500">{v.vin}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">
                          {v.brand} {v.model}
                        </div>
                        <div className="text-xs text-slate-500">
                          Modelo {v.year} · Base {v.baselineKmPerUnit} km/L
                        </div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">{FUEL_TYPE_LABELS[v.fuelType]}</td>
                      <td className="py-3 px-4 text-right font-mono-tabular font-semibold text-slate-900">
                        {formatKm(v.currentOdometer)}
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {v.assignedDriverName || <span className="text-slate-400">Sin asignar</span>}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-xs font-medium rounded border ${statusMeta.colorClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setErrorMsg(null);
                              setEditingOdometer(v);
                              setNewOdometer(String(v.currentOdometer));
                              setNewStatus(v.status);
                            }}
                            title="Actualizar kilometraje"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap cursor-pointer"
                          >
                            <Gauge className="w-3.5 h-3.5" />
                            <span>Actualizar km</span>
                          </button>
                          {isAdmin ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setEditingVehicle(v)}
                                title={`Editar vehículo ${v.plate}`}
                                aria-label={`Editar vehículo ${v.plate}`}
                                className="p-1.5 text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 hover:text-slate-900 rounded-md cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletingVehicle(v)}
                                title={`Eliminar vehículo ${v.plate}`}
                                aria-label={`Eliminar vehículo ${v.plate}`}
                                className="p-1.5 text-red-600 bg-white border border-red-200 hover:bg-red-50 hover:text-red-700 rounded-md cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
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

      {/* Create Vehicle Modal */}
      {showCreate ? (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-lg p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-slate-900">Registrar Nuevo Vehículo</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            {errorMsg ? (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{errorMsg}</div>
            ) : null}
            <form onSubmit={handleCreate} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Placa</label>
                  <input
                    required
                    value={form.plate}
                    onChange={(e) => setForm({ ...form, plate: e.target.value.toUpperCase() })}
                    placeholder="KTR-408"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Año</label>
                  <input
                    type="number"
                    required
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
                    placeholder="Chevrolet"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Modelo</label>
                  <input
                    required
                    value={form.model}
                    onChange={(e) => setForm({ ...form, model: e.target.value })}
                    placeholder="NQR 9.2T"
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
                  placeholder="9GDNQR920PB004812"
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
                    value={form.baselineKmPerUnit}
                    onChange={(e) => setForm({ ...form, baselineKmPerUnit: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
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
                      {d.name} ({d.email})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
                >
                  {saving ? 'Guardando...' : 'Guardar Vehículo'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Update Odometer & Status Modal */}
      {editingOdometer ? (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-slate-900">
                Actualizar {editingOdometer.plate}
              </h3>
              <button
                type="button"
                onClick={() => setEditingOdometer(null)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {errorMsg ? (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{errorMsg}</div>
            ) : null}
            <form onSubmit={handleSaveOdometer} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Odómetro actual (anterior: {formatKm(editingOdometer.currentOdometer)})
                </label>
                <input
                  type="number"
                  required
                  min={editingOdometer.currentOdometer}
                  value={newOdometer}
                  onChange={(e) => setNewOdometer(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              {isAdmin ? (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Estado operativo</label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as VehicleStatus)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="ACTIVE">Activo</option>
                    <option value="IN_SHOP">En taller</option>
                    <option value="INACTIVE">Inactivo</option>
                  </select>
                </div>
              ) : null}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingOdometer(null)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60"
                >
                  {saving ? 'Actualizando...' : 'Guardar Cambios'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <EditVehicleModal
        vehicle={editingVehicle}
        drivers={drivers}
        onClose={() => setEditingVehicle(null)}
        onSuccess={(updated) => setStatusNotice(`Vehículo ${updated.plate} actualizado correctamente.`)}
      />

      <ConfirmDeleteModal
        open={Boolean(deletingVehicle)}
        title="Eliminar Vehículo"
        entityLabel={deletingVehicle ? `${deletingVehicle.plate} · ${deletingVehicle.brand} ${deletingVehicle.model}` : ''}
        description="Esta acción eliminará permanentemente el vehículo de la base de datos junto con sus planes preventivos, órdenes de trabajo y registros históricos asociados."
        confirmText="Eliminar vehículo"
        onClose={() => setDeletingVehicle(null)}
        onConfirm={async () => {
          if (!deletingVehicle) return;
          const plate = deletingVehicle.plate;
          await deleteVehicle(deletingVehicle.id);
          setStatusNotice(`Vehículo ${plate} eliminado del inventario.`);
        }}
      />
    </div>
  );
};
