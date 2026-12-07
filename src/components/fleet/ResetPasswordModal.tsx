import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Key,
  Loader2,
  X,
} from 'lucide-react';
import { useFleetStore } from '../../store/useFleetStore';

export interface ResetPasswordTarget {
  id: string;
  name: string;
  email: string;
  roleLabel?: string;
}

interface ResetPasswordModalProps {
  target: ResetPasswordTarget | null;
  onClose: () => void;
  onResetSuccess?: (result: { userId: string; email: string; temporaryPassword: string }) => void;
}

export const ResetPasswordModal: React.FC<ResetPasswordModalProps> = ({
  target,
  onClose,
  onResetSuccess,
}) => {
  const resetUserPassword = useFleetStore((s) => s.resetUserPassword);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [temporaryPassword, setTemporaryPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!target) return null;

  const handleConfirm = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const result = await resetUserPassword(target.id);
      setTemporaryPassword(result.temporaryPassword);
      setCopied(false);
      onResetSuccess?.({
        userId: result.userId,
        email: result.email,
        temporaryPassword: result.temporaryPassword,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo restablecer la contraseña.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopy = async () => {
    if (!temporaryPassword) return;
    try {
      await navigator.clipboard.writeText(temporaryPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = temporaryPassword;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleClose = () => {
    if (submitting) return;
    setErrorMsg(null);
    setTemporaryPassword(null);
    setCopied(false);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center border ${
                temporaryPassword
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : 'bg-amber-50 text-amber-700 border-amber-200'
              }`}
            >
              {temporaryPassword ? <CheckCircle2 className="w-4 h-4" /> : <Key className="w-4 h-4" />}
            </div>
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                {temporaryPassword ? 'Contraseña Temporal Generada' : 'Restablecer Contraseña'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {target.name} · {target.email}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={handleClose}
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {errorMsg ? (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          ) : null}

          {!temporaryPassword ? (
            <>
              <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5 leading-relaxed">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  Se generará una <strong>contraseña temporal aleatoria</strong> para{' '}
                  <span className="font-semibold">{target.name}</span>
                  {target.roleLabel ? ` (${target.roleLabel})` : ''}. Su clave anterior dejará de funcionar y se
                  le exigirá definir una nueva contraseña al iniciar sesión.
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleClose}
                  className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleConfirm()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Generando...</span>
                    </>
                  ) : (
                    <>
                      <Key className="w-3.5 h-3.5" />
                      <span>Confirmar Restablecimiento</span>
                    </>
                  )}
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="text-xs text-slate-600 leading-relaxed">
                La contraseña de <span className="font-semibold text-slate-900">{target.email}</span> ha sido
                restablecida. Copia y comparte esta clave temporal por un canal seguro; al ingresar, el usuario
                deberá cambiarla obligatoriamente.
              </p>

              <div className="p-4 rounded-xl bg-slate-900 text-white border border-slate-800 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
                    Contraseña Temporal
                  </div>
                  <div className="font-mono-tabular text-lg font-bold tracking-wide text-emerald-300 select-all mt-0.5 truncate">
                    {temporaryPassword}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className={`px-3 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
                    copied
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-white/10 hover:bg-white/20 text-white border border-white/15'
                  }`}
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>¡Copiada!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar Contraseña</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex items-center justify-end pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
                >
                  Listo, cerrar
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
