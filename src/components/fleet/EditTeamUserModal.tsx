import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { useFleetStore } from '../../store/useFleetStore';
import type { SafeUser } from '../../types/fleet';

interface EditTeamUserModalProps {
  member: SafeUser | null;
  isSelf: boolean;
  onClose: () => void;
  onSuccess?: (updated: SafeUser) => void;
}

export const EditTeamUserModal: React.FC<EditTeamUserModalProps> = ({
  member,
  isSelf,
  onClose,
  onSuccess,
}) => {
  const { updateTeamUser } = useFleetStore();
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    name: '',
    email: '',
    role: 'driver' as 'tenant_admin' | 'mechanic' | 'driver',
    phone: '',
    licenseNumber: '',
    specialty: '',
    active: true,
  });

  useEffect(() => {
    if (member) {
      setErrorMsg(null);
      setForm({
        name: member.name,
        email: member.email,
        role:
          member.role === 'tenant_admin' || member.role === 'mechanic' || member.role === 'driver'
            ? member.role
            : 'driver',
        phone: member.phone || '',
        licenseNumber: member.licenseNumber || '',
        specialty: member.specialty || '',
        active: member.active,
      });
    }
  }, [member]);

  if (!member) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      const updated = await updateTeamUser(member.id, {
        name: form.name.trim(),
        email: form.email.trim().toLowerCase(),
        ...(isSelf ? {} : { role: form.role, active: form.active }),
        phone: form.phone.trim() ? form.phone.trim() : null,
        licenseNumber: form.role === 'mechanic' ? null : form.licenseNumber.trim() ? form.licenseNumber.trim() : null,
        specialty: form.role === 'mechanic' ? (form.specialty.trim() ? form.specialty.trim() : null) : null,
      });
      onSuccess?.(updated);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo actualizar el colaborador.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900">Editar Colaborador</h3>
            <p className="text-xs font-mono text-slate-500 mt-0.5">{member.email}</p>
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
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Nombre completo</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Correo electrónico</label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Rol RBAC</label>
              <select
                value={form.role}
                disabled={isSelf}
                onChange={(e) =>
                  setForm({ ...form, role: e.target.value as 'tenant_admin' | 'mechanic' | 'driver' })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-500"
              >
                <option value="driver">Conductor</option>
                <option value="mechanic">Mecánico</option>
                <option value="tenant_admin">Administrador</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Estado de acceso</label>
              <select
                value={form.active ? 'true' : 'false'}
                disabled={isSelf}
                onChange={(e) => setForm({ ...form, active: e.target.value === 'true' })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-500"
              >
                <option value="true">Activo</option>
                <option value="false">Suspendido</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Teléfono</label>
              <input
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                {form.role === 'mechanic' ? 'Especialidad' : 'N° Licencia'}
              </label>
              <input
                value={form.role === 'mechanic' ? form.specialty : form.licenseNumber}
                onChange={(e) =>
                  setForm(
                    form.role === 'mechanic'
                      ? { ...form, specialty: e.target.value }
                      : { ...form, licenseNumber: e.target.value },
                  )
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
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
