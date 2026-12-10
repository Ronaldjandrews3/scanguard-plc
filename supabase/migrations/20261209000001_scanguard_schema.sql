-- ScanGuard PLC Audit Studio — Supabase Schema & Security Hardening
-- Migration: 20261209000001_scanguard_schema.sql

-- 1. Dedicated private schema for privileged trigger helpers (never exposed via PostgREST)
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- 2. Tables in public schema
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  role text not null default 'auditor' check (role in ('auditor', 'integrator')),
  company_name text,
  tagline text,
  auditor_credentials text,
  contact_email text,
  website text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.audits (
  id text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  client_name text not null,
  integrator_name text not null,
  project_code text not null,
  machine_type text not null,
  audit_stage text not null,
  platform text not null,
  project_name text not null,
  health_score int not null check (health_score >= 0 and health_score <= 100),
  grade text not null check (grade in ('A', 'B', 'C', 'D', 'F')),
  category_scores jsonb not null,
  project_data jsonb not null,
  findings jsonb not null,
  ai_review jsonb,
  branding jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.client_share_links (
  id uuid primary key default gen_random_uuid(),
  audit_id text not null references public.audits(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  share_token text not null unique,
  integrator_email text,
  allow_status_updates boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.integrator_api_keys (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  key_prefix text not null,
  key_hash text not null unique,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

-- 3. Indexes for foreign keys, RLS filters, and hot lookups
-- Note: share_token and key_hash already have unique B-tree indexes from their UNIQUE constraints.
create index if not exists audits_owner_id_created_at_idx
  on public.audits (owner_id, created_at desc);

create index if not exists client_share_links_audit_id_idx
  on public.client_share_links (audit_id);

create index if not exists client_share_links_owner_id_created_at_idx
  on public.client_share_links (owner_id, created_at desc);

create index if not exists integrator_api_keys_owner_id_created_at_idx
  on public.integrator_api_keys (owner_id, created_at desc);

create index if not exists integrator_api_keys_active_key_hash_idx
  on public.integrator_api_keys (key_hash)
  where revoked_at is null;

-- 4. Updated-at timestamp maintenance trigger (SECURITY INVOKER)
create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function public.set_updated_at() from public, anon;
grant execute on function public.set_updated_at() to authenticated, service_role;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

drop trigger if exists audits_set_updated_at on public.audits;
create trigger audits_set_updated_at
  before update on public.audits
  for each row
  execute function public.set_updated_at();

-- 5. Auth signup trigger in non-exposed private schema
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    nullif(pg_catalog.btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function private.handle_new_user();

-- 6. Enable Row Level Security on ALL public tables
alter table public.profiles enable row level security;
alter table public.audits enable row level security;
alter table public.client_share_links enable row level security;
alter table public.integrator_api_keys enable row level security;

-- 7. Explicit least-privilege table grants (zero direct table access for anon)
revoke all on table
  public.profiles,
  public.audits,
  public.client_share_links,
  public.integrator_api_keys
from public, anon;

grant select, insert, update, delete on table
  public.profiles,
  public.audits,
  public.client_share_links,
  public.integrator_api_keys
to authenticated;

grant select, insert, update, delete on table
  public.profiles,
  public.audits,
  public.client_share_links,
  public.integrator_api_keys
to service_role;

-- 8. Row Level Security policies (strictly TO authenticated + (select auth.uid()))

-- public.profiles
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

drop policy if exists "profiles_delete_own" on public.profiles;
create policy "profiles_delete_own"
  on public.profiles
  for delete
  to authenticated
  using ((select auth.uid()) = id);

-- public.audits
drop policy if exists "audits_select_own" on public.audits;
create policy "audits_select_own"
  on public.audits
  for select
  to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "audits_insert_own" on public.audits;
create policy "audits_insert_own"
  on public.audits
  for insert
  to authenticated
  with check ((select auth.uid()) = owner_id);

drop policy if exists "audits_update_own" on public.audits;
create policy "audits_update_own"
  on public.audits
  for update
  to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "audits_delete_own" on public.audits;
create policy "audits_delete_own"
  on public.audits
  for delete
  to authenticated
  using ((select auth.uid()) = owner_id);

-- public.client_share_links
drop policy if exists "client_share_links_select_own" on public.client_share_links;
create policy "client_share_links_select_own"
  on public.client_share_links
  for select
  to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "client_share_links_insert_own" on public.client_share_links;
create policy "client_share_links_insert_own"
  on public.client_share_links
  for insert
  to authenticated
  with check (
    (select auth.uid()) = owner_id
    and exists (
      select 1
      from public.audits a
      where a.id = audit_id
        and a.owner_id = (select auth.uid())
    )
  );

drop policy if exists "client_share_links_update_own" on public.client_share_links;
create policy "client_share_links_update_own"
  on public.client_share_links
  for update
  to authenticated
  using ((select auth.uid()) = owner_id)
  with check (
    (select auth.uid()) = owner_id
    and exists (
      select 1
      from public.audits a
      where a.id = audit_id
        and a.owner_id = (select auth.uid())
    )
  );

drop policy if exists "client_share_links_delete_own" on public.client_share_links;
create policy "client_share_links_delete_own"
  on public.client_share_links
  for delete
  to authenticated
  using ((select auth.uid()) = owner_id);

-- public.integrator_api_keys
drop policy if exists "integrator_api_keys_select_own" on public.integrator_api_keys;
create policy "integrator_api_keys_select_own"
  on public.integrator_api_keys
  for select
  to authenticated
  using ((select auth.uid()) = owner_id);

drop policy if exists "integrator_api_keys_insert_own" on public.integrator_api_keys;
create policy "integrator_api_keys_insert_own"
  on public.integrator_api_keys
  for insert
  to authenticated
  with check ((select auth.uid()) = owner_id);

drop policy if exists "integrator_api_keys_update_own" on public.integrator_api_keys;
create policy "integrator_api_keys_update_own"
  on public.integrator_api_keys
  for update
  to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

drop policy if exists "integrator_api_keys_delete_own" on public.integrator_api_keys;
create policy "integrator_api_keys_delete_own"
  on public.integrator_api_keys
  for delete
  to authenticated
  using ((select auth.uid()) = owner_id);

-- 9. Tightly-scoped RPCs for tokenized portal access and API key verification
--    Allows public /portal/[token] and x-api-key validation using only the publishable key
--    while keeping direct anon table access completely disabled.

create or replace function public.get_shared_audit_by_token(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.client_share_links%rowtype;
  v_audit public.audits%rowtype;
begin
  if p_token is null or pg_catalog.length(p_token) < 16 then
    return null;
  end if;

  select *
  into v_link
  from public.client_share_links
  where share_token = p_token
  limit 1;

  if not found then
    return null;
  end if;

  if v_link.expires_at is not null and v_link.expires_at <= pg_catalog.now() then
    return pg_catalog.jsonb_build_object(
      'expired', true,
      'expires_at', v_link.expires_at
    );
  end if;

  select *
  into v_audit
  from public.audits
  where id = v_link.audit_id
  limit 1;

  if not found then
    return null;
  end if;

  return pg_catalog.jsonb_build_object(
    'expired', false,
    'allow_status_updates', v_link.allow_status_updates,
    'expires_at', v_link.expires_at,
    'integrator_email', v_link.integrator_email,
    'audit', pg_catalog.to_jsonb(v_audit) - 'owner_id'
  );
end;
$$;

revoke all on function public.get_shared_audit_by_token(text) from public;
grant execute on function public.get_shared_audit_by_token(text) to anon, authenticated;

create or replace function public.update_shared_audit_by_token(
  p_token text,
  p_findings jsonb,
  p_health_score int,
  p_grade text,
  p_category_scores jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.client_share_links%rowtype;
  v_audit public.audits%rowtype;
begin
  if p_token is null or pg_catalog.length(p_token) < 16 then
    return null;
  end if;

  if p_findings is null or pg_catalog.jsonb_typeof(p_findings) <> 'array' then
    return null;
  end if;

  if p_category_scores is null or pg_catalog.jsonb_typeof(p_category_scores) <> 'object' then
    return null;
  end if;

  if p_health_score is null or p_health_score < 0 or p_health_score > 100 then
    return null;
  end if;

  if p_grade is null or p_grade not in ('A', 'B', 'C', 'D', 'F') then
    return null;
  end if;

  select *
  into v_link
  from public.client_share_links
  where share_token = p_token
  limit 1;

  if not found then
    return null;
  end if;

  if v_link.expires_at is not null and v_link.expires_at <= pg_catalog.now() then
    return null;
  end if;

  if not v_link.allow_status_updates then
    return null;
  end if;

  update public.audits
  set
    findings = p_findings,
    health_score = p_health_score,
    grade = p_grade,
    category_scores = p_category_scores,
    updated_at = pg_catalog.now()
  where id = v_link.audit_id
  returning * into v_audit;

  if not found then
    return null;
  end if;

  return pg_catalog.to_jsonb(v_audit) - 'owner_id';
end;
$$;

revoke all on function public.update_shared_audit_by_token(text, jsonb, int, text, jsonb) from public;
grant execute on function public.update_shared_audit_by_token(text, jsonb, int, text, jsonb) to anon, authenticated;

create or replace function public.verify_integrator_api_key(p_key_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid;
begin
  if p_key_hash is null or pg_catalog.length(p_key_hash) <> 64 then
    return null;
  end if;

  update public.integrator_api_keys
  set last_used_at = pg_catalog.now()
  where key_hash = p_key_hash
    and revoked_at is null
  returning owner_id into v_owner_id;

  return v_owner_id;
end;
$$;

revoke all on function public.verify_integrator_api_key(text) from public;
grant execute on function public.verify_integrator_api_key(text) to anon, authenticated;
