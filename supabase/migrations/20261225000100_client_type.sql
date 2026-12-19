-- What kind of client this is: it only changes words on the screens ("school" and "learner" instead of "club" and
-- "player"), never what anyone may do. Word list: lib/wording.ts.
alter table public.club_settings
  add column client_type text not null default 'club' check (client_type in ('club', 'school'));
comment on column public.club_settings.client_type is 'club or school: the words the site uses. Set from the manifest (clientType) or by an admin in Settings.';
grant select (client_type) on public.club_settings to anon;
grant select (client_type), update (client_type) on public.club_settings to authenticated;

-- bootstrap_apply carries the new setting (otherwise unchanged from 20261223000100).
CREATE OR REPLACE FUNCTION private.bootstrap_apply(settings jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  patch jsonb := coalesce(settings, '{}'::jsonb);
  ent jsonb;
  merged public.club_settings;
  merged_ent public.club_entitlements;
begin
  if jsonb_typeof(patch) <> 'object' then
    perform private.raise_error('INVALID_INPUT', 'settings must be a JSON object.');
  end if;
  -- Optional "entitlements": {plan, features, billing_status, trial_ends_at, grace_ends_at} for the operator row.
  ent := patch -> 'entitlements';
  patch := patch - 'entitlements';
  perform private.bootstrap_validate('public.club_settings'::regclass, patch, 'settings');
  if ent is not null then
    perform private.bootstrap_validate('public.club_entitlements'::regclass, ent, 'entitlements');
    if ent ? 'features' and exists (select 1 from jsonb_each(ent -> 'features') f where jsonb_typeof(f.value) <> 'boolean') then
      perform private.raise_error('INVALID_INPUT', 'entitlements.features values must be JSON booleans.');
    end if;
  end if;
  begin
    merged := jsonb_populate_record(null::public.club_settings,
      (select to_jsonb(s) from public.club_settings s) || patch);
    update public.club_settings set
      name = merged.name, short_name = merged.short_name,
      primary_colour = merged.primary_colour, secondary_colour = merged.secondary_colour,
      logo_url = merged.logo_url, favicon_url = merged.favicon_url,
      contact_email = merged.contact_email, timezone = merged.timezone, currency = merged.currency,
      bank_name = merged.bank_name, bank_account_name = merged.bank_account_name,
      bank_account_number = merged.bank_account_number, bank_branch_code = merged.bank_branch_code,
      order_ref_prefix = merged.order_ref_prefix, default_scoring_mode = merged.default_scoring_mode,
      junior_display = merged.junior_display, default_xi_size = merged.default_xi_size,
      require_admin_mfa = merged.require_admin_mfa,
      require_membership_for_selection = merged.require_membership_for_selection,
      audit_retention_years = merged.audit_retention_years,
      address = merged.address, social_links = merged.social_links,
      age_bands = merged.age_bands, age_cutoff_month = merged.age_cutoff_month, age_cutoff_day = merged.age_cutoff_day,
      require_safeguarding_for_junior_coaching = merged.require_safeguarding_for_junior_coaching,
      safeguarding_required_types = merged.safeguarding_required_types,
      limit_coaches_to_teams = merged.limit_coaches_to_teams,
      client_type = merged.client_type;
    if ent is not null then
      merged_ent := jsonb_populate_record(null::public.club_entitlements,
        (select to_jsonb(e) from public.club_entitlements e) || ent);
      update public.club_entitlements set
        plan = merged_ent.plan, features = merged_ent.features, billing_status = merged_ent.billing_status,
        trial_ends_at = merged_ent.trial_ends_at, grace_ends_at = merged_ent.grace_ends_at;
    end if;
  exception when data_exception or integrity_constraint_violation then
    perform private.raise_error('INVALID_INPUT', 'Invalid bootstrap settings: ' || sqlerrm);
  end;
end;
$function$;

-- The reminder email says "an admin" for every kind of client (otherwise unchanged from 20261216000100).
create or replace function private.send_safeguarding_reminders()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  a record;
  n int := 0;
  today date := (now() at time zone (select s.timezone from public.club_settings s limit 1))::date;
  days int;
  who text;
  what text;
  body text;
begin
  if not private.feature_enabled('juniors') then
    return 0;
  end if;
  for r in
    with latest as (
      select distinct on (c.skey, c.check_type) c.*
        from (select x.*, coalesce(x.subject_user_id::text, 'v:' || lower(x.volunteer_name)) as skey
                from public.safeguarding_checks x) c
       order by c.skey, c.check_type, c.issued_on desc, c.created_at desc)
    select l.id, l.subject_user_id, l.volunteer_name, l.check_type, l.expires_on,
           case when l.expires_on < today then '0' when l.expires_on <= today + 7 then '7' else '30' end as stage
      from latest l
     where l.expires_on is not null and l.expires_on <= today + 30 and l.expires_on >= today - 14
  loop
    days := r.expires_on - today;
    who := coalesce(case when r.subject_user_id is not null then private.safeguarding_person_name(r.subject_user_id) end,
                    r.volunteer_name);
    what := private.safeguarding_type_label(r.check_type);
    body := case when days < 0 then 'expired on ' else 'expires on ' end
            || to_char(r.expires_on, 'FMDD Mon YYYY')
            || case when days >= 0 then ' (in ' || days || case when days = 1 then ' day)' else ' days)' end else '' end;
    if r.subject_user_id is not null then
      perform private.notify(r.subject_user_id, 'safeguarding_expiring',
        case when days < 0 then 'A safeguarding check has expired' else 'A safeguarding check is due for renewal' end,
        'Your ' || what || ' ' || body || '. Renew it and give the new certificate to an admin so it can be recorded.',
        jsonb_build_object('check_id', r.id, 'check_type', r.check_type, 'expires_on', r.expires_on, 'stage', r.stage),
        'safeguarding_expiring:' || r.id || ':' || r.stage || ':' || r.subject_user_id);
    end if;
    for a in select distinct ur.user_id from public.user_roles ur where ur.role = 'admin' loop
      continue when a.user_id is not distinct from r.subject_user_id;
      perform private.notify(a.user_id, 'safeguarding_admin',
        case when days < 0 then 'A safeguarding check has expired' else 'A safeguarding check is due for renewal' end,
        who || '''s ' || what || ' ' || body || '.',
        jsonb_build_object('check_id', r.id, 'check_type', r.check_type, 'expires_on', r.expires_on, 'stage', r.stage),
        'safeguarding_admin:' || r.id || ':' || r.stage || ':' || a.user_id);
    end loop;
    n := n + 1;
  end loop;
  return n;
end;
$$;
