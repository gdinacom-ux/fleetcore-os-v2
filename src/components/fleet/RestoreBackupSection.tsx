import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  FileJson,
  Loader2,
  RotateCcw,
  ShieldAlert,
  UploadCloud,
  X,
} from 'lucide-react';
import { formatShortDate } from '../../lib/formatters';
import { useFleetStore } from '../../store/useFleetStore';
import type { BackupExportPayload, RestoreBackupResult, Tenant } from '../../types/fleet';

const MAX_BACKUP_BYTES = 15 * 1024 * 1024; // 15 MB

interface ParsedBackupPreview {
  fileName: string;
  fileSizeBytes: number;
  raw: BackupExportPayload;
  counts: {
    tenants: number;
    vehicles: number;
    plans: number;
    maints: number;
    workOrders: number;
    spareParts: number;
    fuelLogs: number;
    users: number;
  };
}

interface RestoreBackupSectionProps {
  targetTenant: Tenant | null;
  isSuperAdmin: boolean;
  primaryColor?: string;
  primaryFg?: string;
  onSuccess?: (result: RestoreBackupResult, message: string) => void;
  onError?: (message: string) => void;
  compactModal?: boolean;
  onCloseModal?: () => void;
}

function parseBackupJsonText(fileName: string, fileSizeBytes: number, text: string): ParsedBackupPreview {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('El archivo seleccionado no contiene un JSON válido o está dañado.');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('El archivo JSON no tiene una estructura de respaldo válida.');
  }

  const candidate = parsed as Partial<BackupExportPayload>;
  if (candidate.format !== 'fleetcore-os-backup' || !candidate.data || typeof candidate.data !== 'object') {
    throw new Error(
      'Firma de respaldo incompatible. Asegúrate de subir un archivo exportado por FleetCore OS.',
    );
  }

  const data = candidate.data as Partial<BackupExportPayload['data']>;
  const safeLen = (arr: unknown): number => (Array.isArray(arr) ? arr.length : 0);

  return {
    fileName,
    fileSizeBytes,
    raw: candidate as BackupExportPayload,
    counts: {
      tenants: safeLen(data.tenants),
      vehicles: safeLen(data.vehicles),
      plans: safeLen(data.maintenancePlans),
      maints: safeLen(data.maintenanceRecords),
      workOrders: safeLen(data.workOrders),
      spareParts: safeLen(data.spareParts),
      fuelLogs: safeLen(data.fuelLogs),
      users: safeLen(data.users),
    },
  };
}

export const RestoreBackupSection: React.FC<RestoreBackupSectionProps> = ({
  targetTenant,
  isSuperAdmin,
  primaryColor = '#0f172a',
  primaryFg = '#ffffff',
  onSuccess,
  onError,
  compactModal = false,
  onCloseModal,
}) => {
  const { restoreDatabaseBackup } = useFleetStore();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [preview, setPreview] = useState<ParsedBackupPreview | null>(null);
  const [restoreBranding, setRestoreBranding] = useState(true);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localSuccess, setLocalSuccess] = useState<string | null>(null);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const isGlobalPayload = preview?.raw.scope === 'global';

  const targetDestinationLabel = useMemo(() => {
    if (isGlobalPayload && isSuperAdmin) {
      return 'Plataforma Global (todas las empresas del respaldo)';
    }
    if (targetTenant) {
      return `${targetTenant.brandName} (${targetTenant.slug})`;
    }
    if (preview?.raw.tenant) {
      return `${preview.raw.tenant.brandName} (${preview.raw.tenant.slug})`;
    }
    return 'Empresa actual';
  }, [isGlobalPayload, isSuperAdmin, targetTenant, preview]);

  const handleFile = async (file: File) => {
    setLocalError(null);
    setLocalSuccess(null);

    if (!file.name.toLowerCase().endsWith('.json') && file.type !== 'application/json') {
      const msg = 'Formato no soportado. Selecciona un archivo de respaldo con extensión .json.';
      setLocalError(msg);
      onError?.(msg);
      return;
    }

    if (file.size > MAX_BACKUP_BYTES) {
      const msg = 'El archivo de respaldo supera el tamaño máximo permitido de 15 MB.';
      setLocalError(msg);
      onError?.(msg);
      return;
    }

    try {
      const text = await file.text();
      const parsed = parseBackupJsonText(file.name, file.size, text);

      if (!isSuperAdmin && parsed.raw.scope === 'global') {
        throw new Error(
          'Este archivo corresponde a un respaldo global de plataforma. Solo un SuperAdmin puede restaurarlo.',
        );
      }

      if (
        !isSuperAdmin &&
        targetTenant &&
        parsed.raw.tenant?.id &&
        parsed.raw.tenant.id !== targetTenant.id
      ) {
        throw new Error(
          `El respaldo pertenece a "${parsed.raw.tenant.brandName}" (${parsed.raw.tenant.slug}) y no coincide con tu organización actual.`,
        );
      }

      setPreview(parsed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo leer el archivo JSON de respaldo.';
      setPreview(null);
      setLocalError(msg);
      onError?.(msg);
    }
  };

  const handleConfirmRestore = async () => {
    if (!preview) return;
    setRestoring(true);
    setLocalError(null);
    setLocalSuccess(null);

    try {
      const result = await restoreDatabaseBackup({
        backup: preview.raw,
        ...(isSuperAdmin && !isGlobalPayload && targetTenant
          ? { targetTenantId: targetTenant.id }
          : {}),
        restoreBranding,
      });

      const s = result.stats;
      const summaryText = `Respaldo restaurado: ${s.vehiclesImported} vehículos, ${s.plansImported} planes, ${s.maintsImported} historiales, ${s.workOrdersImported} órdenes, ${s.sparePartsImported} repuestos, ${s.fuelLogsImported} cargas y ${s.usersImported} usuarios.`;

      setIsConfirmModalOpen(false);
      setPreview(null);
      setLocalSuccess(summaryText);
      onSuccess?.(result, summaryText);
      if (compactModal) {
        onCloseModal?.();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al restaurar el respaldo de seguridad.';
      setLocalError(msg);
      setIsConfirmModalOpen(false);
      onError?.(msg);
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div
      className={
        compactModal
          ? 'space-y-4'
          : 'bg-white border border-slate-200 rounded-xl p-5 space-y-4'
      }
    >
      {!compactModal ? (
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
              <RotateCcw className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900">
                Restaurar Respaldo de Seguridad
              </h2>
              <p className="text-xs text-slate-500">
                Importación atómica desde archivo JSON exportado por FleetCore OS
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
            <ShieldAlert className="w-3 h-3" />
            <span>Transaccional</span>
          </span>
        </div>
      ) : null}

      {/* Security Warning Banner */}
      <div className="p-3.5 rounded-xl bg-amber-50/90 border border-amber-200 text-xs text-amber-900 flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-semibold">Advertencia de seguridad e integridad</div>
          <p className="text-amber-800 leading-relaxed">
            La restauración actualizará y fusionará los registros existentes de{' '}
            <span className="font-semibold">{targetDestinationLabel}</span> dentro de una transacción
            segura. Las contraseñas actuales de usuarios existentes se conservan intactas.
          </p>
        </div>
      </div>

      {localError ? (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <span>{localError}</span>
        </div>
      ) : null}

      {localSuccess ? (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
          <span>{localSuccess}</span>
        </div>
      ) : null}

      {/* Drag & Drop + File Selector */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) void handleFile(dropped);
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`rounded-xl border-2 border-dashed p-5 text-center transition-colors cursor-pointer ${
          isDragging
            ? 'border-blue-500 bg-blue-50/70'
            : 'border-slate-300 bg-slate-50/70 hover:bg-slate-100/70'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const selected = e.target.files?.[0];
            e.target.value = '';
            if (selected) void handleFile(selected);
          }}
        />
        <UploadCloud className="w-7 h-7 text-slate-500 mx-auto mb-2" />
        <p className="text-xs font-semibold text-slate-800">
          Arrastra y suelta aquí tu archivo <span className="font-mono-tabular">.json</span> o haz clic para
          buscar
        </p>
        <p className="text-[11px] text-slate-500 mt-1">
          Formato requerido: respaldo oficial FleetCore OS (máximo 15 MB)
        </p>
      </div>

      {/* Parsed Backup Summary & Restore Trigger */}
      {preview ? (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                <FileJson className="w-4 h-4 text-slate-700" />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 truncate">{preview.fileName}</div>
                <div className="text-[11px] text-slate-500">
                  {Math.max(1, Math.round(preview.fileSizeBytes / 1024))} KB · Ámbito:{' '}
                  <span className="font-semibold text-slate-700 uppercase">{preview.raw.scope}</span>
                  {preview.raw.exportedAt ? ` · ${formatShortDate(preview.raw.exportedAt)}` : ''}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setPreview(null);
                setLocalError(null);
              }}
              className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              title="Quitar archivo seleccionado"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            {[
              { label: 'Vehículos', value: preview.counts.vehicles },
              { label: 'Planes Prev.', value: preview.counts.plans },
              { label: 'Historiales', value: preview.counts.maints },
              { label: 'Órdenes OT', value: preview.counts.workOrders },
              { label: 'Repuestos', value: preview.counts.spareParts },
              { label: 'Combustible', value: preview.counts.fuelLogs },
              { label: 'Usuarios', value: preview.counts.users },
              { label: 'Empresas', value: preview.counts.tenants },
            ].map((item) => (
              <div key={item.label} className="bg-white border border-slate-200 rounded-lg py-2 px-2">
                <div className="font-mono-tabular text-sm font-bold text-slate-900">{item.value}</div>
                <div className="text-[10px] font-medium text-slate-500">{item.label}</div>
              </div>
            ))}
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={restoreBranding}
              onChange={(e) => setRestoreBranding(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Restaurar también identidad visual (nombre comercial, logotipo y paleta de colores)</span>
          </label>

          <button
            type="button"
            disabled={restoring}
            onClick={() => setIsConfirmModalOpen(true)}
            className="w-full px-4 py-2.5 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 shadow-sm"
            style={{ backgroundColor: primaryColor, color: primaryFg }}
          >
            <RotateCcw className="w-4 h-4" />
            <span>Preparar Restauración Segura</span>
          </button>
        </div>
      ) : null}

      {/* Confirmation Modal */}
      {isConfirmModalOpen && preview ? (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full shadow-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 flex items-center justify-center">
                  <AlertTriangle className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Confirmar Restauración de Respaldo
                  </h3>
                  <p className="text-[11px] text-slate-500">Operación transaccional en PostgreSQL</p>
                </div>
              </div>
              <button
                type="button"
                disabled={restoring}
                onClick={() => setIsConfirmModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs text-slate-700">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 leading-relaxed">
                ¿Confirmas restaurar <span className="font-semibold">{preview.fileName}</span> sobre{' '}
                <span className="font-semibold">{targetDestinationLabel}</span>? Los registros existentes con
                coincidencia serán actualizados y los faltantes serán importados.
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
                <div className="font-semibold text-slate-800">Resumen a procesar:</div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-slate-600">
                  <span>Vehículos: {preview.counts.vehicles}</span>
                  <span>Planes preventivos: {preview.counts.plans}</span>
                  <span>Historiales: {preview.counts.maints}</span>
                  <span>Órdenes de trabajo: {preview.counts.workOrders}</span>
                  <span>Repuestos: {preview.counts.spareParts}</span>
                  <span>Cargas combustible: {preview.counts.fuelLogs}</span>
                  <span>Usuarios: {preview.counts.users}</span>
                  <span>Marca blanca: {restoreBranding ? 'Sí' : 'No'}</span>
                </div>
              </div>

              {restoring ? (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 flex items-center gap-2.5">
                  <Loader2 className="w-4 h-4 animate-spin text-blue-600 shrink-0" />
                  <span>Importando y validando integridad referencial... No cierres esta ventana.</span>
                </div>
              ) : null}
            </div>

            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={restoring}
                onClick={() => setIsConfirmModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={() => void handleConfirmRestore()}
                className="px-4 py-2 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                style={{ backgroundColor: primaryColor, color: primaryFg }}
              >
                {restoring ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Restaurando...</span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Confirmar Restauración</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
};
