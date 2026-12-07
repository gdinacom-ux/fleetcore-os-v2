import React, { useState } from 'react';
import { AlertTriangle, Download, Printer } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrency } from '../../lib/formatters';
import { useFleetStore } from '../../store/useFleetStore';

interface ExecutiveDashboardViewProps {
  onNavigateTab: (tab: string) => void;
}

export const ExecutiveDashboardView: React.FC<ExecutiveDashboardViewProps> = ({ onNavigateTab }) => {
  const { dashboard, tenant, accessToken } = useFleetStore();
  const [exporting, setExporting] = useState(false);

  if (!dashboard) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
        Cargando métricas ejecutivas de la flota...
      </div>
    );
  }

  const handleExportCsv = async () => {
    if (!accessToken) return;
    setExporting(true);
    try {
      const res = await fetch('/api/dashboard/export.csv', {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!res.ok) throw new Error('Error exportando CSV');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `fleetcore-${tenant?.slug || 'resumen'}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">Panel de Control Ejecutivo</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Consolidado financiero y operativo de los últimos 30 días · {tenant?.brandName}
          </p>
        </div>

        <div className="flex items-center gap-2.5 no-print">
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 flex items-center gap-2 whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>Imprimir Resumen</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting}
            className="px-4 py-2 text-xs font-semibold btn-tenant-primary rounded-lg flex items-center gap-2 whitespace-nowrap disabled:opacity-60 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{exporting ? 'Exportando...' : 'Exportar Reporte CSV'}</span>
          </button>
        </div>
      </div>

      {/* 4 Primary KPI Metrics */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Gasto Total del Mes</div>
          <div className="font-mono-tabular text-2xl font-bold text-slate-900 mt-2">
            {formatCurrency(dashboard.monthlySpendTotal, tenant?.currency)}
          </div>
          <div className="text-xs text-slate-500 mt-2 flex items-center gap-2">
            <span>Taller {formatCurrency(dashboard.monthlyMaintenanceSpend, tenant?.currency)}</span>
            <span aria-hidden="true">·</span>
            <span>Comb. {formatCurrency(dashboard.monthlyFuelSpend, tenant?.currency)}</span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Costo Promedio por km</div>
          <div className="font-mono-tabular text-2xl font-bold text-slate-900 mt-2">
            {formatCurrency(dashboard.avgCostPerKm, tenant?.currency)}/km
          </div>
          <div className="text-xs text-slate-500 mt-2">
            {dashboard.totalDistanceKmMonth.toLocaleString('es-ES')} km recorridos · Prom. {dashboard.avgFleetKmPerUnit} km/L
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab('vehicles')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500">Vehículos Fuera de Servicio</div>
          <div className="font-mono-tabular text-2xl font-bold text-amber-700 mt-2">
            {dashboard.vehiclesInShop} <span className="text-base font-normal text-slate-400">/ {dashboard.vehiclesTotal}</span>
          </div>
          <div className="text-xs text-slate-500 mt-2">
            {dashboard.vehiclesActive} activos · {dashboard.openWorkOrders} órdenes abiertas
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('maintenance')}
          className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 transition-colors"
        >
          <div className="text-xs font-medium text-slate-500">Mantenimientos Pendientes</div>
          <div className="font-mono-tabular text-2xl font-bold text-red-700 mt-2">
            {dashboard.pendingMaintenanceRed}{' '}
            <span className="text-sm font-semibold text-amber-700">
              (+{dashboard.upcomingMaintenanceYellow} próximos)
            </span>
          </div>
          <div className="text-xs text-slate-500 mt-2">
            {dashboard.healthyMaintenanceGreen} reglas al día · {dashboard.anomalousFuelLogs} alertas de consumo
          </div>
        </button>
      </div>

      {dashboard.anomalousFuelLogs > 0 || dashboard.pendingMaintenanceRed > 0 ? (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 text-sm text-amber-900">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
            <span>
              Atención operativa: {dashboard.pendingMaintenanceRed} mantenimiento(s) vencido(s) y{' '}
              {dashboard.anomalousFuelLogs} recarga(s) con rendimiento de combustible anómalo.
            </span>
          </div>
          <div className="flex items-center gap-2 no-print">
            <button
              type="button"
              onClick={() => onNavigateTab('maintenance')}
              className="px-3 py-1.5 text-xs font-semibold bg-white border border-amber-300 text-amber-900 rounded-lg hover:bg-amber-100"
            >
              Ver Semáforo
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('fuel')}
              className="px-3 py-1.5 text-xs font-semibold bg-amber-700 text-white rounded-lg hover:bg-amber-800"
            >
              Revisar Combustible
            </button>
          </div>
        </div>
      ) : null}

      {/* Charts + Vehicle Efficiency Table */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5">
          <div className="mb-4">
            <h3 className="font-display text-base font-bold text-slate-900">Distribución Mensual de Gastos</h3>
            <p className="text-xs text-slate-500">Preventivo vs. Correctivo vs. Combustible ({tenant?.currency})</p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={dashboard.monthlyCostSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#475569' }} />
                <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="preventive" name="Preventivo" fill="#16A34A" radius={[4, 4, 0, 0]} />
                <Bar dataKey="corrective" name="Correctivo" fill="#D97706" radius={[4, 4, 0, 0]} />
                <Bar dataKey="fuel" name="Combustible" fill="#0284C7" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 overflow-hidden">
          <div className="mb-4">
            <h3 className="font-display text-base font-bold text-slate-900">Eficiencia y Gasto por Unidad</h3>
            <p className="text-xs text-slate-500">Comparativa de rendimiento real vs. línea base de fábrica</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="text-left py-2.5 pr-3">Unidad</th>
                  <th className="text-right py-2.5 px-2">Base</th>
                  <th className="text-right py-2.5 px-2">Real</th>
                  <th className="text-right py-2.5 px-2">Gasto 30d</th>
                  <th className="text-right py-2.5 pl-2">Anomalías</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dashboard.vehicleEfficiencyRank.map((row) => {
                  const belowBaseline = row.avgKmPerUnit < row.baselineKmPerUnit * 0.85;
                  return (
                    <tr key={row.vehicleId} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3">
                        <div className="font-mono-tabular font-semibold text-slate-900">{row.plate}</div>
                        <div className="text-xs text-slate-500">{row.label}</div>
                      </td>
                      <td className="text-right py-2.5 px-2 font-mono-tabular text-slate-600">
                        {row.baselineKmPerUnit.toFixed(1)} km/L
                      </td>
                      <td
                        className={`text-right py-2.5 px-2 font-mono-tabular font-semibold ${
                          belowBaseline ? 'text-red-700' : 'text-emerald-700'
                        }`}
                      >
                        {row.avgKmPerUnit.toFixed(2)} km/L
                      </td>
                      <td className="text-right py-2.5 px-2 font-mono-tabular text-slate-900">
                        {formatCurrency(row.monthlyCost, tenant?.currency)}
                      </td>
                      <td className="text-right py-2.5 pl-2 font-mono-tabular">
                        {row.anomalies > 0 ? (
                          <span className="text-red-700 font-semibold">{row.anomalies} alerta</span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
