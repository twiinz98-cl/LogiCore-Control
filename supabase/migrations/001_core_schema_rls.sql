-- 001_core_schema_rls.sql
-- Tablas base, aislamiento por org_id, RLS y permisos por rol para LogiCore Control

create extension if not exists "pgcrypto";

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  plan text not null default 'pilot',
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  full_name text not null,
  role text not null default 'operator' check (role in ('operator', 'supervisor', 'admin')),
  area text not null default 'general',
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  code text not null,
  stage text not null default 'reception' check (stage in ('reception', 'picking', 'armado', 'dispatch')),
  pallet_count integer not null default 0 check (pallet_count >= 0),
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

create table if not exists public.rf_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  operator_id uuid references public.profiles(id) on delete set null,
  pallets integer not null default 1 check (pallets >= 0),
  event_type text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.safety_checks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  operator_id uuid references public.profiles(id) on delete set null,
  passed boolean not null default true,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.alerts (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  severity text not null default 'medium' check (severity in ('low', 'medium', 'high', 'critical')),
  title text not null,
  message text,
  resolved boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  resolved_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create index if not exists idx_profiles_org_id on public.profiles(org_id);
create index if not exists idx_orders_org_updated on public.orders(org_id, updated_at desc);
create index if not exists idx_rf_events_org_created on public.rf_events(org_id, created_at desc);
create index if not exists idx_safety_checks_org_created on public.safety_checks(org_id, created_at desc);
create index if not exists idx_alerts_org_resolved on public.alerts(org_id, resolved, created_at desc);

alter table public.organizations enable row level security;
alter table public.profiles enable row level security;
alter table public.orders enable row level security;
alter table public.rf_events enable row level security;
alter table public.safety_checks enable row level security;
alter table public.alerts enable row level security;

create or replace function public.current_org_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select org_id from public.profiles where id = auth.uid();
$$;

create or replace function public.current_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

-- Organizations: solo lectura de la propia empresa
drop policy if exists "org_select_own" on public.organizations;
create policy "org_select_own" on public.organizations
for select using (id = public.current_org_id());

-- Profiles: lectura dentro de la misma empresa; solo admin edita perfiles
drop policy if exists "profiles_select_same_org" on public.profiles;
create policy "profiles_select_same_org" on public.profiles
for select using (org_id = public.current_org_id());

drop policy if exists "profiles_admin_update" on public.profiles;
create policy "profiles_admin_update" on public.profiles
for update using (org_id = public.current_org_id() and public.current_role() = 'admin')
with check (org_id = public.current_org_id() and public.current_role() = 'admin');

-- Orders: lectura para toda la empresa; crear/actualizar para supervisor y admin
drop policy if exists "orders_select_same_org" on public.orders;
create policy "orders_select_same_org" on public.orders
for select using (org_id = public.current_org_id());

drop policy if exists "orders_insert_staff" on public.orders;
create policy "orders_insert_staff" on public.orders
for insert with check (
  org_id = public.current_org_id()
  and public.current_role() in ('supervisor', 'admin')
);

drop policy if exists "orders_update_staff" on public.orders;
create policy "orders_update_staff" on public.orders
for update using (
  org_id = public.current_org_id()
  and public.current_role() in ('supervisor', 'admin')
)
with check (
  org_id = public.current_org_id()
  and public.current_role() in ('supervisor', 'admin')
);

drop policy if exists "orders_delete_admin" on public.orders;
create policy "orders_delete_admin" on public.orders
for delete using (
  org_id = public.current_org_id()
  and public.current_role() = 'admin'
);

-- RF Events: lectura para la empresa; insertar para operator, supervisor y admin
drop policy if exists "rf_events_select_same_org" on public.rf_events;
create policy "rf_events_select_same_org" on public.rf_events
for select using (org_id = public.current_org_id());

drop policy if exists "rf_events_insert_team" on public.rf_events;
create policy "rf_events_insert_team" on public.rf_events
for insert with check (
  org_id = public.current_org_id()
  and public.current_role() in ('operator', 'supervisor', 'admin')
);

-- Safety Checks: lectura para la empresa; insertar para todo el equipo; actualizar supervisor/admin
drop policy if exists "safety_select_same_org" on public.safety_checks;
create policy "safety_select_same_org" on public.safety_checks
for select using (org_id = public.current_org_id());

drop policy if exists "safety_insert_team" on public.safety_checks;
create policy "safety_insert_team" on public.safety_checks
for insert with check (
  org_id = public.current_org_id()
  and public.current_role() in ('operator', 'supervisor', 'admin')
);

-- Alerts: lectura e inserción para todo el equipo; resolver solo supervisor/admin
drop policy if exists "alerts_select_same_org" on public.alerts;
create policy "alerts_select_same_org" on public.alerts
for select using (org_id = public.current_org_id());

drop policy if exists "alerts_insert_team" on public.alerts;
create policy "alerts_insert_team" on public.alerts
for insert with check (
  org_id = public.current_org_id()
  and public.current_role() in ('operator', 'supervisor', 'admin')
);

drop policy if exists "alerts_update_staff" on public.alerts;
create policy "alerts_update_staff" on public.alerts
for update using (
  org_id = public.current_org_id()
  and public.current_role() in ('supervisor', 'admin')
)
with check (
  org_id = public.current_org_id()
  and public.current_role() in ('supervisor', 'admin')
);

grant usage on schema public to authenticated;
grant select on public.organizations, public.profiles to authenticated;
grant update on public.profiles to authenticated;
grant select, insert, update, delete on public.orders to authenticated;
grant select, insert on public.rf_events, public.safety_checks to authenticated;
grant select, insert, update on public.alerts to authenticated;