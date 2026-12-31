import React, { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, TrendingUp } from 'lucide-react';
import type { AlertItem, RfEvent } from '../../types/database';

interface DashboardPageProps {
  alerts: AlertItem[];
  rfEvents: RfEvent[];
  palletsGoal?: number;
  otif?: number;
  activeOperators?: number;
  totalOperators?: number;
  safetyPercent?: number;
  canResolveAlerts?: boolean;
  onResolveAlert?: (alertId: string) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  alerts,
  rfEvents,
  palletsGoal = 450,
  otif = 96.4,
  activeOperators = 0,
  totalOperators = 0,
  safetyPercent = 0,
  canResolveAlerts = false,
  onResolveAlert,
}) => {
  const openAlerts = useMemo(
    () => alerts.filter((item) => !item.resolved),
    [alerts]
  );

  const palletsToday = useMemo(
    () => rfEvents.reduce((acc, ev) => acc + (ev.pallets || 0), 0),
    [rfEvents]
  );

  const hourlyBars = useMemo(() => {
    const map = new Map<string, number>();

    for (const ev of rfEvents) {
      const date = new Date(ev.created_at);
      const hourLabel = Number.isNaN(date.getTime())
        ? 'Turno'
        : `${String(date.getHours()).padStart(2, '0')}:00`;
      map.set(hourLabel, (map.get(hourLabel) || 0) + (ev.pallets || 0));
    }

    const entries = Array.from(map.entries()).slice(-6);
    if (entries.length === 0) {
      return [{ label: 'Sin datos', value: 0 }];
    }
    return entries.map(([label, value]) => ({ label, value }));
  }, [rfEvents]);

  const maxBarValue = useMemo(
    () => Math.max(1, ...hourlyBars.map((b) => b.value)),
    [hourlyBars]
  );

  const goalPct = Math.min(100, (palletsToday / Math.max(1, palletsGoal)) * 100);

  return (
    <div className="space-y-3">
      {/* 1. Alertas del turno arriba */}
      <section className="bg-white border border-slate-200 border-l-4 border-l-rose-500 rounded-xl px-3.5 py-2.5 shadow-sm">
        <div className="flex items-center justify-between mb-1.5">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            <h2 className="font-bold text-slate-900 text-sm">Alertas del turno</h2>
          </div>
          <span className="text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-full">
            {openAlerts.length}
          </span>
        </div>

        {openAlerts.length === 0 ? (
          <div className="flex items-center gap-2 text-xs text-slate-500 py-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Sin alertas abiertas en este momento.</span>
          </div>
        ) : (
          <div className="space-y-1.5 max-h-36 overflow-y-auto">
            {openAlerts.map((alert) => (
              <div
                key={alert.id}
                className="px-3 py-2 rounded-lg border border-slate-200 bg-rose-50/40 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {alert.title}
                  </p>
                  {alert.message && (
                    <p className="text-[11px] text-slate-600 truncate">
                      {alert.message}
                    </p>
                  )}
                </div>
                {canResolveAlerts && onResolveAlert && (
                  <button
                    type="button"
                    onClick={() => onResolveAlert(alert.id)}
                    className="text-[11px] font-semibold text-blue-700 hover:underline shrink-0"
                  >
                    Resolver
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 2. Gráfico de pallets por hora al medio */}
      <section className="bg-white border border-slate-200 rounded-xl px-3.5 py-3 shadow-sm">
        <div className="flex items-center justify-between mb-2.5">
          <div>
            <h2 className="font-bold text-slate-900 text-sm">Pallets por hora</h2>
            <p className="text-[11px] text-slate-500">
              Calculado desde eventos RF en la nube
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2 py-0.5 rounded-full">
            <TrendingUp className="w-3 h-3" />
            En vivo
          </span>
        </div>

        <div className="h-44 flex items-end gap-2.5 pt-4 px-1">
          {hourlyBars.map((bar) => {
            const heightPct = Math.max(6, Math.round((bar.value / maxBarValue) * 100));
            return (
              <div
                key={bar.label}
                className="flex-1 flex flex-col items-center gap-1.5 min-w-0"
              >
                <span className="font-mono text-[11px] font-bold text-slate-700">
                  {bar.value}
                </span>
                <div className="w-full h-28 bg-slate-100 rounded-lg flex items-end overflow-hidden p-0.5">
                  <div
                    className="w-full bg-blue-600 rounded-md transition-all"
                    style={{ height: `${heightPct}%` }}
                  />
                </div>
                <span className="font-mono text-[10px] text-slate-500 truncate">
                  {bar.label}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. KPIs compactos abajo */}
      <section className="grid grid-cols-2 xl:grid-cols-4 gap-2.5">
        <div className="bg-white border border-slate-200 border-t-2 border-t-blue-600 rounded-xl px-3.5 py-2.5 shadow-sm">
          <span className="text-[10px] font-semibold text-slate-500 uppercase">
            Pallets RF hoy
          </span>
          <div className="flex items-baseline gap-1 mt-1">
            <span className="font-mono text-xl font-bold text-slate-900">
              {palletsToday}
            </span>
            <span className="font-mono text-[11px] text-slate-500">
              / {palletsGoal}
            </span>
          </div>
          <div className="mt-1.5 w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-blue-600 h-full rounded-full"
              style={{ width: `${goalPct}%` }}
            />
          </div>
          <p className="text-[10px] text-blue-700 font-medium mt-1">
            {goalPct.toFixed(1)}% del objetivo
          </p>
        </div>

        <div className="bg-white border border-slate-200 border-t-2 border-t-emerald-500 rounded-xl px-3.5 py-2.5 shadow-sm">
          <span className="text-[10px] font-semibold text-slate-500 uppercase">
            OTIF
          </span>
          <div className="flex items-center gap-1.5 mt-1">
            <span className="font-mono text-xl font-bold text-slate-900">
              {otif.toFixed(1)}%
            </span>
            <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-full">
              95%
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 border-t-2 border-t-indigo-500 rounded-xl px-3.5 py-2.5 shadow-sm">
          <span className="text-[10px] font-semibold text-slate-500 uppercase">
            Dotación
          </span>
          <div className="flex items-baseline gap-1 mt-1">
            <span className="font-mono text-xl font-bold text-slate-900">
              {activeOperators}
            </span>
            <span className="font-mono text-[11px] text-slate-500">
              / {totalOperators}
            </span>
          </div>
        </div>

        <div className="bg-white border border-slate-200 border-t-2 border-t-amber-500 rounded-xl px-3.5 py-2.5 shadow-sm">
          <span className="text-[10px] font-semibold text-slate-500 uppercase">
            Seguridad
          </span>
          <div className="flex items-center gap-1.5 mt-1">
            <span className="font-mono text-xl font-bold text-slate-900">
              {safetyPercent}%
            </span>
            <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-full">
              {safetyPercent >= 100 ? 'OK' : 'Pendiente'}
            </span>
          </div>
        </div>
      </section>
    </div>
  );
};