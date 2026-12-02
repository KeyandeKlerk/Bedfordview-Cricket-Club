-- Stats extras (20261202000200): over scoring, bowler wicket breakdown, over consistency, fielding match impact.
begin;
select plan(8);

create temp table t (k text primary key, v uuid);
grant select on t to anon, authenticated;
insert into t values ('m', tests.seed_match());

-- The scorer UI records actual batting positions; the seed leaves them null, so set them from the batting order.
update public.match_players set actual_batting_position = batting_order where match_id = (select v from t where k = 'm');

select tests.authenticate_as_anon();

select is(
  (select array_agg(c.relname::text order by c.relname) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'v'
      and c.relname in ('over_scoring_stats', 'bowler_wicket_breakdown', 'bowler_over_consistency', 'fielding_match_impact')
      and has_table_privilege('anon', c.oid, 'select')
      and c.reloptions @> array['security_invoker=true']),
  array['bowler_over_consistency', 'bowler_wicket_breakdown', 'fielding_match_impact', 'over_scoring_stats'],
  'extras_views_security_invoker_anon_readable');

-- Our batting innings (home, innings 1): 16 runs off bat/extras (the 5 penalty runs are a non-delivery), 2 team wickets.
select is(
  (select row(sum(total_runs), sum(wickets), max(innings_count))::text from public.over_scoring_stats),
  row(16, 2, 1)::text, 'over_scoring_counts_our_batting_only');

-- Both of our bowler's wickets (innings 2): caught, over 0, batters dismissed at the top of the order.
select is(
  (select array_agg(row(over_number, dismissal_type, batting_tier, wickets)::text) from public.bowler_wicket_breakdown),
  array['(0,caught,top,2)'], 'bowler_wicket_breakdown_values');

-- Two home bowlers bowled one over each: runs 1 (a wide) and 0.
select is(
  (select array_agg(row(overs, runs_total, runs_sq_total)::text order by runs_total) from public.bowler_over_consistency),
  array['(1,0,0)', '(1,1,1)'], 'bowler_over_consistency_values');

select is(
  (select row(count(*), sum(matches_with_dismissal))::text from public.fielding_match_impact),
  row(2, 2)::text, 'fielding_match_impact_values');

select tests.clear_authentication();
update public.club_entitlements set features = features || '{"analytics": false}';
select tests.authenticate_as_anon();
select is(
  (select row((select count(*) from public.over_scoring_stats), (select count(*) from public.bowler_wicket_breakdown),
              (select count(*) from public.bowler_over_consistency))::text),
  row(0, 0, 0)::text, 'extras_analytics_empty_when_feature_off');
select is((select count(*) > 0 from public.fielding_match_impact), true, 'fielding_impact_not_analytics_gated');

-- Junior display rule flows through public_player_names.
select tests.clear_authentication();
update public.club_entitlements set features = features || '{"analytics": true}';
update public.players set is_junior = true where id = tests.squad_player((select v from t where k = 'm'), 11);
update public.club_settings set junior_display = 'hidden';
select tests.authenticate_as_anon();
select is(
  (select count(*) from public.bowler_over_consistency where player_name is null), 0::bigint,
  'hidden_junior_not_in_named_rows');

select * from finish();
rollback;
