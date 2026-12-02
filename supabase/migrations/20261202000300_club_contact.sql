-- Club contact details shown on the public contact page (editable in the admin settings form).
alter table public.club_settings
  add column address text check (address is null or length(address) <= 300),
  add column social_links jsonb not null default '{}'
    check (
      jsonb_typeof(social_links) = 'object'
      and (social_links - array['facebook', 'instagram', 'x', 'youtube', 'website']) = '{}'::jsonb
      and not jsonb_path_exists(social_links, '$.* ? (@.type() != "string" || !(@ like_regex "^https://"))')
    );

grant select (address, social_links) on public.club_settings to anon;

-- bootstrap_club accepts the new columns (unknown keys are still rejected by bootstrap_validate).
create or replace function private.bootstrap_apply(settings jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
      address = merged.address, social_links = merged.social_links;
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
$$;
