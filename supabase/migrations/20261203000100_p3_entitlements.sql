-- P3-4: entitlement feature names are allowlisted. A typo (e.g. "analytcs") used to be stored silently and the
-- feature stayed off. Keep private.known_features() in step with lib/features.ts FEATURES.

create function private.known_features()
returns text[]
language sql
immutable
set search_path = ''
as $$ select array['professional_scoring', 'analytics', 'shop', 'juniors'] $$;
comment on function private.known_features() is
  'Plan feature names accepted in club_entitlements.features (mirrors lib/features.ts FEATURES).';

-- Raises INVALID_INPUT (not a bare check violation) so bootstrap_club and operator SQL get a readable error.
-- SECURITY DEFINER: the writer is service_role, which has no EXECUTE on private helpers.
create function private.check_entitlement_features()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  unknown text;
begin
  if jsonb_typeof(new.features) <> 'object' then
    perform private.raise_error('INVALID_INPUT', 'entitlements.features must be a JSON object.');
  end if;
  select string_agg(k, ', ' order by k) into unknown
    from jsonb_object_keys(new.features) k
   where k <> all (private.known_features());
  if unknown is not null then
    perform private.raise_error('INVALID_INPUT', 'Unknown entitlement feature(s): ' || unknown
      || '. Known: ' || array_to_string(private.known_features(), ', ') || '.');
  end if;
  return new;
end;
$$;

create trigger club_entitlements_known_features
  before insert or update of features on public.club_entitlements
  for each row execute function private.check_entitlement_features();
