create table public.cricket_bbl_matches (
  match_id text primary key check (match_id ~ '^CA:[0-9]+$'),
  tab_event_id text unique,
  season text not null,
  match_number integer not null check (match_number > 0),
  home_team text not null,
  away_team text not null check (away_team <> home_team),
  venue text not null,
  fixture_date date not null,
  starts_at timestamptz not null,
  schedule_conflict boolean not null default false,
  result_id text unique,
  result_revision integer check (result_revision > 0),
  result_kind text not null default 'pending' check (result_kind in ('pending', 'team_win', 'tie', 'no_result', 'unresolved')),
  result_method text,
  winner text check (winner in (home_team, away_team)),
  result_seen_at timestamptz,
  unique (season, match_number),
  check ((result_kind = 'team_win') = (winner is not null)),
  check ((result_kind = 'pending' and result_id is null and result_revision is null and result_seen_at is null)
    or (result_kind <> 'pending' and result_id is not null and result_revision is not null and result_seen_at is not null))
);

create table public.cricket_bbl_tab_snapshots (
  id bigint generated always as identity primary key,
  match_id text not null references public.cricket_bbl_matches(match_id),
  tab_market_id text not null,
  home_entrant_id text not null,
  away_entrant_id text not null check (away_entrant_id <> home_entrant_id),
  home_price numeric not null check (home_price > 1 and home_price < 'Infinity'::numeric),
  away_price numeric not null check (away_price > 1 and away_price < 'Infinity'::numeric),
  captured_at timestamptz not null,
  forecast_at timestamptz,
  unique (match_id, captured_at),
  check (forecast_at is null or (forecast_at >= captured_at and home_price <> away_price))
);

create unique index cricket_bbl_one_forecast on public.cricket_bbl_tab_snapshots(match_id) where forecast_at is not null;
create index cricket_bbl_starts_at on public.cricket_bbl_matches(starts_at, match_id);
alter table public.cricket_bbl_matches enable row level security;
alter table public.cricket_bbl_tab_snapshots enable row level security;
revoke all on public.cricket_bbl_matches, public.cricket_bbl_tab_snapshots from anon, authenticated, service_role;

-- Serialize writes per match and preserve the first verified fixture identity.
create function public.register_cricket_bbl_fixture(p_fixture jsonb) returns public.cricket_bbl_matches
language plpgsql set search_path = '' as $$
declare
  fixture public.cricket_bbl_matches%rowtype;
begin
  insert into public.cricket_bbl_matches (
    match_id, tab_event_id, season, match_number, home_team, away_team, venue, fixture_date, starts_at
  ) values (
    p_fixture->>'matchId', p_fixture->>'tabEventId', p_fixture->>'season', (p_fixture->>'matchNumber')::integer,
    p_fixture->>'homeTeam', p_fixture->>'awayTeam', p_fixture->>'venue', (p_fixture->>'fixtureDate')::date,
    (p_fixture->>'startsAt')::timestamptz
  ) on conflict (match_id) do nothing;

  select * into strict fixture from public.cricket_bbl_matches where match_id = p_fixture->>'matchId' for update;
  if (fixture.season, fixture.match_number, fixture.home_team, fixture.away_team)
    is distinct from (p_fixture->>'season', (p_fixture->>'matchNumber')::integer, p_fixture->>'homeTeam', p_fixture->>'awayTeam')
    or (fixture.tab_event_id is not null and p_fixture->>'tabEventId' is not null and fixture.tab_event_id <> p_fixture->>'tabEventId') then
    raise exception 'Cricket fixture identity is inconsistent';
  end if;

  if (fixture.starts_at, fixture.fixture_date, fixture.venue) is distinct from
    ((p_fixture->>'startsAt')::timestamptz, (p_fixture->>'fixtureDate')::date, p_fixture->>'venue') then
    update public.cricket_bbl_matches set schedule_conflict = true
      where match_id = fixture.match_id returning * into fixture;
  elsif fixture.tab_event_id is null and p_fixture->>'tabEventId' is not null then
    update public.cricket_bbl_matches set tab_event_id = p_fixture->>'tabEventId'
      where match_id = fixture.match_id returning * into fixture;
  end if;
  return fixture;
end;
$$;

-- Store each pre-match price capture and atomically freeze the first eligible prediction.
create function public.capture_cricket_bbl(p_fixture jsonb, p_market jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  fixture public.cricket_bbl_matches := public.register_cricket_bbl_fixture(p_fixture);
  captured timestamptz := (p_market->>'capturedAt')::timestamptz;
  home numeric := (p_market->>'homePrice')::numeric;
  away numeric := (p_market->>'awayPrice')::numeric;
  checked_at timestamptz := clock_timestamp();
  saved public.cricket_bbl_tab_snapshots%rowtype;
begin
  if fixture.schedule_conflict then return jsonb_build_object('status', 'schedule_conflict'); end if;
  if fixture.tab_event_id is null or fixture.tab_event_id is distinct from p_market->>'tabEventId' then
    raise exception 'TAB NZ event identity does not match the fixture';
  end if;
  select * into saved from public.cricket_bbl_tab_snapshots where match_id = fixture.match_id and captured_at = captured;
  if found then
    if (saved.tab_market_id, saved.home_entrant_id, saved.away_entrant_id, saved.home_price, saved.away_price)
      is distinct from (p_market->>'marketId', p_market->>'homeEntrantId', p_market->>'awayEntrantId', home, away) then
      raise exception 'Conflicting cricket prices at the same capture time';
    end if;
    return jsonb_build_object('status', 'already_captured', 'forecast', saved.forecast_at is not null);
  end if;
  if fixture.result_kind <> 'pending' or fixture.starts_at <= checked_at
    or captured is null or captured > checked_at or captured < checked_at - interval '1 hour' then
    raise exception 'Cricket capture requires a fresh pre-match price';
  end if;

  insert into public.cricket_bbl_tab_snapshots (
    match_id, tab_market_id, home_entrant_id, away_entrant_id, home_price, away_price, captured_at, forecast_at
  ) values (
    fixture.match_id, p_market->>'marketId', p_market->>'homeEntrantId', p_market->>'awayEntrantId', home, away, captured,
    case when home <> away and fixture.starts_at <= checked_at + interval '24 hours'
      and not exists (select 1 from public.cricket_bbl_tab_snapshots where match_id = fixture.match_id and forecast_at is not null)
    then checked_at end
  ) returning * into saved;
  return jsonb_build_object('status', 'captured', 'forecast', saved.forecast_at is not null);
end;
$$;

-- Reconcile official result revisions without altering the saved price or probability.
create function public.settle_cricket_bbl(p_fixture jsonb, p_result jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  fixture public.cricket_bbl_matches := public.register_cricket_bbl_fixture(p_fixture);
  revision integer := (p_result->>'revision')::integer;
  kind text := p_result->>'kind';
begin
  if fixture.schedule_conflict then return jsonb_build_object('status', 'schedule_conflict'); end if;
  if fixture.starts_at >= clock_timestamp() or kind is null or kind = 'pending' or revision is null then
    raise exception 'Cricket settlement requires a completed match and a source result revision';
  end if;
  if fixture.result_id is not null and fixture.result_id is distinct from p_result->>'id' then
    raise exception 'Cricket result identity is inconsistent';
  end if;
  if revision < fixture.result_revision then return jsonb_build_object('status', 'older_revision'); end if;
  if revision = fixture.result_revision then
    if (fixture.result_kind, fixture.result_method, fixture.winner)
      is distinct from (kind, p_result->>'method', p_result->>'winner') then
      raise exception 'Conflicting cricket results for the same revision';
    end if;
    return jsonb_build_object('status', 'already_settled');
  end if;

  update public.cricket_bbl_matches set result_id = p_result->>'id', result_revision = revision, result_kind = kind,
    result_method = p_result->>'method', winner = p_result->>'winner', result_seen_at = clock_timestamp()
    where match_id = fixture.match_id;
  return jsonb_build_object('status', 'result_recorded', 'outcome', kind);
end;
$$;

-- Return full-scope metrics and one bounded page from the same database snapshot.
create function public.get_cricket_bbl_pilot(
  p_view text, p_page integer default 0, p_from date default null, p_to date default null
) returns jsonb language sql stable security definer set search_path = '' as $$
with fixtures as (
  select m.match_id, m.home_team, m.away_team, m.starts_at, m.venue, m.result_kind, m.result_method, m.winner, m.schedule_conflict,
    s.captured_at, s.forecast_at,
    case when s.home_price < s.away_price then m.home_team when s.away_price < s.home_price then m.away_team end as favourite,
    least(s.home_price, s.away_price) as favourite_price,
    greatest(s.home_price, s.away_price) / (s.home_price + s.away_price) as probability,
    exists (select 1 from public.cricket_bbl_tab_snapshots prices where prices.match_id = m.match_id) as priced
  from public.cricket_bbl_matches m
  left join public.cricket_bbl_tab_snapshots s on m.match_id = s.match_id and s.forecast_at is not null
  where (p_from is null or m.starts_at >= (p_from::timestamp at time zone 'Pacific/Auckland'))
    and (p_to is null or m.starts_at < ((p_to + 1)::timestamp at time zone 'Pacific/Auckland'))
), rows as (
  select *, case when forecast_at is not null and result_kind = 'team_win' and not schedule_conflict
    and (result_method is null or result_method in ('D/L', 'DLS', 'Super Over'))
    then winner = favourite end as won
  from fixtures
  where p_view = 'insights'
     or (p_view = 'history' and forecast_at is not null)
     or (p_view = 'predictions' and forecast_at is not null and result_kind = 'pending' and not schedule_conflict and starts_at > statement_timestamp())
), stats as (
  select count(*) as total, count(*) filter (where priced) as priced,
    count(*) filter (where forecast_at is not null) as forecasts,
    count(*) filter (where result_kind = 'team_win' and not schedule_conflict) as team_wins,
    count(*) filter (where result_kind = 'tie' and not schedule_conflict) as ties,
    count(*) filter (where result_kind = 'no_result' and not schedule_conflict) as no_results,
    count(*) filter (where result_kind = 'pending' and not schedule_conflict) as pending,
    count(*) filter (where result_kind = 'unresolved' or schedule_conflict) as unresolved,
    count(won) as scored, count(*) filter (where won) as favourite_wins,
    sum(case when won then favourite_price when won is false then 0 end) as units_returned,
    avg(power(probability - won::int, 2)) as brier,
    avg(case when won then -ln(probability) when won is false then -ln(1 - probability) end) as log_loss
  from rows
), price_buckets as (
  select floor(favourite_price * 2) / 2 as price_from, count(*) as sample, count(*) filter (where won) as wins
  from rows where won is not null and p_view = 'insights'
  group by 1
), page as (
  select * from rows
  order by case when p_view = 'predictions' then starts_at end asc, starts_at desc, match_id
  limit 20 offset (greatest(coalesce(p_page, 0), 0)::bigint * 20)
)
select jsonb_build_object(
  'summary', (select to_jsonb(stats) from stats),
  'dates', coalesce((select jsonb_agg(match_date order by match_date) from (
    select distinct (matches.starts_at at time zone 'Pacific/Auckland')::date as match_date
    from public.cricket_bbl_matches matches
    join public.cricket_bbl_tab_snapshots snapshots on matches.match_id = snapshots.match_id
    where p_view = 'history' and snapshots.forecast_at is not null
  ) history_dates), '[]'::jsonb),
  'buckets', coalesce((select jsonb_agg(to_jsonb(price_buckets) order by price_from) from price_buckets), '[]'::jsonb),
  'entries', coalesce((select jsonb_agg(to_jsonb(page) order by
    case when p_view = 'predictions' then starts_at end asc, starts_at desc, match_id) from page), '[]'::jsonb)
);
$$;

revoke all on function public.register_cricket_bbl_fixture(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.capture_cricket_bbl(jsonb,jsonb), public.settle_cricket_bbl(jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.capture_cricket_bbl(jsonb,jsonb), public.settle_cricket_bbl(jsonb,jsonb) to service_role;
revoke all on function public.get_cricket_bbl_pilot(text,integer,date,date) from public;
grant execute on function public.get_cricket_bbl_pilot(text,integer,date,date) to anon, authenticated, service_role;
