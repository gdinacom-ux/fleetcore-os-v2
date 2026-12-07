import type {
  FuelType,
  TrafficLightState,
  VehicleStatus,
  WorkOrderPriority,
  WorkOrderStatus,
} from '../types/fleet';

export function formatCurrency(amount: number, currency = 'USD'): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatKm(km: number): string {
  return `${Math.round(km).toLocaleString('es-ES')} km`;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function daysUntil(iso: string | null | undefined): number {
  if (!iso) return 0;
  return Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
}

export const FUEL_TYPE_LABELS: Record<FuelType, string> = {
  GASOLINE: 'Gasolina',
  DIESEL: 'Diésel',
  HYBRID: 'Híbrido',
  ELECTRIC: 'Eléctrico',
  LPG: 'Gas GLP',
};

export const VEHICLE_STATUS_META: Record<VehicleStatus, { label: string; colorClass: string }> = {
  ACTIVE: { label: 'Activo', colorClass: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  IN_SHOP: { label: 'En taller', colorClass: 'text-amber-700 bg-amber-50 border-amber-200' },
  INACTIVE: { label: 'Inactivo', colorClass: 'text-slate-600 bg-slate-100 border-slate-200' },
};

export const TRAFFIC_LIGHT_META: Record<TrafficLightState, { label: string; colorClass: string; dotColor: string }> = {
  GREEN: { label: 'Ok', colorClass: 'text-emerald-700 bg-emerald-50 border-emerald-200', dotColor: 'bg-emerald-600' },
  YELLOW: { label: 'Próximo', colorClass: 'text-amber-700 bg-amber-50 border-amber-200', dotColor: 'bg-amber-600' },
  RED: { label: 'Vencido', colorClass: 'text-red-700 bg-red-50 border-red-200', dotColor: 'bg-red-600' },
};

export const WORK_ORDER_STATUS_META: Record<WorkOrderStatus, { label: string; colorClass: string }> = {
  PENDING: { label: 'Pendiente', colorClass: 'text-slate-700 bg-slate-100 border-slate-200' },
  IN_PROGRESS: { label: 'En proceso', colorClass: 'text-amber-700 bg-amber-50 border-amber-200' },
  COMPLETED: { label: 'Completado', colorClass: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  CANCELLED: { label: 'Cancelado', colorClass: 'text-slate-500 bg-slate-50 border-slate-200' },
};

export const PRIORITY_LABELS: Record<WorkOrderPriority, string> = {
  LOW: 'Baja',
  MEDIUM: 'Media',
  HIGH: 'Alta',
  URGENT: 'Urgente',
};

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}
