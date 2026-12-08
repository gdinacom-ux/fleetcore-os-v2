import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useFleetStore } from '../../store/useFleetStore';
import type { SparePart } from '../../types/fleet';

interface EditSparePartModalProps {
  sparePart: SparePart | null;
  onClose: () => void;
  onSuccess?: () => void;
}

export const EditSparePartModal: React.FC<EditSparePartModalProps> = ({
  sparePart,
  onClose,
  onSuccess,
}) => {
  const { updateSparePart, tenant } = useFleetStore();
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: '',
    sku: '',
    category: 'General',
    quantity: '1',
    unitCost: '0',
    supplier: '',
  });

  useEffect(() => {
    if (sparePart) {
      setErrorMsg(null);
      setForm({
        name: sparePart.name,
        sku: sparePart.sku || '',
        category: sparePart.category || 'General',
        quantity: String(sparePart.quantity),
        unitCost: String(sparePart.unitCost),
        supplier: sparePart.supplier || '',
      });
    }
  }, [sparePart]);

  if (!sparePart) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await updateSparePart(sparePart.workOrderId, sparePart.id, {
        name: form.name.trim(),
        sku: form.sku.trim() ? form.sku.trim() : null,
        category: form.category.trim() || 'General',
        quantity: Number(form.quantity),
        unitCost: Number(form.unitCost),
        supplier: form.supplier.trim() ? form.supplier.trim() : null,
      });
      onSuccess?.();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo actualizar el repuesto.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[55] bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-lg font-bold text-slate-900">Editar Repuesto</h3>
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
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Nombre del repuesto</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">SKU / Referencia</label>
              <input
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Categoría</label>
              <input
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Cantidad</label>
              <input
                type="number"
                required
                min={0.1}
                step="0.1"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Costo unitario ({tenant?.currency || 'USD'})
              </label>
              <input
                type="number"
                required
                min={0}
                step="0.01"
                value={form.unitCost}
                onChange={(e) => setForm({ ...form, unitCost: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Proveedor (opcional)</label>
            <input
              value={form.supplier}
              onChange={(e) => setForm({ ...form, supplier: e.target.value })}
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
              {saving ? 'Guardando...' : 'Guardar Repuesto'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
