import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LogOut, RefreshCw } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type {
  AlertItem,
  Order,
  Profile,
  RfEvent,
  SafetyCheck,
} from '../types/database';
import { LoginPage } from '../features/auth/LoginPage';
import { DashboardPage } from '../features/dashboard/DashboardPage';
import { TerminalRfPage } from '../features/terminal-rf/TerminalRfPage';
import { FlowPage } from '../features/flow/FlowPage';
import { SafetyPage } from '../features/safety/SafetyPage';
import { ReportsPage } from '../features/reports/ReportsPage';
import { BottomMenuSheet, type ModuleKey } from '../components/BottomMenuSheet';

interface ToastState {
  message: string;
  isError: boolean;
}

export function App() {
  const [authReady, setAuthReady] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [activeModule, setActiveModule] = useState<ModuleKey>('dashboard');
  const [orders, setOrders] = useState<Order[]>([]);
  const [rfEvents, setRfEvents] = useState<RfEvent[]>([]);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [safetyChecks, setSafetyChecks] = useState<SafetyCheck[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = useCallback((message: string, isError = false) => {
    setToast({ message, isError });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setUserId(data.session?.user?.id ?? null);
      setAuthReady(true);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user?.id ?? null);
      if (!session?.user?.id) {
        setProfile(null);
        setOrders([]);
        setRfEvents([]);
        setAlerts([]);
        setSafetyChecks([]);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const loadProfile = useCallback(async (uid: string) => {
    setProfileError(null);
    const { data, error } = await supabase
      .from('profiles')
      .select('*, organizations(name)')
      .eq('id', uid)
      .single();

    if (error || !data) {
      setProfile(null);
      setProfileError(
        error?.message || 'No se encontró un perfil asignado a tu cuenta.'
      );
      return null;
    }

    const loaded = data as Profile;
    setProfile(loaded);
    return loaded;
  }, []);

  const loadOrgData = useCallback(async (orgId: string) => {
    setLoadingData(true);
    try {
      const [ordersRes, rfRes, alertsRes, safetyRes] = await Promise.all([
        supabase
          .from('orders')
          .select('*')
          .eq('org_id', orgId)
          .order('updated_at', { ascending: false })
          .limit(100),
        supabase
          .from('rf_events')
          .select('*')
          .eq('org_id', orgId)
          .order('created_at', { ascending: false })
          .limit(200),
        supabase
          .from('alerts')
          .select('*')
          .eq('org_id', orgId)
          .order('created_at', { ascending: false })
          .limit(100),
        supabase
          .from('safety_checks')
          .select('*')
          .eq('org_id', orgId)
          .order('created_at', { ascending: false })
          .limit(50),
      ]);

      if (!ordersRes.error && ordersRes.data) {
        setOrders(ordersRes.data as Order[]);
      }
      if (!rfRes.error && rfRes.data) {
        setRfEvents(rfRes.data as RfEvent[]);
      }
      if (!alertsRes.error && alertsRes.data) {
        setAlerts(alertsRes.data as AlertItem[]);
      }
      if (!safetyRes.error && safetyRes.data) {
        setSafetyChecks(safetyRes.data as SafetyCheck[]);
      }
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (!userId) return;
    let active = true;

    loadProfile(userId).then((loadedProfile) => {
      if (!active || !loadedProfile) return;
      loadOrgData(loadedProfile.org_id);
    });

    return () => {
      active = false;
    };
  }, [userId, loadProfile, loadOrgData]);

  useEffect(() => {
    if (!profile?.org_id) return;
    const orgId = profile.org_id;

    const channel = supabase
      .channel(`logicore-${orgId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `org_id=eq.${orgId}` },
        () => loadOrgData(orgId)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rf_events', filter: `org_id=eq.${orgId}` },
        () => loadOrgData(orgId)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'alerts', filter: `org_id=eq.${orgId}` },
        () => loadOrgData(orgId)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'safety_checks', filter: `org_id=eq.${orgId}` },
        () => loadOrgData(orgId)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [profile?.org_id, loadOrgData]);

  const handleResolveAlert = async (alertId: string) => {
    if (!profile) return;
    const { error } = await supabase
      .from('alerts')
      .update({
        resolved: true,
        resolved_by: profile.id,
        resolved_at: new Date().toISOString(),
      })
      .eq('id', alertId)
      .eq('org_id', profile.org_id);

    if (error) {
      notify(`No se pudo resolver la alerta: ${error.message}`, true);
      return;
    }
    notify('Alerta resuelta.');
    await loadOrgData(profile.org_id);
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
  };

  const safetyPercent = useMemo(() => {
    if (safetyChecks.length === 0) return 0;
    const passedCount = safetyChecks.filter((c) => c.passed).length;
    return Math.round((passedCount / safetyChecks.length) * 100);
  }, [safetyChecks]);

  const canResolveAlerts =
    profile?.role === 'supervisor' || profile?.role === 'admin';

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center text-sm text-slate-600">
        Cargando sesión...
      </div>
    );
  }

  if (!userId) {
    return <LoginPage />;
  }

  if (profileError || !profile) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="max-w-sm w-full bg-white border border-slate-200 rounded-2xl p-5 space-y-3 text-center">
          <p className="text-sm font-bold text-slate-900">Perfil no disponible</p>
          <p className="text-xs text-slate-600">
            {profileError || 'Verificando tu organización en Supabase...'}
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center justify-center gap-1.5 bg-slate-900 text-white text-xs font-semibold px-4 py-2 rounded-xl"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Cerrar sesión</span>
          </button>
        </div>
      </div>
    );
  }

  const orgName = profile.organizations?.name || 'Empresa activa';
  const refreshAll = () => loadOrgData(profile.org_id);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 pb-20 lg:pb-8">
      <header className="sticky top-0 z-20 bg-slate-950 text-white border-b border-slate-800 px-4 py-2.5">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-sm font-bold leading-tight truncate">
              LogiCore Control
            </h1>
            <p className="text-[11px] text-slate-400 truncate">
              {orgName} · {profile.full_name} ({profile.role})
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={refreshAll}
              disabled={loadingData}
              className="inline-flex items-center gap-1 text-xs bg-white/10 hover:bg-white/15 px-2.5 py-1.5 rounded-lg"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`}
              />
              <span className="hidden sm:inline">Sincronizar</span>
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1 text-xs bg-rose-600/90 hover:bg-rose-600 px-2.5 py-1.5 rounded-lg font-semibold"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-3.5 sm:p-5">
        {toast && (
          <div
            className={`mb-3 px-3.5 py-2 rounded-xl border text-xs font-semibold ${
              toast.isError
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : 'bg-emerald-50 text-emerald-700 border-emerald-200'
            }`}
          >
            {toast.message}
          </div>
        )}

        {activeModule === 'dashboard' && (
          <DashboardPage
            alerts={alerts}
            rfEvents={rfEvents}
            safetyPercent={safetyPercent}
            canResolveAlerts={canResolveAlerts}
            onResolveAlert={handleResolveAlert}
          />
        )}

        {activeModule === 'terminal' && (
          <TerminalRfPage
            profile={profile}
            events={rfEvents}
            onRefresh={refreshAll}
            onNotify={notify}
          />
        )}

        {activeModule === 'flow' && (
          <FlowPage
            profile={profile}
            orders={orders}
            onRefresh={refreshAll}
            onNotify={notify}
          />
        )}

        {activeModule === 'safety' && (
          <SafetyPage
            profile={profile}
            checks={safetyChecks}
            onRefresh={refreshAll}
            onNotify={notify}
          />
        )}

        {activeModule === 'reports' && (
          <ReportsPage
            orders={orders}
            rfEvents={rfEvents}
            orgName={orgName}
          />
        )}

        {(activeModule === 'operators' ||
          activeModule === 'inventory' ||
          activeModule === 'docks') && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 text-center space-y-1">
            <p className="text-sm font-bold text-slate-900">
              Módulo en preparación
            </p>
            <p className="text-xs text-slate-500">
              Cuando quieras, te entrego este archivo completo para conectarlo a
              Supabase.
            </p>
          </div>
        )}
      </main>

      <BottomMenuSheet
        activeModule={activeModule}
        onSelectModule={setActiveModule}
        showEnterpriseModules={profile.role === 'admin'}
      />
    </div>
  );
}