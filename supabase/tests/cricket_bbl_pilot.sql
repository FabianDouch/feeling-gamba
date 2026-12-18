begin;

-- Build source-shaped fixtures with a near-future first-ball time so the cutoff can be exercised.
create temporary table bbl_test_input as
select jsonb_build_object(
  'matchId', 'CA:990001', 'tabEventId', 'test-tab-bbl-event', 'season', '2099/00', 'matchNumber', 1,
  'homeTeam', 'Test Stars', 'awayTeam', 'Test Strikers', 'venue', 'Test venue',
  'fixtureDate', (clock_timestamp() at time zone 'Australia/Melbourne')::date,
  'startsAt', clock_timestamp() + interval '4 seconds'
) as fixture, jsonb_build_object(
  'tabEventId', 'test-tab-bbl-event', 'marketId', 'market', 'homeEntrantId', 'home', 'awayEntrantId', 'away',
  'homePrice', 1.93, 'awayPrice', 1.85, 'capturedAt', clock_timestamp()
) as market;

do $$
declare
  input record;
  captured jsonb;
begin
  select * into strict input from bbl_test_input;
  captured := public.capture_cricket_bbl(input.fixture, input.market);
  if captured is distinct from '{"status":"captured","forecast":true}'::jsonb then raise exception 'Forecast was not frozen'; end if;
  captured := public.capture_cricket_bbl(input.fixture, input.market);
  if captured is distinct from '{"status":"already_captured","forecast":true}'::jsonb then raise exception 'Retry changed forecast'; end if;
  captured := public.capture_cricket_bbl(input.fixture, input.market || jsonb_build_object('capturedAt', clock_timestamp(), 'awayPrice', 1.70));
  if captured is distinct from '{"status":"captured","forecast":false}'::jsonb then raise exception 'New quote replaced forecast'; end if;
  if public.get_cricket_bbl_pilot('predictions') #>> '{entries,0,favourite_price}' is distinct from '1.85' then
    raise exception 'Upcoming read lost the initial price';
  end if;
  if public.get_cricket_bbl_pilot('insights') #>> '{summary,priced}' <> '1' then raise exception 'Coverage counted duplicate quotes'; end if;
  if public.get_cricket_bbl_pilot('history') #>> '{summary,scored}' <> '0' then raise exception 'Pending row was scored'; end if;
end;
$$;

select pg_sleep(greatest(0, extract(epoch from ((fixture->>'startsAt')::timestamptz - clock_timestamp())) + 0.1)::double precision)
from bbl_test_input;

do $$
declare
  input record;
  history jsonb;
  result jsonb := '{"id":"9901","revision":1,"kind":"team_win","winner":"Test Strikers"}'::jsonb;
begin
  select * into strict input from bbl_test_input;
  if public.get_cricket_bbl_pilot('predictions') #>> '{summary,total}' <> '0' then raise exception 'Forecast survived first ball'; end if;
  begin
    perform public.capture_cricket_bbl(input.fixture, input.market || jsonb_build_object('capturedAt', clock_timestamp()));
    raise exception 'Unexpected late capture';
  exception when raise_exception then
    if sqlerrm <> 'Cricket capture requires a fresh pre-match price' then raise; end if;
  end;
  perform public.settle_cricket_bbl(input.fixture, result);
  history := public.get_cricket_bbl_pilot('history');
  if history #>> '{summary,scored}' is distinct from '1' or history #>> '{summary,favourite_wins}' is distinct from '1'
    or history #>> '{summary,units_returned}' is distinct from '1.85' or history #>> '{entries,0,won}' is distinct from 'true'
    or jsonb_array_length(history->'dates') <> 1 then raise exception 'Winning forecast or NZ date missing'; end if;
  history := public.get_cricket_bbl_pilot('history', 1);
  if jsonb_array_length(history->'entries') <> 0 or history #>> '{summary,scored}' <> '1' then
    raise exception 'History total depends on pagination';
  end if;
  if public.get_cricket_bbl_pilot('history', 0, current_date - 20, current_date - 19) #>> '{summary,total}' <> '0' then
    raise exception 'Date bounds did not filter forecasts';
  end if;
  perform public.settle_cricket_bbl(input.fixture, '{"id":"9901","revision":2,"kind":"no_result"}');
  if public.settle_cricket_bbl(input.fixture, result) #>> '{status}' <> 'older_revision' then
    raise exception 'Old result revision replaced a correction';
  end if;
  history := public.get_cricket_bbl_pilot('history');
  if history #>> '{summary,scored}' <> '0' or history #>> '{summary,no_results}' <> '1' then
    raise exception 'No-result correction did not remove the prediction from scoring';
  end if;
  perform public.settle_cricket_bbl(input.fixture, result || '{"revision":3,"method":"other"}');
  history := public.get_cricket_bbl_pilot('history');
  if history #>> '{summary,scored}' is distinct from '0' or history #>> '{summary,team_wins}' is distinct from '1' then
    raise exception 'Unverified result method entered scoring or hid the official winner';
  end if;
end;
$$;

set local role anon;
select public.get_cricket_bbl_pilot('history') #>> '{summary,total}' as anonymous_history_count;
do $$ begin
  if has_function_privilege('public.capture_cricket_bbl(jsonb,jsonb)', 'execute')
    or has_function_privilege('public.settle_cricket_bbl(jsonb,jsonb)', 'execute')
    or has_table_privilege('public.cricket_bbl_tab_snapshots', 'select') then
    raise exception 'Anonymous access extends beyond the public read RPC';
  end if;
end $$;

rollback;
