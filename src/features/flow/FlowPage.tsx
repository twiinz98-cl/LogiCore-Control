import React, { useMemo, useState } from 'react';
import { ArrowRight, Plus, RefreshCw, Workflow } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import type { Order, OrderStage, Profile } from '../../types/database';

interface FlowPageProps {
  profile: Profile;
  orders: Order[];
  onRefresh?: () => Promise<void> | void;
  onNotify?: (message: string, isError?: boolean) => void;
}

const STAGE_LABELS: Record<OrderStage, string> = {
  reception: 'Recepción',
  picking: 'Picking',
  armado: 'Armado',
  dispatch: 'Despacho',
};

const STAGE_ORDER: OrderStage[] = ['reception', 'picking', 'armado', 'dispatch'];

export const FlowPage: React.FC<FlowPageProps> = ({
  profile,
  orders,
  onRefresh,
  onNotify,
}) => {
  const [stageFilter, setStageFilter] = useState<'all' | OrderStage>('all');
  const [code, setCode] = useState('');
  const [palletCount, setPalletCount] = useState(1);
  const [creating, setCreating] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const canManageOrders =
    profile.role === 'supervisor' || profile.role === 'admin';

  const notify = (message: string, isError = false) => {
    if (onNotify) {
      onNotify(message, isError);
    }
  };

  const filteredOrders = useMemo(() => {
    if (stageFilter === 'all') return orders;
    return orders.filter((item) => item.stage === stageFilter);
  }, [orders, stageFilter]);

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageOrders || creating) return;

    const cleanCode = code.trim().toUpperCase();
    if (!cleanCode) {
      notify('Ingresa un código de orden.', true);
      return;
    }

    setCreating(true);
    try {
      const safePallets = Math.max(0, Number.isFinite(palletCount) ? palletCount : 0);
      const { error } = await supabase.from('orders').insert({
        org_id: profile.org_id,
        code: cleanCode,
        stage: 'reception',
        pallet_count: safePallets,
        created_by: profile.id,
        updated_by: profile.id,
      });

      if (error) {
        notify(`No se pudo crear la orden: ${error.message}`, true);
        return;
      }

      setCode('');
      setPalletCount(1);
      notify(`Orden ${cleanCode} creada en Recepción.`);

      if (onRefresh) {
        await onRefresh();
      }
    } finally {
      setCreating(false);
    }
  };

  const handleAdvanceStage = async (order: Order) => {
    if (!canManageOrders || updatingId) return;

    const currentIndex = STAGE_ORDER.indexOf(order.stage);
    if (currentIndex === -1 || currentIndex >= STAGE_ORDER.length - 1) {
      return;
    }

    const nextStage = STAGE_ORDER[currentIndex + 1];
    setUpdatingId(order.id);
    try {
      const { error } = await supabase
        .from('orders')
        .update({
          stage: nextStage,
          updated_by: profile.id,
          updated_at: new Date().toISOString(),
        })
        .eq('id', order.id)
        .eq('org_id', profile.org_id);

      if (error) {
        notify(`No se pudo avanzar la orden: ${error.message}`, true);
        return;
      }

      notify(`${order.code} pasó a ${STAGE_LABELS[nextStage]}.`);

      if (onRefresh) {
        await onRefresh();
      }
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-3">
      {/* Cabecera y filtros */}
      <section className="bg-white border border-slate-200 rounded-xl p-3.5 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Workflow className="w-4 h-4 text-violet-600 shrink-0" />
            <div>
              <h2 className="font-bold text-slate-900 text-sm leading-tight">
                Flujo Logístico
              </h2>
              <p className="text-[11px] text-slate-500">
                Órdenes en tiempo real · Rol: {profile.role}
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

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setStageFilter('all')}
            className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition ${
              stageFilter === 'all'
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-slate-50 text-slate-700 border-slate-200'
            }`}
          >
            Todas ({orders.length})
          </button>
          {STAGE_ORDER.map((stage) => {
            const count = orders.filter((o) => o.stage === stage).length;
            return (
              <button
                key={stage}
                type="button"
                onClick={() => setStageFilter(stage)}
                className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition ${
                  stageFilter === stage
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                {STAGE_LABELS[stage]} ({count})
              </button>
            );
          })}
        </div>

        {canManageOrders && (
          <form
            onSubmit={handleCreateOrder}
            className="grid grid-cols-1 sm:grid-cols-[1fr_110px_auto] gap-2 pt-2 border-t border-slate-200"
          >
            <input
              type="text"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Código orden (ej. ORD-104)"
              className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm text-slate-900"
            />
            <input
              type="number"
              min={0}
              value={palletCount}
              onChange={(e) =>
                setPalletCount(parseInt(e.target.value, 10) || 0)
              }
              placeholder="Pallets"
              className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono text-slate-900"
            />
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold px-4 py-2 rounded-xl transition"
            >
              <Plus className="w-4 h-4" />
              <span>{creating ? 'Creando...' : 'Nueva orden'}</span>
            </button>
          </form>
        )}
      </section>

      {/* Lista de órdenes */}
      <section className="space-y-2">
        {filteredOrders.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-xs text-slate-500">
            No hay órdenes para este filtro.
          </div>
        ) : (
          filteredOrders.map((order) => {
            const stageIdx = STAGE_ORDER.indexOf(order.stage);
            const nextStage =
              stageIdx >= 0 && stageIdx < STAGE_ORDER.length - 1
                ? STAGE_ORDER[stageIdx + 1]
                : null;

            return (
              <div
                key={order.id}
                className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 shadow-sm flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-900">
                      {order.code}
                    </span>
                    <span className="text-[11px] font-semibold bg-violet-50 text-violet-700 border border-violet-200 px-2 py-0.5 rounded-full">
                      {STAGE_LABELS[order.stage]}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {order.pallet_count} pallet/s · Actualizado{' '}
                    {new Date(order.updated_at).toLocaleTimeString('es-CL', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>

                {canManageOrders && nextStage && (
                  <button
                    type="button"
                    disabled={updatingId === order.id}
                    onClick={() => handleAdvanceStage(order)}
                    className="inline-flex items-center gap-1 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold px-3 py-2 rounded-xl shrink-0 transition"
                  >
                    <span>
                      {updatingId === order.id
                        ? 'Moviendo...'
                        : STAGE_LABELS[nextStage]}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </section>
    </div>
  );
};