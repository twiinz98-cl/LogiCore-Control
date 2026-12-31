import React, { useMemo, useState } from 'react';
import { CheckCircle2, RefreshCw, ShieldCheck } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { Profile, SafetyCheck } from '../../types/database';

interface SafetyPageProps {
  profile: Profile;
  checks: SafetyCheck[];
  onRefresh?: () => Promise<void> | void;
  onNotify?: (message: string, isError?: boolean) => void;
}

const CHECKLIST_ITEMS = [
  { id: 'epp', label: 'EPP completo (casco, chaleco, calzado de seguridad)' },
  { id: 'forklift', label: 'Grúas y transpaletas sin fugas ni alarmas' },
  { id: 'aisles', label: 'Pasillos y vías de evacuación despejados' },
  { id: 'docks', label: 'Andenes calzados y señalización activa' },
];

export const SafetyPage: React.FC<SafetyPageProps> = ({
  profile,
  checks,
  onRefresh,
  onNotify,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([
    'epp',
    'forklift',
    'aisles',
    'docks',
  ]);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const notify = (message: string, isError = false) => {
    if (onNotify) {
      onNotify(message, isError);
    }
  };

  const toggleItem = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const compliancePct = useMemo(
    () => Math.round((selectedIds.length / CHECKLIST_ITEMS.length) * 100),
    [selectedIds]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    setSubmitting(true);
    try {
      const allPassed = selectedIds.length === CHECKLIST_ITEMS.length;
      const summary = `Cumplimiento ${compliancePct}% (${selectedIds.length}/${CHECKLIST_ITEMS.length})`;
      const fullNotes = notes.trim() ? `${summary} — ${notes.trim()}` : summary;

      const { error } = await supabase.from('safety_checks').insert({
        org_id: profile.org_id,
        operator_id: profile.id,
        passed: allPassed,
        notes: fullNotes,
      });

      if (error) {
        notify(`Error al guardar checklist: ${error.message}`, true);
        return;
      }

      setNotes('');
      notify(
        allPassed
          ? 'Checklist de seguridad guardado (100% OK).'
          : 'Checklist guardado con observaciones.'
      );

      if (onRefresh) {
        await onRefresh();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-3">
      <section className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-600 shrink-0" />
            <div>
              <h2 className="font-bold text-slate-900 text-sm leading-tight">
                Seguridad (HSE)
              </h2>
              <p className="text-[11px] text-slate-500">
                Checklist guardado en la nube · {compliancePct}% marcado
              </p>
            </div>
          </div>

          {onRefresh && (
            <button
              type="button"
              onClick={() => onRefresh()}
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:underline"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Actualizar
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="space-y-2">
            {CHECKLIST_ITEMS.map((item) => {
              const checked = selectedIds.includes(item.id);
              return (
                <label
                  key={item.id}
                  className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition ${
                    checked
                      ? 'bg-emerald-50/50 border-emerald-200'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleItem(item.id)}
                    className="w-4 h-4 accent-emerald-600 rounded"
                  />
                  <span className="text-xs font-medium text-slate-800">
                    {item.label}
                  </span>
                </label>
              );
            })}
          </div>

          <div>
            <label
              htmlFor="safety-notes"
              className="block text-xs font-semibold text-slate-700 mb-1"
            >
              Observaciones del turno
            </label>
            <input
              id="safety-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej: Extintor revisado, sin novedades"
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold py-2.5 px-4 rounded-xl transition"
          >
            <CheckCircle2 className="w-4 h-4" />
            <span>
              {submitting ? 'Guardando...' : 'Registrar checklist en nube'}
            </span>
          </button>
        </form>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl p-4 shadow-sm space-y-2">
        <h3 className="text-xs font-bold text-slate-700 uppercase">
          Últimos registros de seguridad
        </h3>

        {checks.length === 0 ? (
          <p className="text-xs text-slate-400 py-2">
            Aún no hay checklists registrados.
          </p>
        ) : (
          <div className="space-y-1.5">
            {checks.slice(0, 8).map((check) => (
              <div
                key={check.id}
                className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <span
                    className={`inline-block font-semibold mr-2 ${
                      check.passed ? 'text-emerald-700' : 'text-amber-700'
                    }`}
                  >
                    {check.passed ? 'OK' : 'Observación'}
                  </span>
                  <span className="text-slate-700">
                    {check.notes || 'Checklist completado'}
                  </span>
                </div>
                <span className="text-slate-400 font-mono shrink-0">
                  {new Date(check.created_at).toLocaleTimeString('es-CL', {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};