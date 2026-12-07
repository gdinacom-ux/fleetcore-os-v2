import React, { useState } from 'react';
import { CheckCircle2, Key, Plus, X } from 'lucide-react';
import { useFleetStore } from '../../store/useFleetStore';
import { ResetPasswordModal, type ResetPasswordTarget } from './ResetPasswordModal';

const ROLE_LABELS: Record<string, string> = {
  tenant_admin: 'Administrador',
  mechanic: 'Mecánico',
  driver: 'Conductor',
};

export const TeamManagementView: React.FC = () => {
  const { user, teamUsers, apiRequest, refreshWorkspaceData } = useFleetStore();
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<ResetPasswordTarget | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const canResetPasswords = user?.role === 'tenant_admin' || user?.role === 'super_admin';
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'driver' as 'tenant_admin' | 'mechanic' | 'driver',
    phone: '',
    licenseNumber: '',
    specialty: '',
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMsg(null);
    try {
      await apiRequest('/api/users', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      await refreshWorkspaceData();
      setShowCreate(false);
      setForm({ name: '', email: '', password: '', role: 'driver', phone: '', licenseNumber: '', specialty: '' });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Error creando usuario.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">Equipo, Mecánicos y Conductores</h2>
          <p className="text-sm text-slate-500 mt-0.5">Control de accesos RBAC aislado para tu empresa.</p>
        </div>

        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setShowCreate(true);
          }}
          className="px-4 py-2 btn-tenant-primary text-xs font-semibold rounded-lg flex items-center gap-2 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Agregar Colaborador</span>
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

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
              <tr>
                <th className="text-left py-3 px-4">Nombre</th>
                <th className="text-left py-3 px-4">Correo</th>
                <th className="text-left py-3 px-4">Rol RBAC</th>
                <th className="text-left py-3 px-4">Licencia / Especialidad</th>
                <th className="text-left py-3 px-4">Teléfono</th>
                {canResetPasswords ? <th className="text-right py-3 px-4">Acciones</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {teamUsers.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-medium text-slate-900">
                    <div>{u.name}</div>
                    {u.mustChangePassword ? (
                      <div className="text-[11px] font-medium text-amber-700 mt-0.5">
                        Cambio de clave pendiente
                      </div>
                    ) : null}
                  </td>
                  <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600">{u.email}</td>
                  <td className="py-3 px-4 text-xs font-semibold text-slate-800">{ROLE_LABELS[u.role] || u.role}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    {u.licenseNumber || u.specialty || '—'}
                  </td>
                  <td className="py-3 px-4 font-mono-tabular text-xs text-slate-600">{u.phone || '—'}</td>
                  {canResetPasswords ? (
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setResetTarget({
                            id: u.id,
                            name: u.name,
                            email: u.email,
                            roleLabel: ROLE_LABELS[u.role] || u.role,
                          })
                        }
                        title={`Restablecer contraseña de ${u.name}`}
                        className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        <Key className="w-3.5 h-3.5 text-amber-600" />
                        <span>Restablecer Contraseña</span>
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {showCreate ? (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-lg font-bold text-slate-900">Nuevo Usuario de Flota</h3>
              <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            {errorMsg ? (
              <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{errorMsg}</div>
            ) : null}
            <form onSubmit={handleCreate} className="space-y-3.5">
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
                  <label className="block text-xs font-medium text-slate-700 mb-1">Rol</label>
                  <select
                    value={form.role}
                    onChange={(e) => setForm({ ...form, role: e.target.value as 'tenant_admin' | 'mechanic' | 'driver' })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="driver">Conductor</option>
                    <option value="mechanic">Mecánico</option>
                    <option value="tenant_admin">Administrador</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Contraseña inicial</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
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
                  {saving ? 'Guardando...' : 'Crear Usuario'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <ResetPasswordModal
        target={resetTarget}
        onClose={() => setResetTarget(null)}
        onResetSuccess={(result) => {
          setStatusNotice(
            `Se generó una contraseña temporal para ${result.email}. Deberá cambiarla al iniciar sesión.`,
          );
        }}
      />
    </div>
  );
};
