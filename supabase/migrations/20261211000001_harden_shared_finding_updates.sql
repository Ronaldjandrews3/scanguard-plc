-- ScanGuard PLC Audit Studio — narrow client-portal write access
-- Migration: 20261211000001_harden_shared_finding_updates.sql
--
-- The earlier public.update_shared_audit_by_token(text, jsonb, int, text, jsonb)
-- let anyone holding an interactive share token overwrite an audit's whole
-- findings array and its score, grade and category scores. It is replaced by
-- public.update_shared_finding_by_token, which can change only the status and
-- auditor notes of one existing finding and recomputes the scores in SQL.

-- 1. Remove the old wide-open RPC.
revoke all on function public.update_shared_audit_by_token(text, jsonb, int, text, jsonb)
  from public, anon, authenticated;
drop function if exists public.update_shared_audit_by_token(text, jsonb, int, text, jsonb);

-- 2. New share links are read-only unless the owner turns updates on.
alter table public.client_share_links
  alter column allow_status_updates set default false;

-- 3. Score helper. Mirrors computeAuditScores in src/lib/plc/analyzer.ts:
--    severity weights critical 16, high 9, medium 4, low 1.5, info 0;
--    dismissed and fixed findings do not count.
create or replace function private.compute_audit_scores(p_findings jsonb)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_categories text[] := array[
    'logic-safety', 'scan-runtime', 'maintainability',
    'standards', 'commissioning', 'ot-security'
  ];
  v_category text;
  v_cat_penalty numeric;
  v_total_penalty numeric := 0;
  v_category_scores jsonb := '{}'::jsonb;
  v_health int;
  v_grade text;
begin
  for v_category in select pg_catalog.unnest(v_categories) loop
    select coalesce(pg_catalog.sum(
      case f->>'severity'
        when 'critical' then 16
        when 'high' then 9
        when 'medium' then 4
        when 'low' then 1.5
        else 0
      end * 1.4), 0)
    into v_cat_penalty
    from pg_catalog.jsonb_array_elements(p_findings) as f
    where coalesce(f->>'status', 'open') not in ('dismissed', 'fixed')
      and f->>'category' = v_category;

    v_category_scores := v_category_scores || pg_catalog.jsonb_build_object(
      v_category,
      greatest(12, pg_catalog.round(100 - least(88, v_cat_penalty)))::int
    );
  end loop;

  select coalesce(pg_catalog.sum(
    case f->>'severity'
      when 'critical' then 16
      when 'high' then 9
      when 'medium' then 4
      when 'low' then 1.5
      else 0
    end), 0)
  into v_total_penalty
  from pg_catalog.jsonb_array_elements(p_findings) as f
  where coalesce(f->>'status', 'open') not in ('dismissed', 'fixed');

  v_health := greatest(8, pg_catalog.round(100 - least(92, v_total_penalty)))::int;
  v_grade := case
    when v_health >= 90 then 'A'
    when v_health >= 80 then 'B'
    when v_health >= 65 then 'C'
    when v_health >= 50 then 'D'
    else 'F'
  end;

  return pg_catalog.jsonb_build_object(
    'health_score', v_health,
    'grade', v_grade,
    'category_scores', v_category_scores
  );
end;
$$;

revoke all on function private.compute_audit_scores(jsonb) from public, anon, authenticated;

-- 4. Narrow RPC: one finding, status and notes only.
create or replace function public.update_shared_finding_by_token(
  p_token text,
  p_finding_id text,
  p_status text,
  p_notes text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_link public.client_share_links%rowtype;
  v_audit public.audits%rowtype;
  v_findings jsonb;
  v_scores jsonb;
begin
  if p_token is null or pg_catalog.length(p_token) < 32 or pg_catalog.length(p_token) > 128 then
    return null;
  end if;

  if p_finding_id is null or pg_catalog.length(p_finding_id) = 0 or pg_catalog.length(p_finding_id) > 200 then
    return null;
  end if;

  if p_status is null and p_notes is null then
    return null;
  end if;

  if p_status is not null and p_status not in ('open', 'confirmed', 'fixed', 'dismissed') then
    return null;
  end if;

  if p_notes is not null and pg_catalog.length(p_notes) > 4000 then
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

  select *
  into v_audit
  from public.audits
  where id = v_link.audit_id
  for update;

  if not found or pg_catalog.jsonb_typeof(v_audit.findings) <> 'array' then
    return null;
  end if;

  if not exists (
    select 1
    from pg_catalog.jsonb_array_elements(v_audit.findings) as f
    where f->>'id' = p_finding_id
  ) then
    return null;
  end if;

  select pg_catalog.jsonb_agg(
    case
      when e.value->>'id' = p_finding_id then
        e.value
        || case when p_status is not null
             then pg_catalog.jsonb_build_object('status', p_status)
             else '{}'::jsonb end
        || case when p_notes is not null
             then pg_catalog.jsonb_build_object('auditorNotes', p_notes)
             else '{}'::jsonb end
      else e.value
    end
    order by e.ordinality
  )
  into v_findings
  from pg_catalog.jsonb_array_elements(v_audit.findings) with ordinality as e(value, ordinality);

  v_scores := private.compute_audit_scores(v_findings);

  update public.audits
  set
    findings = v_findings,
    health_score = (v_scores->>'health_score')::int,
    grade = v_scores->>'grade',
    category_scores = v_scores->'category_scores',
    updated_at = pg_catalog.now()
  where id = v_audit.id
  returning * into v_audit;

  return pg_catalog.to_jsonb(v_audit) - 'owner_id';
end;
$$;

revoke all on function public.update_shared_finding_by_token(text, text, text, text) from public;
grant execute on function public.update_shared_finding_by_token(text, text, text, text) to anon, authenticated;
