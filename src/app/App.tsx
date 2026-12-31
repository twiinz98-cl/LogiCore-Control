import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from '@supabase/supabase-js';
import {
  Activity,
  ArrowRight,
  Box,
  CheckCircle2,
  ChevronRight,
  Download,
  FileSpreadsheet,
  LayoutGrid,
  LogOut,
  Plus,
  ShieldCheck,
  Smartphone,
  Users,
  Workflow,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';

type TabId = 'menu' | 'dashboard' | 'flow' | 'operators' | 'safety' | 'terminal' | 'reports';
type StageKey = 'reception' | 'picking' | 'armado' | 'dispatch';

interface ProfileData {
  id: string;
  org_id: string;
  full_name: string | null;
  role: string;
  organizations?: { name?: string | null } | null;
}

interface OrderRow {
  id: string;
  code: string;
  stage: string;
  pallet_count: number;
  updated_at: string;
}

interface RfEventRow {
  id: string;
  event_type: string;
  pallets: number;
  created_at: string;
}

interface AlertRow {
  id: string;
  message: string;
  severity: string;
  resolved: boolean;
  created_at: string;
}

interface OperatorItem {
  id: number;
  name: string;
  role: string;
  area: string;
  status: string;
}

interface ChecklistItem {
  id: number;
  label: string;
  done: boolean;
}

const CHECKLIST_KEY = 'logicore_cloud_checklist_v1';
const STAGES_FLOW: StageKey[] = ['reception', 'picking', 'dispatch'];
const STAGE_LABELS: Record<string, string> = {
  reception: 'Recepción',
  picking: 'Picking',
  armado: 'Armado',
  dispatch: 'Despacho',
};

const DEMO_OPERATORS: OperatorItem[] = [
  { id: 1, name: 'Carlos Muñoz', role: 'Grúa Horquilla', area: 'Bodega', status: 'Activo' },
  { id: 2, name: 'Andrea Soto', role: 'Picker Senior', area: 'Picking', status: 'Activo' },
  { id: 3, name: 'Felipe Reyes', role: 'Recepción', area: 'Bodega', status: 'Activo' },
  { id: 4, name: 'Daniela Vera', role: 'Despacho', area: 'Despacho', status: 'Activo' },
  { id: 5, name: 'Jorge Paredes', role: 'Producción', area: 'Producción', status: 'Colación' },
  { id: 6, name: 'Matías Silva', role: 'Picker', area: 'Picking', status: 'Activo' },
  { id: 7, name: 'Camila Rojas', role: 'Producción', area: 'Producción', status: 'Activo' },
  { id: 8, name: 'Luis Herrera', role: 'Despacho', area: 'Despacho', status: 'Ausente' },
];

const DEFAULT_CHECKLIST: ChecklistItem[] = [
  { id: 1, label: 'EPP completo (casco, calzado y chaleco reflectante)', done: true },
  { id: 2, label: 'Frenos, luces y bocina de grúas verificados', done: true },
  { id: 3, label: 'Pasillos y salidas de emergencia despejados', done: true },
  { id: 4, label: 'Film stretch y esquineros disponibles', done: false },
  { id: 5, label: 'Lectores RF cargados al 100%', done: false },
];

function loadInitialChecklist(): ChecklistItem[] {
  try {
    const raw = localStorage.getItem(CHECKLIST_KEY);
    if (!raw) return DEFAULT_CHECKLIST;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : DEFAULT_CHECKLIST;
  } catch {
    return DEFAULT_CHECKLIST;
  }
}

function escapeCsvField(value: unknown): string {
  const str = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function canEditTab(role: string, tab: TabId): boolean {
  if (role === 'admin') return true;
  if (role === 'supervisor') {
    return tab === 'dashboard' || tab === 'flow' || tab === 'operators' || tab === 'reports';
  }
  return tab === 'terminal' || tab === 'safety';
}

export function App() {
  const [sessionUser, setSessionUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [currentTab, setCurrentTab] = useState<TabId>('menu');
  const [clockFull, setClockFull] = useState('--:--:--');
  const [clockShort, setClockShort] = useState('--:--');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [rfEvents, setRfEvents] = useState<RfEventRow[]>([]);
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [checklist, setChecklist] = useState<ChecklistItem[]>(loadInitialChecklist);

  const [stageFilter, setStageFilter] = useState('Todos');
  const [operatorFilter, setOperatorFilter] = useState('Todos');

  const [isOrderModalOpen, setIsOrderModalOpen] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newClient, setNewClient] = useState('');
  const [newPallets, setNewPallets] = useState(2);
  const [newStage, setNewStage] = useState<StageKey>('reception');

  const [termType, setTermType] = useState<'pallet_armado' | 'picking_ok' | 'alerta'>('pallet_armado');
  const [termPallets, setTermPallets] = useState(1);
  const [termDetail, setTermDetail] = useState('');

  const [confirmingAlertId, setConfirmingAlertId] = useState<string | null>(null);
  const [resolvingAlertId, setResolvingAlertId] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const palletsMeta = 450;

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2400);
  }, []);

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setClockFull(now.toLocaleTimeString('es-CL', { hour12: false }));
      setClockShort(now.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', hour12: false }));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  const loadCloudState = useCallback(async (orgId: string) => {
    const [ordersRes, rfRes, alertsRes] = await Promise.all([
      supabase
        .from('orders')
        .select('id, code, stage, pallet_count, updated_at')
        .eq('org_id', orgId)
        .order('updated_at', { ascending: false })
        .limit(50),
      supabase
        .from('rf_events')
        .select('id, event_type, pallets, created_at')
        .eq('org_id', orgId)
        .order('created_at', { ascending: false })
        .limit(30),
      supabase
        .from('alerts')
        .select('id, message, severity, resolved, created_at')
        .eq('org_id', orgId)
        .eq('resolved', false)
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    if (!ordersRes.error) setOrders(ordersRes.data || []);
    if (!rfRes.error) setRfEvents(rfRes.data || []);
    if (!alertsRes.error) setAlerts(alertsRes.data || []);
  }, []);

  const bootSession = useCallback(
    async (user: User) => {
      setSessionUser(user);
      setAuthError('');
      const { data: prof, error } = await supabase
        .from('profiles')
        .select('id, org_id, full_name, role, organizations(name)')
        .eq('id', user.id)
        .single();

      if (error || !prof) {
        setProfile(null);
        setAuthError('Perfil no vinculado en Supabase.');
        return;
      }

      const normalized: ProfileData = {
        id: prof.id,
        org_id: prof.org_id,
        full_name: prof.full_name,
        role: prof.role,
        organizations: Array.isArray(prof.organizations) ? prof.organizations[0] : prof.organizations,
      };
      setProfile(normalized);
      await loadCloudState(normalized.org_id);
      setCurrentTab('menu');
    },
    [loadCloudState]
  );

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active && data?.session?.user) {
        void bootSession(data.session.user);
      }
    });
    return () => {
      active = false;
    };
  }, [bootSession]);

  useEffect(() => {
    if (!profile?.org_id) return;
    const channel = supabase
      .channel(`logicore_org_${profile.org_id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `org_id=eq.${profile.org_id}` },
        () => void loadCloudState(profile.org_id)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rf_events', filter: `org_id=eq.${profile.org_id}` },
        () => void loadCloudState(profile.org_id)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'alerts', filter: `org_id=eq.${profile.org_id}` },
        () => void loadCloudState(profile.org_id)
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [profile?.org_id, loadCloudState]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    const { data, error } = await supabase.auth.signInWithPassword({
      email: authEmail.trim(),
      password: authPassword,
    });
    setAuthLoading(false);
    if (error || !data.session?.user) {
      setAuthError(error?.message || 'No se pudo iniciar sesión.');
      return;
    }
    await bootSession(data.session.user);
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setSessionUser(null);
    setProfile(null);
    setOrders([]);
    setRfEvents([]);
    setAlerts([]);
    setCurrentTab('menu');
  };

  const palletsDone = useMemo(
    () => rfEvents.reduce((acc, r) => acc + (Number(r.pallets) || 0), 0),
    [rfEvents]
  );
  const activeOps = useMemo(() => DEMO_OPERATORS.filter((o) => o.status === 'Activo').length, []);
  const hsePct = useMemo(() => {
    if (!checklist.length) return 0;
    const done = checklist.filter((c) => c.done).length;
    return Math.round((done / checklist.length) * 100);
  }, [checklist]);
  const palletsPct = Math.min(100, (palletsDone / palletsMeta) * 100);

  const filteredOrders = useMemo(
    () =>
      stageFilter === 'Todos'
        ? orders
        : orders.filter((o) => (STAGE_LABELS[o.stage] || o.stage) === stageFilter),
    [orders, stageFilter]
  );

  const filteredOperators = useMemo(
    () =>
      operatorFilter === 'Todos'
        ? DEMO_OPERATORS
        : DEMO_OPERATORS.filter((o) => o.area === operatorFilter),
    [operatorFilter]
  );

  const toggleChecklist = (id: number) => {
    if (!profile || !canEditTab(profile.role, 'safety')) return;
    setChecklist((prev) => {
      const next = prev.map((c) => (c.id === id ? { ...c, done: !c.done } : c));
      try {
        localStorage.setItem(CHECKLIST_KEY, JSON.stringify(next));
      } catch {
        // Ignora errores de cuota en almacenamiento local
      }
      return next;
    });
  };

  const addNewOrder = async () => {
    if (!profile || !canEditTab(profile.role, 'flow')) return;
    const code = newCode.trim();
    if (!code) {
      showToast('Escribe un código de orden');
      return;
    }
    const count = Math.max(1, Number(newPallets) || 1);
    const { error } = await supabase.from('orders').insert({
      org_id: profile.org_id,
      code,
      stage: newStage,
      pallet_count: count,
    });
    if (error) {
      showToast(`Error: ${error.message}`);
      return;
    }
    setNewCode('');
    setNewClient('');
    setNewPallets(2);
    setIsOrderModalOpen(false);
    showToast(`Orden ${code} creada`);
    await loadCloudState(profile.org_id);
  };

  const advanceOrder = async (id: string, currentStage: string) => {
    if (!profile || !canEditTab(profile.role, 'flow')) return;
    const idx = STAGES_FLOW.indexOf(currentStage as StageKey);
    const nextStage = STAGES_FLOW[Math.min(STAGES_FLOW.length - 1, Math.max(0, idx) + 1)];
    const { error } = await supabase
      .from('orders')
      .update({ stage: nextStage, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('org_id', profile.org_id);
    if (error) {
      showToast(`Error: ${error.message}`);
      return;
    }
    showToast(`Etapa: ${STAGE_LABELS[nextStage]}`);
    await loadCloudState(profile.org_id);
  };

  const submitTerminalAction = async () => {
    if (!profile || !canEditTab(profile.role, 'terminal')) return;
    const pallets = Math.max(1, Number(termPallets) || 1);
    const detail = termDetail.trim();

    if (termType === 'alerta') {
      const { error } = await supabase.from('alerts').insert({
        org_id: profile.org_id,
        message: detail || 'Incidencia RF',
        severity: 'high',
        resolved: false,
      });
      if (error) {
        showToast(`Error alerta: ${error.message}`);
        return;
      }
      showToast('Alerta enviada');
    } else {
      const { error } = await supabase.from('rf_events').insert({
        org_id: profile.org_id,
        operator_id: profile.id,
        event_type: termType,
        pallets,
      });
      if (error) {
        showToast(`Error RF: ${error.message}`);
        return;
      }
      showToast(`Registrado (${pallets} pallet/s)`);
    }
    setTermDetail('');
    await loadCloudState(profile.org_id);
  };

  const resolveAlert = async (id: string) => {
    if (!profile || !canEditTab(profile.role, 'dashboard') || resolvingAlertId) return;
    setResolvingAlertId(id);
    try {
      const { error } = await supabase
        .from('alerts')
        .update({ resolved: true })
        .eq('id', id)
        .eq('org_id', profile.org_id);
      if (error) {
        showToast(`Error: ${error.message}`);
        return;
      }
      setConfirmingAlertId(null);
      showToast('Alerta resuelta');
      await loadCloudState(profile.org_id);
    } finally {
      setResolvingAlertId(null);
    }
  };

  const exportCSV = () => {
    const rows = [
      ['Código', 'Etapa', 'Pallets'],
      ...orders.map((o) => [o.code, STAGE_LABELS[o.stage] || o.stage, o.pallet_count]),
    ];
    const csv = rows.map((r) => r.map(escapeCsvField).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = 'logicore_nube_reporte.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!sessionUser || !profile) {
    return (
      <section className="min-h-screen flex items-center justify-center p-4">
        <form onSubmit={handleLogin} className="lc-card w-full max-w-md p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center font-mono font-bold">
              LC
            </div>
            <div>
              <h1 className="font-display font-extrabold text-lg text-slate-900">LogiCore Control</h1>
              <p className="text-xs text-slate-500">Acceso corporativo en la nube (Supabase)</p>
            </div>
          </div>
          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Correo corporativo</label>
              <input
                type="email"
                required
                autoComplete="username"
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm"
                placeholder="usuario@empresa.com"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Contraseña</label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm"
                placeholder="••••••••"
              />
            </div>
            <button type="submit" disabled={authLoading} className="lc-btn-primary w-full text-sm font-semibold">
              {authLoading ? 'Ingresando...' : 'Ingresar a la torre'}
            </button>
            {authError && <p className="text-xs font-semibold text-rose-700">{authError}</p>}
          </div>
        </form>
      </section>
    );
  }

  const orgName = profile.organizations?.name || 'Empresa';
  const orgId = profile.org_id;
  const isMenu = currentTab === 'menu';
  const canEditDashboard = canEditTab(profile.role, 'dashboard');
  const canEditFlow = canEditTab(profile.role, 'flow');
  const canEditSafety = canEditTab(profile.role, 'safety');
  const canEditTerminal = canEditTab(profile.role, 'terminal');

  const titles: Record<TabId, string> = {
    menu: 'Menú de Módulos',
    dashboard: 'Centro de Comando',
    flow: 'Flujo Logístico',
    operators: 'Operarios',
    safety: 'Seguridad y Normas',
    terminal: 'Terminal Operario',
    reports: 'Reportes',
  };

  return (
    <div className="min-h-screen flex flex-col">
      {!isMenu && (
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
          <div className="max-w-7xl mx-auto px-3 lg:px-6 h-14 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button onClick={() => setCurrentTab('menu')} className="flex items-center gap-2 text-left shrink-0">
                <div className="w-8 h-8 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center font-mono font-bold text-xs">
                  LC
                </div>
                <span className="font-display font-bold text-slate-900 text-sm truncate">
                  {titles[currentTab]}
                </span>
              </button>
              <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-600">
                {profile.role}
              </span>
            </div>

            <div className="hidden md:flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 font-semibold border border-blue-100">
                OTIF <strong className="font-mono">96.4%</strong>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 font-semibold border border-rose-100">
                <strong className="font-mono">{alerts.length}</strong> alertas
              </span>
              <span className="font-mono text-[11px] text-slate-500 px-1">{clockFull}</span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => setCurrentTab('menu')}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-blue-600" />
                <span>Menú</span>
              </button>
              <button
                onClick={() => void handleLogout()}
                className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 flex items-center gap-1"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Salir</span>
              </button>
            </div>
          </div>
        </header>
      )}

      <main
        className={
          isMenu
            ? 'flex-1 w-full p-0'
            : 'flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 pt-3 pb-24 lg:pb-6'
        }
      >
        {toastMsg && (
          <div className="fixed bottom-20 lg:bottom-5 right-4 z-50 flex items-center gap-2 bg-slate-900/95 text-white border border-amber-400/60 px-3.5 py-2 rounded-full text-xs font-medium shadow-lg">
            <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

        {currentTab === 'menu' && (
          <section className="fade-in">
            <div className="futuristic-stage">
              <div className="futuristic-shell">
                <aside className="hidden lg:flex pc-brand-pane p-8 flex-col justify-between">
                  <div className="space-y-4">
                    <div className="w-14 h-14 rounded-2xl bg-blue-500/20 border border-blue-300/35 text-blue-300 flex items-center justify-center">
                      <Box className="w-8 h-8" />
                    </div>
                    <div>
                      <h2 className="font-display font-extrabold text-3xl leading-tight tracking-tight">
                        LogiCore
                        <br />
                        Control
                      </h2>
                      <p className="text-sm text-slate-300 mt-2 font-medium">{orgName}</p>
                    </div>
                  </div>
                  <div className="space-y-2 text-sm">
                    <div className="flex items-center gap-2 font-semibold text-white">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                      <span>Supabase Sync · {profile.role}</span>
                    </div>
                    <p className="font-mono text-xs text-slate-400">v2.0-cloud · {clockShort}</p>
                    <button onClick={() => void handleLogout()} className="mt-2 text-xs text-rose-300 hover:underline">
                      Cerrar sesión
                    </button>
                  </div>
                </aside>

                <div className="hidden lg:flex flex-col justify-center p-5 bg-[#eef2f8]">
                  <div className="rounded-3xl bg-white border border-slate-200/90 shadow-sm overflow-hidden">
                    {[
                      { id: 'dashboard' as TabId, title: 'Centro de Comando', desc: 'KPIs y alertas', icon: LayoutGrid, tone: 'tone-blue' },
                      { id: 'flow' as TabId, title: 'Flujo Logístico', desc: 'Órdenes en curso', icon: Workflow, tone: 'tone-purple' },
                      { id: 'operators' as TabId, title: 'Operarios', desc: 'Dotación del turno', icon: Users, tone: 'tone-green' },
                      { id: 'safety' as TabId, title: 'Seguridad', desc: 'Checklist y normas', icon: ShieldCheck, tone: 'tone-amber' },
                      { id: 'terminal' as TabId, title: 'Terminal', desc: 'Registro rápido RF', icon: Smartphone, tone: 'tone-slate' },
                      { id: 'reports' as TabId, title: 'Reportes', desc: 'Exportar turno', icon: FileSpreadsheet, tone: 'tone-teal' },
                    ].map((item) => {
                      const Icon = item.icon;
                      return (
                        <button key={item.id} onClick={() => setCurrentTab(item.id)} className="pc-list-row">
                          <div className="flex items-center gap-4 min-w-0">
                            <span className={`lc-icon-box ${item.tone}`}>
                              <Icon className="w-6 h-6" />
                            </span>
                            <div>
                              <h3 className="font-display font-bold text-slate-900 text-base">{item.title}</h3>
                              <p className="text-xs text-slate-500">{item.desc}</p>
                            </div>
                          </div>
                          <ChevronRight className="w-5 h-5 text-slate-700" />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Vista móvil compacta: todo entra en 1 pantalla sin tanto scroll */}
                <div className="flex lg:hidden flex-col gap-2.5 p-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-white/95 border border-slate-200 flex items-center justify-center text-blue-600 shrink-0">
                        <Box className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h2 className="font-display font-extrabold text-slate-950 text-base leading-tight truncate">
                          LogiCore Control
                        </h2>
                        <p className="text-[11px] text-slate-700 font-medium truncate">
                          {orgName} · {profile.role}
                        </p>
                      </div>
                    </div>
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900 text-white text-[11px] font-mono font-semibold shrink-0">
                      <span>{palletsDone}/{palletsMeta}</span>
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <button onClick={() => setCurrentTab('dashboard')} className="futuristic-tile p-3 text-left flex flex-col justify-between min-h-[112px]">
                      <div className="flex items-start justify-between gap-2">
                        <span className="lc-icon-box tone-blue !w-9 !h-9"><LayoutGrid className="w-4 h-4" /></span>
                        <span className="lc-metric-pill !text-[10px]">{palletsDone}/{palletsMeta}</span>
                      </div>
                      <div className="mt-2 flex items-end justify-between gap-1">
                        <div>
                          <h4 className="font-display font-bold text-slate-900 text-xs">Centro de Comando</h4>
                          <p className="text-[11px] text-slate-500">{alerts.length} alertas</p>
                        </div>
                        <span className="futuristic-arrow !w-6 !h-6"><ArrowRight className="w-3 h-3" /></span>
                      </div>
                    </button>

                    <button onClick={() => setCurrentTab('flow')} className="futuristic-tile p-3 text-left flex flex-col justify-between min-h-[112px]">
                      <div className="flex items-start justify-between gap-2">
                        <span className="lc-icon-box tone-purple !w-9 !h-9"><Workflow className="w-4 h-4" /></span>
                        <span className="lc-metric-pill !text-[10px]">{orders.length}</span>
                      </div>
                      <div className="mt-2 flex items-end justify-between gap-1">
                        <div>
                          <h4 className="font-display font-bold text-slate-900 text-xs">Flujo Logístico</h4>
                          <p className="text-[11px] text-slate-500">Órdenes</p>
                        </div>
                        <span className="futuristic-arrow !w-6 !h-6"><ArrowRight className="w-3 h-3" /></span>
                      </div>
                    </button>

                    <button onClick={() => setCurrentTab('operators')} className="futuristic-tile p-3 text-left flex flex-col justify-between min-h-[112px]">
                      <div className="flex items-start justify-between gap-2">
                        <span className="lc-icon-box tone-green !w-9 !h-9"><Users className="w-4 h-4" /></span>
                        <span className="lc-metric-pill !text-[10px]">{activeOps}/{DEMO_OPERATORS.length}</span>
                      </div>
                      <div className="mt-2 flex items-end justify-between gap-1">
                        <div>
                          <h4 className="font-display font-bold text-slate-900 text-xs">Operarios</h4>
                          <p className="text-[11px] text-slate-500">Dotación</p>
                        </div>
                        <span className="futuristic-arrow !w-6 !h-6"><ArrowRight className="w-3 h-3" /></span>
                      </div>
                    </button>

                    <button onClick={() => setCurrentTab('safety')} className="futuristic-tile p-3 text-left flex flex-col justify-between min-h-[112px]">
                      <div className="flex items-start justify-between gap-2">
                        <span className="lc-icon-box tone-amber !w-9 !h-9"><ShieldCheck className="w-4 h-4" /></span>
                        <span className="lc-metric-pill !text-[10px]">{hsePct}%</span>
                      </div>
                      <div className="mt-2 flex items-end justify-between gap-1">
                        <div>
                          <h4 className="font-display font-bold text-slate-900 text-xs">Seguridad</h4>
                          <p className="text-[11px] text-slate-500">Checklist</p>
                        </div>
                        <span className="futuristic-arrow !w-6 !h-6"><ArrowRight className="w-3 h-3" /></span>
                      </div>
                    </button>

                    <button onClick={() => setCurrentTab('terminal')} className="futuristic-tile p-3 text-left flex flex-col justify-between min-h-[112px]">
                      <div className="flex items-start justify-between gap-2">
                        <span className="lc-icon-box tone-slate !w-9 !h-9"><Smartphone className="w-4 h-4" /></span>
                        <span className="lc-metric-pill !text-[10px]">RF</span>
                      </div>
                      <div className="mt-2 flex items-end justify-between gap-1">
                        <div>
                          <h4 className="font-display font-bold text-slate-900 text-xs">Terminal</h4>
                          <p className="text-[11px] text-slate-500">Registro RF</p>
                        </div>
                        <span className="futuristic-arrow !w-6 !h-6"><ArrowRight className="w-3 h-3" /></span>
                      </div>
                    </button>

                    <button onClick={() => setCurrentTab('reports')} className="futuristic-tile p-3 text-left flex flex-col justify-between min-h-[112px]">
                      <div className="flex items-start justify-between gap-2">
                        <span className="lc-icon-box tone-teal !w-9 !h-9"><FileSpreadsheet className="w-4 h-4" /></span>
                        <span className="lc-metric-pill !text-[10px]">CSV</span>
                      </div>
                      <div className="mt-2 flex items-end justify-between gap-1">
                        <div>
                          <h4 className="font-display font-bold text-slate-900 text-xs">Reportes</h4>
                          <p className="text-[11px] text-slate-500">Exportar</p>
                        </div>
                        <span className="futuristic-arrow !w-6 !h-6"><ArrowRight className="w-3 h-3" /></span>
                      </div>
                    </button>
                  </div>

                  <div className="futuristic-footer px-3.5 py-2.5 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2 font-medium">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span>Nube activa · {clockShort}</span>
                    </div>
                    <button
                      onClick={() => void handleLogout()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/20 border border-rose-400/40 text-rose-200 font-semibold"
                    >
                      <LogOut className="w-3 h-3" />
                      Salir
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {currentTab === 'dashboard' && (
          <section className="fade-in space-y-3 sm:space-y-4">
            <div className="lc-card p-3.5 sm:p-4 flex flex-col">
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="font-display font-bold text-slate-900 text-sm sm:text-base">Alertas del turno</h3>
                <span className="text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-full">
                  {alerts.length}
                </span>
              </div>
              <div className="space-y-2 overflow-y-auto max-h-56">
                {alerts.length ? (
                  alerts.map((a) => (
                    <div
                      key={a.id}
                      className="p-2.5 rounded-xl border border-slate-200 border-l-4 border-l-rose-500 bg-rose-50/40 flex items-center justify-between gap-2"
                    >
                      <p className="text-xs font-semibold text-slate-900 min-w-0 break-words">{a.message}</p>
                      {canEditDashboard && (
                        confirmingAlertId === a.id ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={resolvingAlertId === a.id}
                              onClick={() => void resolveAlert(a.id)}
                              className="px-2 py-1 rounded-md text-[11px] font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60"
                            >
                              {resolvingAlertId === a.id ? '...' : 'Sí'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmingAlertId(null)}
                              className="px-2 py-1 rounded-md text-[11px] font-medium bg-slate-100 text-slate-700 hover:bg-slate-200"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmingAlertId(a.id)}
                            className="px-2.5 py-1 rounded-md text-[11px] font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 shrink-0"
                          >
                            Resolver
                          </button>
                        )
                      )}
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-500 py-2 text-center">Sin alertas abiertas.</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3">
              <div className="lc-card p-3 border-t-4 border-t-blue-600">
                <span className="text-[11px] font-semibold text-slate-500 uppercase">Pallets RF hoy</span>
                <div className="flex items-baseline gap-1 mt-1">
                  <span className="font-mono text-2xl font-bold text-slate-900">{palletsDone}</span>
                  <span className="font-mono text-xs text-slate-500">/ {palletsMeta}</span>
                </div>
                <div className="mt-2 w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                  <div className="bg-blue-600 h-full rounded-full" style={{ width: `${palletsPct}%` }} />
                </div>
              </div>

              <div className="lc-card p-3 border-t-4 border-t-emerald-500">
                <span className="text-[11px] font-semibold text-slate-500 uppercase">OTIF</span>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="font-mono text-2xl font-bold text-slate-900">96.4%</span>
                  <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-full">
                    Meta 95%
                  </span>
                </div>
              </div>

              <div className="lc-card p-3 border-t-4 border-t-indigo-500">
                <span className="text-[11px] font-semibold text-slate-500 uppercase">Dotación</span>
                <div className="flex items-baseline gap-1 mt-1">
                  <span className="font-mono text-2xl font-bold text-slate-900">{activeOps}</span>
                  <span className="font-mono text-xs text-slate-500">/ {DEMO_OPERATORS.length}</span>
                </div>
              </div>

              <div className="lc-card p-3 border-t-4 border-t-amber-500">
                <span className="text-[11px] font-semibold text-slate-500 uppercase">Seguridad</span>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="font-mono text-2xl font-bold text-slate-900">{hsePct}%</span>
                  <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-full">
                    {hsePct === 100 ? 'Listo' : 'Pendiente'}
                  </span>
                </div>
              </div>
            </div>
          </section>
        )}

        {currentTab === 'flow' && (
          <section className="fade-in space-y-3">
            <div className="lc-card p-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
                {['Todos', 'Recepción', 'Picking', 'Armado', 'Despacho'].map((stage) => (
                  <button
                    key={stage}
                    onClick={() => setStageFilter(stage)}
                    className={`stage-btn px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 ${
                      stageFilter === stage ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {stage}
                  </button>
                ))}
              </div>
              {canEditFlow && (
                <button
                  onClick={() => setIsOrderModalOpen(true)}
                  className="lc-btn-primary px-3.5 py-1.5 text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nueva orden
                </button>
              )}
            </div>

            <div className="md:hidden space-y-2">
              {filteredOrders.map((o) => (
                <div key={o.id} className="lc-card p-3 flex items-center justify-between gap-2">
                  <div>
                    <p className="font-mono text-xs font-bold text-blue-700">{o.code}</p>
                    <p className="text-xs text-slate-600">
                      {STAGE_LABELS[o.stage] || o.stage} · {o.pallet_count} pallets
                    </p>
                  </div>
                  {o.stage === 'dispatch' ? (
                    <span className="text-xs font-semibold text-emerald-700">Listo</span>
                  ) : canEditFlow ? (
                    <button onClick={() => void advanceOrder(o.id, o.stage)} className="lc-btn-secondary px-2.5 py-1 text-xs font-semibold">
                      Avanzar
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-400">Lectura</span>
                  )}
                </div>
              ))}
            </div>

            <div className="hidden md:block lc-card overflow-hidden">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                    <th className="py-2.5 px-4 font-semibold">Código</th>
                    <th className="py-2.5 px-4 font-semibold">Cliente</th>
                    <th className="py-2.5 px-4 font-semibold">Pallets</th>
                    <th className="py-2.5 px-4 font-semibold">Etapa</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredOrders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-2.5 px-4 font-mono text-xs font-bold text-blue-700">{o.code}</td>
                      <td className="py-2.5 px-4 text-slate-700">Cuenta vinculada</td>
                      <td className="py-2.5 px-4 font-mono text-xs">{o.pallet_count}</td>
                      <td className="py-2.5 px-4">
                        <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                          {STAGE_LABELS[o.stage] || o.stage}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {o.stage === 'dispatch' ? (
                          <span className="text-xs font-semibold text-emerald-700">Listo</span>
                        ) : canEditFlow ? (
                          <button
                            onClick={() => void advanceOrder(o.id, o.stage)}
                            className="lc-btn-secondary text-xs font-semibold px-3 py-1"
                          >
                            Avanzar
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Solo lectura</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {currentTab === 'operators' && (
          <section className="fade-in space-y-3">
            <div className="lc-card p-3 flex items-center gap-1.5 overflow-x-auto">
              <span className="text-xs font-medium text-slate-500 mr-1 shrink-0">Área:</span>
              {['Todos', 'Picking', 'Bodega', 'Despacho', 'Producción'].map((area) => (
                <button
                  key={area}
                  onClick={() => setOperatorFilter(area)}
                  className={`op-filter-btn px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 ${
                    operatorFilter === area ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {area}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {filteredOperators.map((op) => (
                <div key={op.id} className="lc-card p-3 flex items-center justify-between gap-2">
                  <div>
                    <strong className="text-sm block">{op.name}</strong>
                    <p className="text-xs text-slate-500">
                      {op.role} · {op.area}
                    </p>
                  </div>
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 shrink-0">
                    {op.status}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {currentTab === 'safety' && (
          <section className="fade-in grid grid-cols-1 lg:grid-cols-3 gap-3.5">
            <div className="lg:col-span-2 lc-card p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-display font-bold text-slate-900 text-sm sm:text-base">Checklist previo al turno</h3>
                  <p className="text-xs text-slate-500">
                    {canEditSafety ? 'Toca cada ítem para marcarlo' : 'Solo lectura para tu rol'}
                  </p>
                </div>
                <span className="text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200 px-2.5 py-1 rounded-full">
                  {hsePct}%
                </span>
              </div>
              <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${hsePct}%` }} />
              </div>
              <div className="space-y-2">
                {checklist.map((c) => (
                  <label
                    key={c.id}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200 ${
                      canEditSafety ? 'cursor-pointer' : 'opacity-80'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={c.done}
                      disabled={!canEditSafety}
                      onChange={() => toggleChecklist(c.id)}
                      className="w-4 h-4 accent-blue-600 shrink-0"
                    />
                    <span className={`text-xs sm:text-sm ${c.done ? 'line-through text-slate-400' : 'text-slate-800'}`}>
                      {c.label}
                    </span>
                  </label>
                ))}
              </div>
            </div>

            <div className="lc-card p-4 space-y-2.5">
              <h3 className="font-display font-bold text-slate-900 text-sm sm:text-base">Procedimientos</h3>
              <div className="p-3 rounded-xl bg-blue-50/70 border border-blue-200 text-xs">
                <p className="font-semibold text-blue-900">Armado de pallets</p>
                <p className="text-slate-700 mt-1">Altura máx. 1.80 m, peso máx. 900 kg, esquineros y film en base.</p>
              </div>
              <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-xs">
                <p className="font-semibold text-amber-900">Tránsito de grúas</p>
                <p className="text-slate-700 mt-1">Velocidad máx. 10 km/h, bocina en cruces ciegos.</p>
              </div>
            </div>
          </section>
        )}

        {currentTab === 'terminal' && (
          <section className="fade-in">
            <div className="max-w-md mx-auto lc-card overflow-hidden">
              <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
                <div>
                  <h3 className="font-display font-bold text-sm">Terminal Operario RF</h3>
                  <p className="text-[11px] text-slate-300">Escribe directo en Supabase</p>
                </div>
                <span className="text-[11px] font-semibold text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                  En línea
                </span>
              </div>
              <div className="p-4 space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tipo de registro</label>
                  <select
                    value={termType}
                    disabled={!canEditTerminal}
                    onChange={(e) => setTermType(e.target.value as 'pallet_armado' | 'picking_ok' | 'alerta')}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm disabled:opacity-60"
                  >
                    <option value="pallet_armado">Pallet armado (+pallets)</option>
                    <option value="picking_ok">Picking validado</option>
                    <option value="alerta">Reportar problema o alerta</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Pallets</label>
                    <input
                      type="number"
                      min={1}
                      disabled={!canEditTerminal}
                      value={termPallets}
                      onChange={(e) => setTermPallets(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm font-mono disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Detalle / Código</label>
                    <input
                      type="text"
                      disabled={!canEditTerminal}
                      value={termDetail}
                      onChange={(e) => setTermDetail(e.target.value)}
                      placeholder="Ej: Andén 3"
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-sm disabled:opacity-60"
                    />
                  </div>
                </div>
                {canEditTerminal && (
                  <button onClick={() => void submitTerminalAction()} className="lc-btn-primary w-full py-2.5 text-sm font-semibold">
                    Enviar registro a la nube
                  </button>
                )}
                <div className="pt-2 border-t border-slate-200">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-semibold text-slate-500">Últimos registros RF</span>
                    <button onClick={() => void loadCloudState(orgId)} className="text-xs text-blue-700 font-semibold">
                      Refrescar
                    </button>
                  </div>
                  <div className="space-y-1 text-xs">
                    {rfEvents.slice(0, 8).map((r) => (
                      <div key={r.id} className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 flex justify-between">
                        <span>
                          {r.event_type} ({r.pallets} pallets)
                        </span>
                        <span className="text-slate-400">
                          {new Date(r.created_at).toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {currentTab === 'reports' && (
          <section className="fade-in space-y-3.5">
            <div className="lc-card p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-slate-900 text-sm sm:text-base">Reportes del turno</h3>
                <p className="text-xs text-slate-500">Exporta las órdenes reales de tu empresa</p>
              </div>
              <button onClick={exportCSV} className="lc-btn-primary px-4 py-2 text-xs font-semibold flex items-center justify-center gap-1.5">
                <Download className="w-4 h-4" />
                Exportar a Excel (CSV)
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div className="lc-card p-3.5 border-t-4 border-t-blue-600">
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Órdenes</p>
                <p className="font-mono text-2xl font-bold mt-1">{orders.length}</p>
              </div>
              <div className="lc-card p-3.5 border-t-4 border-t-emerald-500">
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Pallets RF</p>
                <p className="font-mono text-2xl font-bold mt-1">{palletsDone}</p>
              </div>
              <div className="lc-card p-3.5 border-t-4 border-t-rose-500">
                <p className="text-[11px] font-semibold text-slate-500 uppercase">Alertas</p>
                <p className="font-mono text-2xl font-bold text-rose-600 mt-1">{alerts.length}</p>
              </div>
            </div>
          </section>
        )}
      </main>

      {!isMenu && (
        <nav className="fixed bottom-0 inset-x-0 z-30 lg:hidden bg-slate-950/95 border-t border-slate-800 px-2 py-1">
          <div className="max-w-md mx-auto grid grid-cols-4 gap-1 text-[11px] font-semibold">
            <button onClick={() => setCurrentTab('menu')} className="flex flex-col items-center justify-center py-1 rounded-xl text-slate-200 min-h-[42px]">
              <LayoutGrid className="w-4 h-4 mb-0.5 text-sky-400" />
              Menú
            </button>
            <button onClick={() => setCurrentTab('dashboard')} className="flex flex-col items-center justify-center py-1 rounded-xl text-slate-200 min-h-[42px]">
              <Activity className="w-4 h-4 mb-0.5 text-blue-400" />
              Centro
            </button>
            <button onClick={() => setCurrentTab('flow')} className="flex flex-col items-center justify-center py-1 rounded-xl text-slate-200 min-h-[42px]">
              <Workflow className="w-4 h-4 mb-0.5 text-violet-400" />
              Flujo
            </button>
            <button onClick={() => setCurrentTab('terminal')} className="flex flex-col items-center justify-center py-1 rounded-xl text-slate-200 min-h-[42px]">
              <Smartphone className="w-4 h-4 mb-0.5 text-emerald-400" />
              RF
            </button>
          </div>
        </nav>
      )}

      {isOrderModalOpen && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4">
          <div className="lc-card w-full max-w-md overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <h3 className="font-display font-bold text-sm">Nueva orden</h3>
              <button onClick={() => setIsOrderModalOpen(false)} className="text-slate-300 hover:text-white">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-sm">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Código</label>
                <input
                  type="text"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value)}
                  placeholder="Ej: OT-4020"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Cliente</label>
                <input
                  type="text"
                  value={newClient}
                  onChange={(e) => setNewClient(e.target.value)}
                  placeholder="Ej: Retail Sur S.A."
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Pallets</label>
                  <input
                    type="number"
                    min={1}
                    value={newPallets}
                    onChange={(e) => setNewPallets(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 font-mono text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Etapa inicial</label>
                  <select
                    value={newStage}
                    onChange={(e) => setNewStage(e.target.value as StageKey)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  >
                    <option value="reception">Recepción</option>
                    <option value="picking">Picking</option>
                    <option value="dispatch">Despacho</option>
                  </select>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button onClick={() => setIsOrderModalOpen(false)} className="lc-btn-secondary px-4 py-2 text-xs font-semibold">
                  Cancelar
                </button>
                <button onClick={() => void addNewOrder()} className="lc-btn-primary px-4 py-2 text-xs font-semibold">
                  Crear orden
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}