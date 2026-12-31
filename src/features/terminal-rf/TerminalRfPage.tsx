import React, { useState } from 'react';
import { Radio, RefreshCw, Send } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { Profile, RfEvent } from '../../types/database';

interface TerminalRfPageProps {
  profile: Profile;
  events: RfEvent[];
  onRefresh?: () => Promise<void> | void;
  onNotify?: (message: string, isError?: boolean) => void;
}

type EventKind = 'pallet_armado' | 'picking_ok' | 'alerta';

export const TerminalRfPage: React.FC<TerminalRfPageProps> = ({
  profile,
  events,
  onRefresh,
  onNotify,
}) => {
  const [kind, setKind] = useState<EventKind>('pallet_armado');
  const [pallets, setPallets] = useState<number>(1);
  const [detail, setDetail] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  const notify = (msg: string, isError = false) => {
    if (onNotify) {
      onNotify(msg, isError);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    try {
      const cleanDetail = detail.trim();
      const safePallets = Math.max(1, Number.isFinite(pallets) ? pallets : 1);

      if (kind === 'alerta') {
        const alertSummary = cleanDetail || 'Incidencia reportada desde Terminal RF';

        const { error } = await supabase.from('alerts').insert({
          org_id: profile.org_id,
          severity: 'high',
          message: `${alertSummary} · Operario: ${profile.full_name}`,
          resolved: false,
          created_by: profile.id,
        });

        if (error) {
          notify(`Error al enviar alerta: ${error.message}`, true);
          return;
        }
        notify('Alerta enviada a la torre de control');
      } else {
        const { error } = await supabase.from('rf_events').insert({
          org_id: profile.org_id,
          operator_id: profile.id,
          event_type: cleanDetail ? `${kind}:${cleanDetail}` : kind,
          pallets: safePallets,
        });

        if (error) {
          notify(`Error al registrar RF: ${error.message}`, true);
          return;
        }
        notify(`Registrado (${safePallets} pallet/s)`);
      }

      setDetail('');
      setPallets(1);

      if (onRefresh) {
        await onRefresh();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
      <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <Radio className="w-4 h-4 text-emerald-400 shrink-0" />
          <div>
            <h2 className="font-bold text-sm leading-tight">Terminal Operario RF</h2>
            <p className="text-[11px] text-slate-300">
              {profile.full_name} · {profile.role}
            </p>
          </div>
        </div>
        <span className="text-[11px] font-semibold text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">
          En línea
        </span>
      </div>

      <form onSubmit={handleSubmit} className="p-4 space-y-3">
        <div>
          <label
            htmlFor="rf-kind"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Tipo de registro
          </label>
          <select
            id="rf-kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as EventKind)}
            className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900"
          >
            <option value="pallet_armado">Pallet armado (+pallets)</option>
            <option value="picking_ok">Picking validado</option>
            <option value="alerta">Reportar problema o alerta</option>
          </select>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor="rf-pallets"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Pallets
            </label>
            <input
              id="rf-pallets"
              type="number"
              min={1}
              disabled={kind === 'alerta'}
              value={pallets}
              onChange={(e) => setPallets(parseInt(e.target.value, 10) || 1)}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono text-slate-900 disabled:opacity-50"
            />
          </div>

          <div>
            <label
              htmlFor="rf-detail"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Detalle / Código
            </label>
            <input
              id="rf-detail"
              type="text"
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder={kind === 'alerta' ? 'Ej: Falla grúa 2' : 'Ej: Andén 3'}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={submitting}
          className="w-full inline-flex items-center justify-center gap-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-semibold text-sm py-2.5 px-4 rounded-xl transition"
        >
          <Send className="w-4 h-4" />
          <span>{submitting ? 'Enviando...' : 'Enviar registro a la nube'}</span>
        </button>

        <div className="pt-2 border-t border-slate-200">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-xs font-semibold text-slate-500">
              Últimos registros RF
            </span>
            {onRefresh && (
              <button
                type="button"
                onClick={() => onRefresh()}
                className="inline-flex items-center gap-1 text-xs text-blue-700 font-semibold hover:underline"
              >
                <RefreshCw className="w-3 h-3" />
                Refrescar
              </button>
            )}
          </div>

          {events.length === 0 ? (
            <p className="text-xs text-slate-400 py-2 text-center">
              Sin registros recientes.
            </p>
          ) : (
            <div className="space-y-1 text-xs">
              {events.slice(0, 8).map((ev) => (
                <div
                  key={ev.id}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 flex items-center justify-between gap-2"
                >
                  <span className="text-slate-800 truncate">
                    {ev.event_type} ({ev.pallets} pallet/s)
                  </span>
                  <span className="text-slate-400 font-mono shrink-0">
                    {new Date(ev.created_at).toLocaleTimeString('es-CL', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </form>
    </div>
  );
};