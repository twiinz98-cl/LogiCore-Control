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
type RoleKey = 'admin' | 'supervisor' | 'operator';
type AuthMode = 'login' | 'register';

interface ProfileData {
  id: string;
  org_id: string;
  full_name: string | null;
  role: string;
  organizations?: { name?: string | null } | null;
}

interface ActiveWorker {
  id: string;
  worker_code: string;
  full_name: string;
  role: string;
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
  worker_code?: string | null;
  worker_name?: string | null;
}

interface AlertRow {
  id: string;
  message: string;
  severity: string;
  resolved: boolean;
  created_at: string;
}

interface OperatorRow {
  id: string;
  full_name: string | null;
  role: string;
  org_id: string;
}

interface ChecklistItem {
  id: number;
  label: string;
  done: boolean;
}

const CHECKLIST_KEY = 'logicore_cloud_checklist_v1';
const PENDING_REG_KEY = 'logicore_pending_company_reg_v1';
const ACTIVE_WORKER_KEY = 'logicore_active_worker_v1';
const STAGES_FLOW: StageKey[] = ['reception', 'picking', 'dispatch'];
const STAGE_LABELS: Record<string, string> = {
  reception: 'Recepción',
  picking: 'Picking',
  armado: 'Armado',
  dispatch: 'Despacho',
};

const ROLE_LABELS: Record<string, string> = {
  admin: 'Administrador',
  supervisor: 'Supervisor',
  operator: 'Operario',
};

const ROLE_SHORT: Record<string, string> = {
  admin: 'Admin',
  supervisor: 'Supervisor',
  operator: 'Operario',
};

const ROLE_OPTIONS: Array<{
  key: RoleKey;
  title: string;
  subtitle: string;
  modulesCount: string;
  entryTab: TabId;
}> = [
  {
    key: 'operator',
    title: 'Operario (Piso / RF)',
    subtitle: 'Entra directo a Terminal RF y Seguridad con tu ID',
    modulesCount: '2 módulos',
    entryTab: 'terminal',
  },
  {
    key: 'supervisor',
    title: 'Supervisor (Jefe de turno)',
    subtitle: 'Entra a Torre de Turno, Flujo, Operarios y Reportes',
    modulesCount: '4 módulos',
    entryTab: 'dashboard',
  },
  {
    key: 'admin',
    title: 'Administrador (Cuenta)',
    subtitle: 'Acceso completo a módulos y reportes',
    modulesCount: '6 módulos',
    entryTab: 'menu',
  },
];

const DEFAULT_CHECKLIST: ChecklistItem[] = [
  { id: 1, label: 'EPP completo (casco, calzado y chaleco reflectante)', done: true },
  { id: 2, label: 'Frenos, luces y bocina de grúas verificados', done: true },
  { id: 3, label: 'Pasillos y salidas de emergencia despejados', done: true },
  { id: 4, label: 'Film stretch y esquineros disponibles', done: false },
  { id: 5, label: 'Lectores RF cargados al 100%', done: false },
];

function useNeedsScroll(ref: React.RefObject<HTMLElement | null>, dep: unknown) {
  const [needsScroll, setNeedsScroll] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const check = () => {
      setNeedsScroll(el.scrollHeight > el.clientHeight + 2);
    };

    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    window.addEventListener('resize', check);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', check);
    };
  }, [ref, dep]);

  return needsScroll;
}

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

function savePendingRegistration(companyName: string, fullName: string) {
  try {
    localStorage.setItem(
      PENDING_REG_KEY,
      JSON.stringify({ companyName: companyName.trim(), fullName: fullName.trim() })
    );
  } catch {
    // Ignora errores de cuota
  }
}

function loadPendingRegistration(): { companyName: string; fullName: string } | null {
  try {
    const raw = localStorage.getItem(PENDING_REG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.companyName === 'string' && parsed.companyName.trim()) {
      return {
        companyName: parsed.companyName.trim(),
        fullName: typeof parsed.fullName === 'string' ? parsed.fullName.trim() : 'Administrador',
      };
    }
    return null;
  } catch {
    return null;
  }
}

function clearPendingRegistration() {
  try {
    localStorage.removeItem(PENDING_REG_KEY);
  } catch {
    // Ignora errores
  }
}

function saveActiveWorker(worker: ActiveWorker | null) {
  try {
    if (!worker) {
      localStorage.removeItem(ACTIVE_WORKER_KEY);
    } else {
      localStorage.setItem(ACTIVE_WORKER_KEY, JSON.stringify(worker));
    }
  } catch {
    // Ignora errores de cuota
  }
}

function loadActiveWorker(): ActiveWorker | null {
  try {
    const raw = localStorage.getItem(ACTIVE_WORKER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.worker_code === 'string' && typeof parsed.full_name === 'string') {
      return parsed as ActiveWorker;
    }
    return null;
  } catch {
    return null;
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
  const [previewRole, setPreviewRole] = useState<RoleKey>('admin');
  const [roleGateOpen, setRoleGateOpen] = useState(false);

  const [activeWorker, setActiveWorker] = useState<ActiveWorker | null>(() => loadActiveWorker());
  const [workerGateStep, setWorkerGateStep] = useState(false);
  const [workerCodeInput, setWorkerCodeInput] = useState('');
  const [workerError, setWorkerError] = useState('');
  const [workerLoading, setWorkerLoading] = useState(false);

  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [companyNameInput, setCompanyNameInput] = useState('');
  const [fullNameInput, setFullNameInput] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  const [currentTab, setCurrentTab] = useState<TabId>('menu');
  const [clockFull, setClockFull] = useState('--:--:--');
  const [clockShort, setClockShort] = useState('--:--');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [rfEvents, setRfEvents] = useState<RfEventRow[]>([]);
  const [alerts, setAlerts] = useState<AlertRow[]>([]);
  const [operators, setOperators] = useState<OperatorRow[]>([]);
  const [checklist, setChecklist] = useState<ChecklistItem[]>(loadInitialChecklist);

  const [stageFilter, setStageFilter] = useState('Todos');
  const [roleFilter, setRoleFilter] = useState('Todos');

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
  const alertsScrollRef = useRef<HTMLDivElement | null>(null);
  const rfScrollRef = useRef<HTMLDivElement | null>(null);
  const palletsMeta = 450;

  const alertsNeedScroll = useNeedsScroll(alertsScrollRef, alerts.length);
  const rfNeedScroll = useNeedsScroll(rfScrollRef, rfEvents.length);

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

  useEffect(() => {
    const isMenuTab = currentTab === 'menu';
    const shouldLock = Boolean(sessionUser && profile && (isMenuTab || roleGateOpen));
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    if (shouldLock) {
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
    }
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
    };
  }, [sessionUser, profile, currentTab, roleGateOpen]);

  useEffect(() => {
    if (!roleGateOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setRoleGateOpen(false);
        setWorkerGateStep(false);
        setWorkerError('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [roleGateOpen]);

  const loadCloudState = useCallback(async (orgId: string) => {
    const [ordersRes, rfRes, alertsRes, profilesRes] = await Promise.all([
      supabase
        .from('orders')
        .select('id, code, stage, pallet_count, updated_at')
        .eq('org_id', orgId)
        .order('updated_at', { ascending: false })
        .limit(50),
      supabase
        .from('rf_events')
        .select('id, event_type, pallets, created_at, worker_code, worker_name')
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
      supabase
        .from('profiles')
        .select('id, full_name, role, org_id')
        .eq('org_id', orgId)
        .order('full_name', { ascending: true }),
    ]);

    if (!ordersRes.error) setOrders(ordersRes.data || []);
    if (!rfRes.error) setRfEvents(rfRes.data || []);
    if (!alertsRes.error) setAlerts(alertsRes.data || []);
    if (!profilesRes.error) setOperators(profilesRes.data || []);
  }, []);

  const bootSession = useCallback(
    async (user: User, pendingReg?: { companyName: string; fullName: string } | null) => {
      setSessionUser(user);
      setAuthError('');
      setAuthNotice('');

      let { data: prof, error } = await supabase
        .from('profiles')
        .select('id, org_id, full_name, role, organizations(name)')
        .eq('id', user.id)
        .single();

      const savedReg = pendingReg || loadPendingRegistration();
      if ((error || !prof) && savedReg) {
        const { error: rpcError } = await supabase.rpc('register_company_admin', {
          p_company_name: savedReg.companyName,
          p_full_name: savedReg.fullName || 'Administrador',
        });
        if (!rpcError) {
          clearPendingRegistration();
          const retry = await supabase
            .from('profiles')
            .select('id, org_id, full_name, role, organizations(name)')
            .eq('id', user.id)
            .single();
          prof = retry.data;
          error = retry.error;
        }
      }

      if (error || !prof) {
        setProfile(null);
        setAuthError('Perfil no vinculado en Supabase. Si acabas de registrarte, registra tu empresa primero.');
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
      const initialRole: RoleKey =
        normalized.role === 'admin' || normalized.role === 'supervisor' || normalized.role === 'operator'
          ? normalized.role
          : 'operator';
      setPreviewRole(initialRole);
      setCurrentTab('menu');
      setWorkerGateStep(false);
      setRoleGateOpen(true);
      await loadCloudState(normalized.org_id);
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
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'profiles', filter: `org_id=eq.${profile.org_id}` },
        () => void loadCloudState(profile.org_id)
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [profile?.org_id, loadCloudState]);

  const effectiveRole: RoleKey =
    profile?.role === 'admin'
      ? previewRole
      : profile?.role === 'supervisor' || profile?.role === 'operator'
        ? profile.role
        : 'operator';

  const isPreviewMismatch = Boolean(profile && profile.role !== effectiveRole);

  const applySelectedRole = (selected: RoleKey) => {
    if (selected === 'operator') {
      setWorkerError('');
      setWorkerCodeInput(activeWorker?.worker_code || '');
      setWorkerGateStep(true);
      return;
    }
    setActiveWorker(null);
    saveActiveWorker(null);
    setWorkerGateStep(false);
    setPreviewRole(selected);
    setRoleGateOpen(false);
    const option = ROLE_OPTIONS.find((r) => r.key === selected);
    setCurrentTab(option ? option.entryTab : 'menu');
    showToast(`Interfaz aplicada: ${ROLE_LABELS[selected] || selected}`);
  };

  const handleValidateWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const code = workerCodeInput.trim().toUpperCase();
    if (!code) {
      setWorkerError('Ingresa tu ID de operario (ej: OP-01).');
      return;
    }

    setWorkerLoading(true);
    setWorkerError('');
    const { data, error } = await supabase
      .from('company_workers')
      .select('id, worker_code, full_name, role, active')
      .eq('org_id', profile.org_id)
      .eq('worker_code', code)
      .eq('active', true)
      .maybeSingle();
    setWorkerLoading(false);

    if (error) {
      setWorkerError(`Error al validar ID: ${error.message}`);
      return;
    }
    if (!data) {
      setWorkerError('ID no encontrado o inactivo en esta empresa.');
      return;
    }

    const worker: ActiveWorker = {
      id: data.id,
      worker_code: data.worker_code,
      full_name: data.full_name,
      role: data.role,
    };
    setActiveWorker(worker);
    saveActiveWorker(worker);
    setPreviewRole('operator');
    setWorkerGateStep(false);
    setRoleGateOpen(false);
    setCurrentTab('terminal');
    showToast(`Operario acreditado: ${worker.full_name} (${worker.worker_code})`);
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthNotice('');
    setAuthLoading(true);

    const email = authEmail.trim();
    const password = authPassword;

    if (authMode === 'login') {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      setAuthLoading(false);
      if (error || !data.session?.user) {
        setAuthError(error?.message || 'No se pudo iniciar sesión.');
        return;
      }
      await bootSession(data.session.user);
      return;
    }

    const companyName = companyNameInput.trim();
    const fullName = fullNameInput.trim() || 'Administrador';
    if (!companyName) {
      setAuthLoading(false);
      setAuthError('Escribe el nombre de la empresa.');
      return;
    }

    savePendingRegistration(companyName, fullName);

    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) {
      setAuthLoading(false);
      setAuthError(error.message || 'No se pudo crear la cuenta.');
      return;
    }

    if (!data.session || !data.user) {
      setAuthLoading(false);
      setAuthNotice(
        'Cuenta creada. Revisa tu correo para confirmar y luego inicia sesión para activar tu empresa.'
      );
      setAuthMode('login');
      return;
    }

    const { error: rpcError } = await supabase.rpc('register_company_admin', {
      p_company_name: companyName,
      p_full_name: fullName,
    });
    setAuthLoading(false);

    if (rpcError) {
      setAuthError(`Cuenta creada, pero falló el vínculo de empresa: ${rpcError.message}`);
      return;
    }

    clearPendingRegistration();
    await bootSession(data.user, { companyName, fullName });
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setSessionUser(null);
    setProfile(null);
    setActiveWorker(null);
    saveActiveWorker(null);
    setWorkerGateStep(false);
    setPreviewRole('admin');
    setRoleGateOpen(false);
    setOrders([]);
    setRfEvents([]);
    setAlerts([]);
    setOperators([]);
    setCurrentTab('menu');
  };

  const palletsDone = useMemo(
    () => rfEvents.reduce((acc, r) => acc + (Number(r.pallets) || 0), 0),
    [rfEvents]
  );
  const activeOps = useMemo(
    () => operators.filter((o) => o.role === 'operator').length,
    [operators]
  );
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
      roleFilter === 'Todos'
        ? operators
        : operators.filter((o) => o.role === roleFilter),
    [operators, roleFilter]
  );

  const toggleChecklist = (id: number) => {
    if (!profile || !canEditTab(effectiveRole, 'safety')) return;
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
    if (!profile || !canEditTab(effectiveRole, 'flow')) return;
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
    if (!profile || !canEditTab(effectiveRole, 'flow')) return;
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
    if (!profile || !canEditTab(effectiveRole, 'terminal')) return;
    if (effectiveRole === 'operator' && !activeWorker) {
      setWorkerError('Acredita tu ID de operario antes de registrar.');
      setWorkerGateStep(true);
      setRoleGateOpen(true);
      return;
    }

    const pallets = Math.max(1, Number(termPallets) || 1);
    const detail = termDetail.trim();
    const workerTag = activeWorker ? `${activeWorker.full_name} (${activeWorker.worker_code})` : null;

    if (termType === 'alerta') {
      const alertText = detail || 'Incidencia RF';
      const { error } = await supabase.from('alerts').insert({
        org_id: profile.org_id,
        message: workerTag ? `${alertText} · ${workerTag}` : alertText,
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
        worker_code: activeWorker?.worker_code || null,
        worker_name: activeWorker?.full_name || profile.full_name || null,
        event_type: termType,
        pallets,
      });
      if (error) {
        showToast(`Error RF: ${error.message}`);
        return;
      }
      showToast(
        activeWorker
          ? `Registrado por ${activeWorker.worker_code} (${pallets} pallet/s)`
          : `Registrado (${pallets} pallet/s)`
      );
    }
    setTermDetail('');
    await loadCloudState(profile.org_id);
  };

  const resolveAlert = async (id: string) => {
    if (!profile || !canEditTab(effectiveRole, 'dashboard') || resolvingAlertId) return;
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
        <form onSubmit={handleAuthSubmit} className="lc-card w-full max-w-md p-6 space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-slate-900 text-amber-400 flex items-center justify-center font-mono font-bold">
              LC
            </div>
            <div>
              <h1 className="font-display font-extrabold text-lg text-slate-900">LogiCore Control</h1>
              <p className="text-xs text-slate-500">Acceso corporativo en la nube (Supabase)</p>
            </div>
          </div>

          <div className="relative grid grid-cols-2 p-1 rounded-xl bg-slate-100 border border-slate-200 select-none">
            <span
              aria-hidden="true"
              className={`absolute top-1 bottom-1 left-1 w-[calc(50%-0.25rem)] rounded-lg bg-white shadow-sm border border-slate-200/70 transition-transform duration-200 ease-out ${
                authMode === 'register' ? 'translate-x-full' : 'translate-x-0'
              }`}
            />
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError('');
              }}
              className={`relative z-10 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-200 ${
                authMode === 'login' ? 'text-slate-900' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setAuthError('');
                setAuthNotice('');
              }}
              className={`relative z-10 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-200 ${
                authMode === 'register' ? 'text-slate-900' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              Registrar empresa
            </button>
          </div>

          <div className="space-y-3">
            <div
              className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                authMode === 'register'
                  ? 'grid-rows-[1fr] opacity-100'
                  : 'grid-rows-[0fr] opacity-0 pointer-events-none'
              }`}
            >
              <div className="overflow-hidden space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nombre de la empresa</label>
                  <input
                    type="text"
                    required={authMode === 'register'}
                    disabled={authMode !== 'register'}
                    tabIndex={authMode === 'register' ? 0 : -1}
                    value={companyNameInput}
                    onChange={(e) => setCompanyNameInput(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm transition-colors focus:bg-white focus:border-blue-500 focus:outline-none"
                    placeholder="Ej: Bodega Sur SpA"
                  />
                </div>
                <div className="pb-0.5">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Tu nombre completo</label>
                  <input
                    type="text"
                    required={authMode === 'register'}
                    disabled={authMode !== 'register'}
                    tabIndex={authMode === 'register' ? 0 : -1}
                    value={fullNameInput}
                    onChange={(e) => setFullNameInput(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm transition-colors focus:bg-white focus:border-blue-500 focus:outline-none"
                    placeholder="Ej: Camila Rojas"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Correo corporativo</label>
              <input
                type="email"
                required
                autoComplete={authMode === 'login' ? 'username' : 'email'}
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
                minLength={6}
                autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm"
                placeholder="Mínimo 6 caracteres"
              />
            </div>
            <button type="submit" disabled={authLoading} className="lc-btn-primary w-full text-sm font-semibold">
              {authLoading
                ? authMode === 'login'
                  ? 'Ingresando...'
                  : 'Registrando empresa...'
                : authMode === 'login'
                  ? 'Ingresar a la torre'
                  : 'Crear empresa y cuenta'}
            </button>
            {authNotice && <p className="text-xs font-semibold text-emerald-700">{authNotice}</p>}
            {authError && <p className="text-xs font-semibold text-rose-700">{authError}</p>}
          </div>
        </form>
      </section>
    );
  }

  const companyName = profile.organizations?.name || 'Empresa';
  const orgId = profile.org_id;
  const isMenu = currentTab === 'menu';
  const canEditDashboard = canEditTab(effectiveRole, 'dashboard');
  const canEditFlow = canEditTab(effectiveRole, 'flow');
  const canEditSafety = canEditTab(effectiveRole, 'safety');
  const canEditTerminal = canEditTab(effectiveRole, 'terminal');

  const menuItems: Array<{
    id: TabId;
    title: string;
    shortLabel: string;
    desc: string;
    icon: typeof LayoutGrid;
    iconClass: string;
    tone: string;
    roles: RoleKey[];
  }> = [
    { id: 'dashboard', title: 'Torre de Turno', shortLabel: 'Torre', desc: 'Pulso, KPIs y alertas', icon: Activity, iconClass: 'text-blue-400', tone: 'tone-blue', roles: ['admin', 'supervisor'] },
    { id: 'flow', title: 'Flujo Logístico', shortLabel: 'Flujo', desc: 'Órdenes en curso', icon: Workflow, iconClass: 'text-violet-400', tone: 'tone-purple', roles: ['admin', 'supervisor'] },
    { id: 'operators', title: 'Operarios', shortLabel: 'Operarios', desc: 'Dotación del turno', icon: Users, iconClass: 'text-emerald-400', tone: 'tone-green', roles: ['admin', 'supervisor'] },
    { id: 'safety', title: 'Seguridad', shortLabel: 'Seguridad', desc: 'Checklist y normas', icon: ShieldCheck, iconClass: 'text-amber-400', tone: 'tone-amber', roles: ['admin', 'operator'] },
    { id: 'terminal', title: 'Terminal', shortLabel: 'Terminal', desc: 'Registro rápido RF', icon: Smartphone, iconClass: 'text-sky-400', tone: 'tone-slate', roles: ['admin', 'operator'] },
    { id: 'reports', title: 'Reportes', shortLabel: 'Reportes', desc: 'Exportar turno', icon: FileSpreadsheet, iconClass: 'text-teal-400', tone: 'tone-teal', roles: ['admin', 'supervisor'] },
  ];

  const visibleMenuItems = menuItems.filter((m) => m.roles.includes(effectiveRole));

  const titles: Record<TabId, string> = {
    menu: 'Menú',
    dashboard: 'Torre de Turno',
    flow: 'Flujo Logístico',
    operators: 'Operarios',
    safety: 'Seguridad y Normas',
    terminal: 'Terminal Operario',
    reports: 'Reportes',
  };

  return (
    <div
      className={
        isMenu
          ? 'fixed inset-0 overflow-hidden flex flex-col bg-gradient-to-b from-[#cfe3f8] via-[#dcebfb] to-[#e9f2fb]'
          : 'min-h-screen flex flex-col'
      }
    >
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200/90 shrink-0">
        <div className="max-w-7xl mx-auto px-3 lg:px-6 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <button onClick={() => setCurrentTab('menu')} className="flex items-center gap-2 text-left min-w-0">
              <div className="w-8 h-8 rounded-lg bg-slate-900 text-amber-400 flex items-center justify-center font-mono font-bold text-xs shrink-0">
                LC
              </div>
              <span className="font-display font-bold text-slate-900 text-sm truncate max-w-[140px] sm:max-w-none">
                {titles[currentTab]}
              </span>
            </button>
            {isMenu && (
              <button
                type="button"
                onClick={() => {
                  setWorkerGateStep(false);
                  setRoleGateOpen(true);
                }}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                  isPreviewMismatch
                    ? 'bg-amber-100 text-amber-950 border-amber-400'
                    : 'bg-amber-50 text-amber-900 border-amber-300'
                }`}
              >
                <span className="sm:hidden">{ROLE_SHORT[effectiveRole] || effectiveRole}</span>
                <span className="hidden sm:inline">Rol: {ROLE_LABELS[effectiveRole] || effectiveRole}</span>
                {activeWorker && effectiveRole === 'operator' && (
                  <span className="font-mono opacity-80">· {activeWorker.worker_code}</span>
                )}
                {isPreviewMismatch && <span className="opacity-75">· Vista</span>}
              </button>
            )}
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs shrink-0">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 font-semibold border border-blue-100">
              OTIF <strong className="font-mono">96.4%</strong>
            </span>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-rose-50 text-rose-700 font-semibold border border-rose-100">
              <strong className="font-mono">{alerts.length}</strong> alertas
            </span>
            <span className="font-mono text-[11px] text-slate-500 px-1">{clockFull}</span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {!isMenu && (
              <button
                onClick={() => setCurrentTab('menu')}
                aria-label="Ir al menú"
                className="px-2 sm:px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1"
              >
                <LayoutGrid className="w-3.5 h-3.5 text-blue-600" />
                <span className="hidden sm:inline">Menú</span>
              </button>
            )}
            <button
              onClick={() => void handleLogout()}
              className="px-2 sm:px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main
        className={
          isMenu
            ? 'flex-1 min-h-0 overflow-hidden w-full px-3.5 py-2.5 flex flex-col'
            : 'flex-1 max-w-7xl w-full mx-auto px-3 sm:px-6 pt-3 pb-24'
        }
      >
        {toastMsg && (
          <div className="fixed bottom-16 right-4 z-50 flex items-center gap-2 bg-slate-900/95 text-white border border-amber-400/60 px-3.5 py-2 rounded-full text-xs font-medium shadow-lg">
            <CheckCircle2 className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>{toastMsg}</span>
          </div>
        )}

        {currentTab === 'menu' && (
          <section className="fade-in h-full min-h-0 flex flex-col justify-between max-w-md w-full mx-auto lg:max-w-7xl gap-2.5">
            <div className="hidden lg:grid lg:grid-cols-[300px_1fr] gap-5 flex-1 min-h-0">
              <aside className="pc-brand-pane p-8 rounded-3xl flex flex-col justify-between">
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
                    <p className="text-sm text-slate-300 mt-2 font-medium">{companyName}</p>
                  </div>
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex items-center gap-2 font-semibold text-white">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                    <span>
                      {ROLE_LABELS[effectiveRole] || effectiveRole}
                      {activeWorker && effectiveRole === 'operator' ? ` · ${activeWorker.worker_code}` : ''}
                    </span>
                  </div>
                  <p className="font-mono text-xs text-slate-400">v2.0-cloud · {clockShort}</p>
                  <button
                    onClick={() => {
                      setWorkerGateStep(false);
                      setRoleGateOpen(true);
                    }}
                    className="text-xs text-amber-300 hover:underline block"
                  >
                    Cambiar rol de interfaz
                  </button>
                  <button onClick={() => void handleLogout()} className="text-xs text-rose-300 hover:underline">
                    Cerrar sesión
                  </button>
                </div>
              </aside>

              <div className="rounded-3xl bg-white border border-slate-200/90 shadow-sm overflow-hidden self-center w-full">
                {visibleMenuItems.map((item) => {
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

            <div className="flex lg:hidden flex-col gap-2.5 flex-1 min-h-0 justify-between">
              <div className="flex-1 min-h-0 flex items-center">
                <div className="w-full grid grid-cols-2 auto-rows-[minmax(112px,148px)] gap-2.5">
                  {visibleMenuItems.map((item) => {
                    const Icon = item.icon;
                    const metric =
                      item.id === 'dashboard'
                        ? `${alerts.length} alertas`
                        : item.id === 'flow'
                          ? `${orders.length} órdenes`
                          : item.id === 'operators'
                            ? `${activeOps}/${operators.length}`
                            : item.id === 'safety'
                              ? `${hsePct}%`
                              : item.id === 'terminal'
                                ? `${palletsDone}/${palletsMeta}`
                                : 'CSV';
                    return (
                      <button
                        key={item.id}
                        onClick={() => setCurrentTab(item.id)}
                        className="futuristic-tile p-3 h-full text-left flex flex-col justify-between"
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <span className={`lc-icon-box ${item.tone} !w-9 !h-9`}>
                            <Icon className="w-4 h-4" />
                          </span>
                          <span className="lc-metric-pill !text-[10px]">{metric}</span>
                        </div>
                        <div className="flex items-end justify-between gap-1">
                          <div className="min-w-0">
                            <h4 className="font-display font-bold text-slate-900 text-xs leading-snug">{item.title}</h4>
                            <p className="text-[11px] text-slate-500">{item.desc}</p>
                          </div>
                          <span className="futuristic-arrow !w-6 !h-6 shrink-0">
                            <ArrowRight className="w-3 h-3" />
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="max-w-[290px] w-full mx-auto px-4 py-2 rounded-2xl bg-gradient-to-r from-slate-200/80 via-slate-300/75 to-slate-200/80 backdrop-blur-md border border-white/60 shadow-[0_8px_24px_rgba(15,23,42,0.12)] flex items-center justify-between gap-3 text-xs text-slate-700 shrink-0">
                <span className="font-semibold truncate">{companyName}</span>
                <span className="font-mono text-[11px] text-slate-600 shrink-0">{clockShort}</span>
              </div>
            </div>
          </section>
        )}

        {roleGateOpen && (
          <div
            onClick={() => {
              setRoleGateOpen(false);
              setWorkerGateStep(false);
              setWorkerError('');
            }}
            onTouchMove={(e) => e.preventDefault()}
            className="fixed inset-0 z-40 overflow-hidden backdrop-blur-md bg-slate-900/40 flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="lc-card w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-hidden p-5 space-y-3 shadow-2xl border border-white/80 bg-white/95"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <p className="text-[11px] font-mono uppercase text-slate-500">{companyName}</p>
                  <h3 className="font-display font-bold text-base text-slate-900">
                    {workerGateStep ? 'Ingresa tu ID de operario' : 'Selecciona el rol para esta interfaz'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRoleGateOpen(false);
                    setWorkerGateStep(false);
                    setWorkerError('');
                  }}
                  aria-label="Cerrar selector de rol"
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {!workerGateStep ? (
                <>
                  <p className="text-xs text-slate-500">
                    Cambia la vista de módulos al entrar. Si eliges Operario, se te pedirá tu ID enrolado por la empresa.
                  </p>
                  <div className="space-y-2">
                    {ROLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => applySelectedRole(opt.key)}
                        className={`w-full text-left p-3 rounded-xl border transition flex items-center justify-between gap-3 ${
                          effectiveRole === opt.key
                            ? 'border-blue-500 bg-blue-50/70'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900">{opt.title}</p>
                          <p className="text-xs text-slate-500">{opt.subtitle}</p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            {opt.modulesCount}
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-600" />
                        </div>
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <form onSubmit={(e) => void handleValidateWorker(e)} className="space-y-3">
                  <p className="text-xs text-slate-500">
                    Escribe el código asignado por tu empresa para acreditar quién registra los movimientos en Terminal RF.
                  </p>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">ID / Código de operario</label>
                    <input
                      type="text"
                      autoFocus
                      value={workerCodeInput}
                      onChange={(e) => setWorkerCodeInput(e.target.value)}
                      placeholder="Ej: OP-01"
                      className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-sm font-mono uppercase focus:bg-white focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  {workerError && <p className="text-xs font-semibold text-rose-700">{workerError}</p>}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setWorkerGateStep(false);
                        setWorkerError('');
                      }}
                      className="lc-btn-secondary px-3 py-2 text-xs font-semibold"
                    >
                      Volver
                    </button>
                    <button
                      type="submit"
                      disabled={workerLoading}
                      className="lc-btn-primary px-4 py-2 text-xs font-semibold"
                    >
                      {workerLoading ? 'Validando...' : 'Entrar a Terminal RF'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

        {currentTab === 'dashboard' && (
          <section className="fade-in space-y-3 sm:space-y-4">
            <div className="lc-card p-3.5 sm:p-4 flex flex-col">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <div>
                  <h3 className="font-display font-bold text-slate-900 text-sm sm:text-base">Bloqueos y alertas del turno</h3>
                  <p className="text-[11px] text-slate-500">Sincronizado en tiempo real · {orders.length} órdenes activas</p>
                </div>
                <span className="text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200 px-2 py-0.5 rounded-full shrink-0">
                  {alerts.length}
                </span>
              </div>
              <div
                ref={alertsScrollRef}
                className={`space-y-2 max-h-56 ${
                  alertsNeedScroll ? 'overflow-y-auto pr-1' : 'overflow-visible'
                }`}
              >
                {alerts.length ? (
                  alerts.map((a) => (
                    <div
                      key={a.id}
                      className="p-2.5 rounded-xl border border-slate-200 border-l-4 border-l-rose-500 bg-rose-50/40 flex items-center justify-between gap-2"
                    >
                      <p className="text-xs font-semibold text-slate-900 min-w-0 break-words">{a.message}</p>
                      {canEditDashboard &&
                        (confirmingAlertId === a.id ? (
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
                        ))}
                    </div>
                  ))
                ) : (
                  <p className="text-xs text-slate-500 py-2 text-center">Sin alertas abiertas en el turno.</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 sm:gap-3">
              <button
                type="button"
                onClick={() => setCurrentTab('terminal')}
                className="lc-card p-3 border-t-4 border-t-blue-600 text-left hover:border-blue-300 transition"
              >
                <span className="text-[11px] font-semibold text-slate-500 uppercase">Pallets RF hoy</span>
                <div className="flex items-baseline gap-1 mt-1">
                  <span className="font-mono text-2xl font-bold text-slate-900">{palletsDone}</span>
                  <span className="font-mono text-xs text-slate-500">/ {palletsMeta}</span>
                </div>
                <div className="mt-2 w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                  <div className="bg-blue-600 h-full rounded-full" style={{ width: `${palletsPct}%` }} />
                </div>
              </button>

              <button
                type="button"
                onClick={() => setCurrentTab('flow')}
                className="lc-card p-3 border-t-4 border-t-emerald-500 text-left hover:border-emerald-300 transition"
              >
                <span className="text-[11px] font-semibold text-slate-500 uppercase">OTIF</span>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="font-mono text-2xl font-bold text-slate-900">96.4%</span>
                  <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-full">
                    Meta 95%
                  </span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setCurrentTab('operators')}
                className="lc-card p-3 border-t-4 border-t-indigo-500 text-left hover:border-indigo-300 transition"
              >
                <span className="text-[11px] font-semibold text-slate-500 uppercase">Operarios</span>
                <div className="flex items-baseline gap-1 mt-1">
                  <span className="font-mono text-2xl font-bold text-slate-900">{activeOps}</span>
                  <span className="font-mono text-xs text-slate-500">/ {operators.length}</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setCurrentTab('safety')}
                className="lc-card p-3 border-t-4 border-t-amber-500 text-left hover:border-amber-300 transition"
              >
                <span className="text-[11px] font-semibold text-slate-500 uppercase">Seguridad</span>
                <div className="flex items-center gap-1.5 mt-1">
                  <span className="font-mono text-2xl font-bold text-slate-900">{hsePct}%</span>
                  <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded-full">
                    {hsePct === 100 ? 'Listo' : 'Pendiente'}
                  </span>
                </div>
              </button>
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
                    <th className="py-2.5 px-4 font-semibold">Organización</th>
                    <th className="py-2.5 px-4 font-semibold">Pallets</th>
                    <th className="py-2.5 px-4 font-semibold">Etapa</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredOrders.map((o) => (
                    <tr key={o.id}>
                      <td className="py-2.5 px-4 font-mono text-xs font-bold text-blue-700">{o.code}</td>
                      <td className="py-2.5 px-4 text-slate-700">{companyName}</td>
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
              <span className="text-xs font-medium text-slate-500 mr-1 shrink-0">Rol:</span>
              {[
                { key: 'Todos', label: 'Todos' },
                { key: 'operator', label: 'Operarios' },
                { key: 'supervisor', label: 'Supervisores' },
                { key: 'admin', label: 'Admins' },
              ].map((item) => (
                <button
                  key={item.key}
                  onClick={() => setRoleFilter(item.key)}
                  className={`op-filter-btn px-2.5 py-1 rounded-lg text-xs font-semibold shrink-0 ${
                    roleFilter === item.key ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {filteredOperators.length ? (
                filteredOperators.map((op) => (
                  <div key={op.id} className="lc-card p-3 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <strong className="text-sm block truncate">
                        {op.full_name || 'Usuario sin nombre'}
                      </strong>
                      <p className="text-xs text-slate-500 font-mono truncate">{op.id}</p>
                    </div>
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 shrink-0">
                      {ROLE_LABELS[op.role] || op.role}
                    </span>
                  </div>
                ))
              ) : (
                <div className="lc-card p-4 text-xs text-slate-500 col-span-full text-center">
                  No hay perfiles registrados en esta organización.
                </div>
              )}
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
              <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-display font-bold text-sm">Terminal Operario RF</h3>
                  <p className="text-[11px] text-slate-300">
                    {activeWorker
                      ? `${activeWorker.full_name} (${activeWorker.worker_code})`
                      : 'Escribe directo en Supabase'}
                  </p>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-[11px] font-mono font-semibold text-emerald-400 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full">
                    {palletsDone} / {palletsMeta}
                  </span>
                  <div className="w-20 bg-slate-800 h-1.5 rounded-full overflow-hidden mt-1.5">
                    <div className="bg-emerald-400 h-full rounded-full" style={{ width: `${palletsPct}%` }} />
                  </div>
                </div>
              </div>
              <div className="p-4 space-y-3">
                {effectiveRole === 'operator' && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 text-xs">
                    <span className="text-blue-900 font-semibold truncate">
                      {activeWorker
                        ? `Operando como: ${activeWorker.worker_code}`
                        : 'Sin ID acreditado'}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setWorkerCodeInput(activeWorker?.worker_code || '');
                        setWorkerError('');
                        setWorkerGateStep(true);
                        setRoleGateOpen(true);
                      }}
                      className="text-blue-700 font-bold hover:underline shrink-0"
                    >
                      Cambiar ID
                    </button>
                  </div>
                )}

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
                  <div
                    ref={rfScrollRef}
                    className={`space-y-1 text-xs max-h-48 ${
                      rfNeedScroll ? 'overflow-y-auto pr-1' : 'overflow-visible'
                    }`}
                  >
                    {rfEvents.slice(0, 8).map((r) => (
                      <div key={r.id} className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 flex justify-between gap-2">
                        <span className="truncate">
                          {r.event_type} ({r.pallets} pallets)
                          {r.worker_code ? ` · ${r.worker_code}` : ''}
                        </span>
                        <span className="text-slate-400 shrink-0">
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
        <nav className="fixed bottom-0 inset-x-0 z-30 bg-slate-950/95 backdrop-blur-md border-t border-slate-800 px-2 py-1">
          <div
            className="relative max-w-5xl mx-auto grid gap-1 text-[10px] sm:text-[11px] font-semibold"
            style={{ gridTemplateColumns: `repeat(${visibleMenuItems.length}, minmax(0, 1fr))` }}
          >
            {visibleMenuItems.map((item) => {
              const Icon = item.icon;
              const active = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setCurrentTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex flex-col items-center justify-center py-1 rounded-xl min-h-[44px] transition-colors duration-200 ${
                    active ? 'bg-slate-800/90 text-white' : 'text-slate-300 hover:bg-slate-900/80'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`absolute top-0 left-1/2 -translate-x-1/2 h-0.5 rounded-full bg-amber-400 transition-all duration-200 ease-out ${
                      active ? 'w-7 opacity-100' : 'w-0 opacity-0'
                    }`}
                  />
                  <Icon
                    className={`w-4 h-4 mb-0.5 transition-transform duration-200 ease-out ${item.iconClass} ${
                      active ? '-translate-y-0.5 scale-105' : ''
                    }`}
                  />
                  <span className="truncate max-w-full px-0.5">{item.shortLabel}</span>
                </button>
              );
            })}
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