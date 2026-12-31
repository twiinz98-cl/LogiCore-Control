import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import type { Order, RfEvent } from '../../types/database';

interface ReportsPageProps {
  orders: Order[];
  rfEvents: RfEvent[];
  orgName?: string;
}

function escapeCsv(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
}

export const ReportsPage: React.FC<ReportsPageProps> = ({
  orders,
  rfEvents,
  orgName = 'LogiCore',
}) => {
  const [downloadedLabel, setDownloadedLabel] = useState<string | null>(null);

  const totalPallets = useMemo(
    () => rfEvents.reduce((acc, ev) => acc + (ev.pallets || 0), 0),
    [rfEvents]
  );

  const triggerDownload = (filename: string, csvContent: string) => {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setDownloadedLabel(filename);
  };

  const exportRfCsv = () => {
    const headers = ['id', 'created_at', 'event_type', 'pallets', 'order_id', 'operator_id'];
    const rows = rfEvents.map((ev) =>
      [
        ev.id,
        ev.created_at,
        ev.event_type,
        ev.pallets,
        ev.order_id,
        ev.operator_id,
      ]
        .map(escapeCsv)
        .join(',')
    );
    const dateTag = new Date().toISOString().slice(0, 10);
    triggerDownload(`rf_events_${dateTag}.csv`, [headers.join(','), ...rows].join('\n'));
  };

  const exportOrdersCsv = () => {
    const headers = ['id', 'code', 'stage', 'pallet_count', 'updated_at'];
    const rows = orders.map((ord) =>
      [ord.id, ord.code, ord.stage, ord.pallet_count, ord.updated_at]
        .map(escapeCsv)
        .join(',')
    );
    const dateTag = new Date().toISOString().slice(0, 10);
    triggerDownload(`orders_${dateTag}.csv`, [headers.join(','), ...rows].join('\n'));
  };

  return (
    <div className="max-w-2xl mx-auto space-y-3">
      <section className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
        <div className="flex items-center gap-2">
          <FileSpreadsheet className="w-5 h-5 text-teal-700 shrink-0" />
          <div>
            <h2 className="font-bold text-slate-900 text-sm leading-tight">
              Reportes y Exportación
            </h2>
            <p className="text-[11px] text-slate-500">
              {orgName} · Datos reales de la nube
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
            <span className="text-[10px] font-semibold text-slate-500 uppercase">
              Eventos RF
            </span>
            <p className="font-mono text-lg font-bold text-slate-900 mt-0.5">
              {rfEvents.length}
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
            <span className="text-[10px] font-semibold text-slate-500 uppercase">
              Pallets RF
            </span>
            <p className="font-mono text-lg font-bold text-slate-900 mt-0.5">
              {totalPallets}
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
            <span className="text-[10px] font-semibold text-slate-500 uppercase">
              Órdenes
            </span>
            <p className="font-mono text-lg font-bold text-slate-900 mt-0.5">
              {orders.length}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={exportRfCsv}
            className="inline-flex items-center justify-center gap-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold py-2.5 px-4 rounded-xl transition"
          >
            <Download className="w-4 h-4" />
            <span>Descargar RF (CSV)</span>
          </button>

          <button
            type="button"
            onClick={exportOrdersCsv}
            className="inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold py-2.5 px-4 rounded-xl transition"
          >
            <Download className="w-4 h-4" />
            <span>Descargar Órdenes (CSV)</span>
          </button>
        </div>

        {downloadedLabel && (
          <p className="text-xs text-emerald-700 font-medium">
            Archivo generado: {downloadedLabel}
          </p>
        )}
      </section>
    </div>
  );
};