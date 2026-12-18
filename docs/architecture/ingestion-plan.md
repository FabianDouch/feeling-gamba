# Scheduled Race Ingestion Plan

## Manual cricket Big Bash pilot

On 18 December 2026 NZ, TAB NZ's Big Bash competition page worked in Chrome, while standalone listing discovery returned empty HTTP 200 responses. The pilot reads a public TAB match-detail request for an explicit event ID and validates the two-way **Match Betting** Fixed Win market against a Cricket Australia fixture. Schedule capture when standalone competition discovery is reliable. [Cricket source evidence](../integrations/cricket-data-sources.md)

Create a fixture manifest from the verified Cricket Australia match page. Use the venue's IANA timezone for `fixtureDate` and the confirmed UTC first-ball time for `startsAt`. A result-only fixture may omit `tabEventId`.

```json
{
  "matchId": "CA:40723",
  "tabEventId": "9e5cca67-3774-4b4d-9eeb-6d14c9729b37",
  "season": "2026/27",
  "matchNumber": 5,
  "homeTeam": "Melbourne Stars",
  "awayTeam": "Adelaide Strikers",
  "venue": "MCG, Melbourne",
  "fixtureDate": "2026-12-18",
  "timeZone": "Australia/Melbourne",
  "startsAt": "2026-12-18T08:15:00Z"
}
```

```bash
npm --workspace @feeling-gamba/ingestion run cricket:bbl -- capture --fixture=/path/to/cricket-fixture.json --dry-run
npm --workspace @feeling-gamba/ingestion run cricket:bbl -- settle --fixture=/path/to/ca-40719.json --result=/path/to/1545498.json --dry-run
```

Extract the matching numeric filename from the [Cricsheet Big Bash League archive](https://cricsheet.org/downloads/). Confirm the match number from the result file. Both commands default to dry run. Once the migration is applied to the intended database, use `--write` with the project's service-role configuration to persist. Capture must run before first ball. Within 24 hours of the start, the first fresh snapshot with a unique favourite freezes a forecast. After play, settle through the separate result command. A schedule conflict requires review of the official fixture identity before the match can contribute to predictions and scoring.

## Context

The MVP needs to capture TAB favourite and MarketMover before each race jumps,
then reconcile final results and payout data after the race settles.

Historical collection starts from a configured collection start date, initially
set at `2025-12-15` for the local backfill. Six months is only the starting
point for the first dataset, not a rolling limit on storage, filtering, or
statistics.

The Ellerslie 2026-05-23 check confirmed the preferred TAB route:

- Use TAB GraphQL `racingDay` to discover TAB `RacingRace` IDs for target meetings.
- Convert `RacingRace:<uuid>` to `RacingRaceCard:<uuid>` for live race-card data.
- Read `finalField.runnerRows[].prices` for fixed-win favourite snapshots.
- Read `finalField.runnerRows[].isMarketMover` for TAB MarketMover.
- Use TAB Form Guide as a declared-field/form-data source when GraphQL is missing
  runner counts or when comparing declared runners against current starters.

The Betcha racing detail route changed by 2026-08-14. Betcha `racingDay` still
returns `RacingRace:<uuid>` rows, but the old `node(id:
"RacingRaceCard:<uuid>")` / `RacingRaceCardSnapshot` detail query can return
HTTP 200 with an empty body. Betcha racing ingestion now calls the web-bundle
`BlackbookRaceEntrantInfo` operation against `RacingRace:<uuid>`, reads
`marketsConnection(types: [FINAL_FIELD])`, and adapts entrant rows back to the
internal race-card shape while preserving `RacingRaceCard:<uuid>` as the stored
source race-card key.

## Market refresh success and failure semantics

Rechecked 2026-11-24 NZ: valid GraphQL responses with no current events are
successful zero-capture runs, including competition breaks. An empty HTTP body,
access denial, exhausted transport retries or GraphQL error does not establish
that a competition is inactive and must remain a source error. Do not infer an
off-season from failed market retrieval or substitute stale odds. The recurring
14-workflow TAB failure and unresolved source-access validation are recorded in
[TAB API notes](../integrations/tab-api.md#sports-market-recurrence--2026-11-24-nz).

Implemented locally on 2026-11-24 NZ: all 14 market workflows use
`packages/ingestion/scripts/run-market-refresh.mjs`. The shared TAB client still
throws after bounded retries, but records typed evidence for exhausted transport
failures (including empty/malformed bodies) and HTTP 403. The wrapper stops the
existing fail-fast pipeline and reports `source-unavailable`; scheduled runs
complete with a warning and a 30-day outcome artifact instead of sending one
failure email per competition. This means the scheduler handled a deferred run,
not that market collection succeeded. Earlier steps may already have written
partial data; no rollback or substitution of stale odds is attempted. Manual
runs retain nonzero exits. HTTP 401/400, GraphQL/schema errors, database failures,
configuration errors and unclassified exceptions still fail normally. Source
requests continue on the existing schedules to detect recovery.

`.github/workflows/tab-market-source-monitor.yml` runs hourly at minute 17 UTC
(subject to GitHub scheduling delays) and can be dispatched manually. It reads
the latest completed **scheduled default-branch** run and current-attempt
artifact for every market workflow. A source outage opens one shared GitHub
issue and fails the monitor once for the usual Actions failure notification.
Further affected runs appear in summaries without repeated issue comments or
source-outage failure emails. Recovery closes the issue only when all 14 latest
scheduled runs have successful, non-expired healthy evidence; valid zero-event
captures count as healthy. Missing/expired artifacts, failed runs and manual dry
runs cannot prove recovery. Recovery notifications depend on subscribing to the
incident (or repository issue notifications); Actions email preferences remain
unchanged. Monitor/API/artifact-upload failures still fail loudly.

The incident is durable state; do not manually close it while the outage remains
active, because the next monitor pass would create another incident. The monitor
requires Actions read and Issues write permissions with repository Issues enabled.
Deploy the wrapper, client, all market workflows and monitor together on the
default branch. Until deployed, existing notification behaviour remains. Validate
a source repair with successful scheduled runner captures; closing an incident
does not reconstruct odds missed during the outage. No calendar-based off-season
skip is implemented: failed retrieval is not authoritative fixture evidence.

Local validation on 2026-11-24 NZ: all 60 ingestion tests, ingestion typecheck
and lint, changed-module syntax checks and all 15 market-workflow YAML parses
passed. Tests include all 14 actual capture child-process pipelines with mocked
TAB denial, valid empty lists, retry recovery, manual-run failures, unrelated
errors, incident deduplication and recovery with incomplete evidence. Repository
Issues is enabled. No live issue was created and no workflows were deployed or
dispatched; runner verification remains pending deployment.

TAB public request recovery (2026-11-24 NZ): market captures now use the
frontend's published persisted-query GET operations on `/gql/router`, with the
public sportsbook client header. Fixed-win capture reads primary-market cards;
scorer/half-time capture reads complete lazy event groups. Only source-backed
standard Fixed Win prices are normalized. Legacy market/entrant limit flags are
accepted but cannot change the published query's limits; group results are not
truncated. No authentication cookies or private session credentials are used.
Pinned hashes and response contracts fail explicitly when retired or changed.
See [source validation](../integrations/tab-api.md#public-persisted-query-recovery--2026-11-24-nz)
for operation provenance, no-event semantics and live coverage limitations.
Local dry runs recovered all 14 capture paths without writes; hosted runner
EPL/NFL/NPC/Tennis dry runs and repository CI also passed. PR #8 publishes the
repair to scheduled captures when merged to `main`; write-enabled runs must
confirm newly stored data after rollout. Missing pre-match prices cannot be
reconstructed by merely rerunning result refreshes.

The racing prediction workflow also deliberately fails when its capture window
has closed without a same-day snapshot; a closed window with an existing
snapshot is a normal skip. Competition inactivity must not suppress a missed
prediction capture deadline.

## Recommendation

Use Supabase Edge Functions plus Supabase Cron for the MVP.

This fits the current workload because the first target set is small, race days are
predictable, and each fetch can be short-lived and idempotent. Supabase Cron can
invoke Edge Functions on a schedule, and Supabase's guidance is to keep jobs short,
observable, and within platform limits.

Move to an external worker later if:

- ingestion routinely approaches the 10 minute cron-job runtime guidance;
- the app expands to every NZ, AU, and international meeting;
- TAB GraphQL requires browser-like session handling;
- we need high-frequency snapshots across many tracks.

## Target Coverage

Initial pilot tracks, retained only for diagnostics and small source checks:

- Ellerslie
- New Plymouth
- Te Rapa
- Addington
- Alexandra Park
- Doomben
- Wingatui
- Whanganui
- Cambridge

Australian and Hong Kong promotion coverage:

- Because TAB/Betcha racing promos can apply to Australian and Hong Kong
  thoroughbred, greyhound, and harness races, the production race-day collection
  target is all AUS, NZ, and HK domestic-region meetings returned by the source
  for `HORSE`, `HARNESS`, and `GREYHOUND`.
- On 2026-06-20 the historical and weekly race-day collectors were moved to an
  explicit `--all-domestic` / `all_domestic` coverage mode by default. The old
  configured pilot list remains available through `--pilot-tracks` only for
  small diagnostics.
- This change is intended to capture tracks previously missed by the pilot
  allow-list, including Randwick when Betcha returns a Randwick domestic
  meeting in the selected date window.
- The current completeness claim is source-backed: the collector can capture
  every AUS/NZ/HK horse, harness, and greyhound race returned by Betcha
  `racingDay(categories: [HORSE, HARNESS, GREYHOUND], regions: [DOMESTIC])`.
  It is not an independent guarantee against official-code calendars until
  reconciliation against NZTR, HRNZ, GRNZ, Australian official sources, and
  Hong Kong official sources is added.
- Tier 1 AU tracks were the previous local-historical collector scope and remain
  useful examples when checking old pilot fixtures. They were selected from
  high-frequency AU tracks observed in the bundled `2025-12-15` to
  `2026-06-15` source window.
- Tier 1 thoroughbred tracks: Ascot, Sunshine Coast, Ipswich, Eagle Farm,
  Pakenham, Doomben, Morphettville, Newcastle, Gold Coast, Toowoomba,
  Townsville, Cranbourne.
- Tier 1 harness tracks: Albion Park, Redcliffe, Globe Derby, Gloucester Park,
  Menangle, Newcastle, Melton, Bathurst, Pinjarra, Penrith, Shepparton,
  Mildura.
- Tier 1 greyhound tracks: Q1 Lakeside, Mandurah, Angle Park, Richmond,
  Healesville, Warragul, The Gardens, Ballarat, Geelong, Shepparton, Taree,
  Q Straight, Q2 Parklands, Nowra, Warrnambool.
- Tier 2 should continue by source frequency after Tier 1 is reliable; examples
  include Sandown Park, Mount Gambier, Capalaba, Wentworth Park, The Meadows,
  Rockhampton, Sale, Bendigo, and Cannington for greyhounds; Hobart,
  Launceston, Tamworth, Wagga (H), Maryborough, Kilmore, and Bendigo for
  harness; Randwick, Belmont, Rockhampton, Gosford, Sandown, Taree, Launceston,
  Hobart, Wyong, and Geelong for thoroughbreds.
- Do not use AU coverage as betting recommendations; broad coverage defines
  data collection for statistical comparison and promotion eligibility only.

## Local Historical Fixture Status

Canonical raw JSON fixtures live under `data/raw/betcha-graphql`. They are now
development/backfill input only. Race Days and Insights runtime data should come
from Supabase read models, not bundled Expo fixture copies.

Collected pilot-track ranges so far:

- `2025-12-15`: 1 matched meeting and 12 races.
- `2025-12-16` to `2025-12-31`: 18 matched meetings and 184 races.
- `2026-01-01` to `2026-01-31`: 36 matched meetings and 357 races.
- `2026-02-01` to `2026-02-28`: 33 matched meetings and 321 races.
- `2026-03-01` to `2026-03-31`: 35 matched meetings and 341 races.
- `2026-04-01` to `2026-04-30`: 37 matched meetings and 345 races.
- `2026-05-01` to `2026-05-31`: 42 matched meetings and 394 races.
- `2026-06-01` to `2026-06-15`: 165 matched meetings and 1,705 races after
  Tier 1 Australian comparison tracks were added to the local collector.

The bundled local fixture range contains 183 daily JSON files from
`2025-12-15` through `2026-06-15`. The app fixture directory is about 158 MB,
which is one reason the runtime app should move to Supabase-backed read models
before more AU data is added.

## NPC Rugby Current Market Capture

The first NPC rugby slice mirrors the NRL pipeline with separate `npc_*` tables
instead of a generic team-sport schema. As of 2026-09-02, TAB current markets
are validated at `RUGBY_UNION` / `new-zealand-npc`, with two-runner `Match
Betting` entries for home and away teams.

Implemented scripts:

- `refresh:npc-results`: loads official Provincial Rugby/Opta RU1 fixture and
  result rows into `npc_teams` and `npc_matches`, then loads RU7 per-match
  player appearances and try events into `npc_players`,
  `npc_player_match_appearances`, and `npc_try_scorers`.
- `refresh:npc-market-snapshots`: captures current TAB fixed-win Match Betting
  prices into one canonical `npc_market_snapshots` row per source event.
- `refresh:npc-half-time-full-time-snapshots`: captures current TAB
  half-time/full-time same-team double prices into one canonical
  `npc_half_time_full_time_snapshots` row per source event.
- `refresh:npc-try-scorer-market-snapshots`: captures current TAB `Anytime Try
  Scorer` prices into `npc_try_scorer_market_snapshots`, excluding `Penalty
  Try` and only matching player-name variants to official RU7 rows when there
  is one clear same-team candidate.
- `reconcile:npc-fixed-win`: derives `npc_fixed_win_snapshot_results` from any
  matched official NPC rows, using one canonical fixed-win row per source event.
  It also rematches previously captured snapshots by kickoff window and
  home/away team names after official fixture rows arrive.
- `reconcile:npc-half-time-full-time`: derives
  `npc_half_time_full_time_results` from matched official NPC rows when
  source-backed halftime and fulltime scores are available.
- `rebuild:npc-same-game-multis`: derives favourite-team top-two try-scorer
  same-game rows from fixed-win favourites and captured try-scorer prices.
- `rebuild:npc-insight-aggregates`: rebuilds app-facing `npc_insight_aggregates`.
- `generate:npc-single-predictions`: writes current `npc_single_predictions`.
- `refresh:npc-current-markets`: runs the current-market capture, reconciliation,
  same-game rebuild, insight rebuild, and prediction generation steps in order.
- `refresh:npc-results-and-insights`: runs the official fixture/result/player
  refresh, fixed-win reconciliation, same-game rebuild, Insight rebuild, and
  prediction generation steps in order.

Drawn final scores are counted as settled fixed-win losses for both team
selections because the team selection would not pay out. Try-scorer and Same
Game % rows are now source-backed from official Opta RU7 player/event rows plus
captured TAB `Anytime Try Scorer` prices.
Half-time/full-time double tracking stores only same-team home/home and
away/away selections, plus the shorter-priced same-team favourite. A halftime
draw or fulltime draw is settled as a loss for these tracked selections because
the team/team double would not pay out. Historical HT/FT prices are not
backfilled unless a pre-kickoff TAB snapshot already exists.
NRL, NPC, UCL, EPL, Tennis, and NFL price-bucket aggregate rebuilds write both
default 50c rows and finer 25c rows. Fixed-win selected-team/player price,
other-team/player price, and price-difference sections also write cumulative
`*_plus` threshold rows, such as `$2.00+`, so the app can switch between exact
buckets and threshold-and-above views without recalculating buckets client-side.

## NFL Current Market Capture

The first NFL slice mirrors the NRL/NPC fixed-win structure with separate
`nfl_*` tables, but is fixed-win-only until player-prop and touchdown-event
settlement is source-backed. As of 2026-09-15, TAB current markets are
validated at `AMERICAN_FOOTBALL` / `nfl`, with two-runner `Head To Head`
entries for home and away teams.

Implemented scripts:

- `refresh:nfl-results`: loads nflverse `nfldata` `games.csv` fixture and
  final-score rows into `nfl_teams` and `nfl_matches`.
- `refresh:nfl-market-snapshots`: captures current TAB Head To Head prices into
  one canonical `nfl_market_snapshots` row per source event.
- `reconcile:nfl-fixed-win`: derives `nfl_fixed_win_snapshot_results` from
  matched nflverse rows, using one canonical fixed-win row per source event.
- `rebuild:nfl-insight-aggregates`: rebuilds app-facing
  `nfl_insight_aggregates`.
- `refresh:nfl-current-markets`: runs current-market capture, reconciliation,
  and Insight rebuild steps in order, with optional nflverse fixture preloading
  for a supplied season/week.
- `refresh:nfl-results-and-insights`: runs recent nflverse fixture/result refresh,
  fixed-win reconciliation, and Insight rebuild steps in order.

Tied final scores are stored as `draw` outcomes and excluded from settled
fixed-win return counts until TAB tied-game settlement is explicitly validated.
Touchdown scorer, player prop, line, total, and same-game TAB markets remain
reserved until an official player-event settlement source and stable TAB market
mapping are validated.

## UEFA Nations League Refresh

Added 2026-09-23 using the existing football pipeline. Apply
`202609230001_nations_league_pipeline.sql` before deploying the app or running
`refresh:nationsleague-current-markets -- --require-supabase`. The market pass
captures TAB Match Result prices, imports matching UEFA fixtures, reconciles
fixed-win rows, rebuilds insights and generates current singles. The result pass
(`refresh:nationsleague-results-and-insights`) also rebuilds All Football.
Results use official UEFA competition 2014, default season 2027 for 2026/27,
and explicit regulation scores; no scorer/SGM capture is enabled yet.

The Nations League market orchestrator now generates the six current football
price-gap variations immediately after capture/import/reconciliation, before
insight and legacy-single rebuilds. It calls the existing all-football forward
refresh with only its supported dry-run/require-Supabase flags; `--skip-predictions`
skips both current and legacy generation. Prepared on 2026-09-29 and included
in the approved 2026-10-01 main-branch publication, this runs with each subsequent
scheduled market refresh. The independent football workflow remains a
settlement/generation catch-up pass.

GitHub Actions market capture runs at minutes 7/22/37/52 during 10:00-23:59 UTC
every day; result passes run at minute 37 of 14/17/20/22/23 UTC every day.
Both support manual dry runs and reuse the existing Supabase secrets. Schedules
become active after the workflows reach the default branch. Manual season
overrides can refresh older editions during overlapping play-offs.

Validation: `npm --workspace @feeling-gamba/ingestion test`, mobile and ingestion
typechecks, syntax checks for the new scripts, and live read-only TAB/UEFA probes.
On 2026-09-23 those probes returned 34 priced TAB events and 156 UEFA fixtures.
Five settlement/season regression tests, both typechecks, changed mobile-file
lint and workflow YAML validation passed. Desktop/mobile browser smoke checks
with empty REST fixtures verified league selection, model switching and the
reserved history state; they do not validate a deployed database migration.
Calibration starts with stored pre-match snapshots; fixture-only backfills do
not supply betting-return history.

Investigation on 2026-09-27 NZ found a reconciliation source-filter defect:
the importer stores `official_uefa`, but reconciliation queried
`fixture_download`. Result workflow 36260865411 completed successfully while
checking zero official matches and producing zero settled outcomes. Reconciliation
now queries `official_uefa`; a read-only preview against 34 stored captures matched
all 34, settled 12, left 22 pending and identified eight match links to repair.
No schema change or replacement odds are needed. These counts describe stored
results at the check time; a fresh UEFA import may settle additional matches.

Market workflow 36271649401 separately failed with `ECONNRESET`, without TAB retry
warnings. The log lacks endpoint context, so an unprotected Supabase request is
the likely failing call, not a confirmed endpoint diagnosis. Capture's Supabase
reads and conflict-key upserts now retry transient network/status errors up to
three attempts, with 20-second timeouts covering response bodies and 1/2-second
backoff. Errors identify table/method and attempt. Authentication/schema errors
fail immediately; exhausted retries still fail the job. Existing TAB retries
remain unchanged. Workflow 36260960225 exhausted those retries on HTTP 403;
Supabase retry handling does not resolve persistent TAB access failures.

Validation: 28 ingestion tests, ingestion typecheck, changed-script syntax and
diff checks passed. Official importer and corrected reconciliation were checked
with `--dry-run --require-supabase`; no live writes or workflow dispatch occurred.
After deploying the correction, run
`npm --workspace @feeling-gamba/ingestion run refresh:nationsleague-results-and-insights -- --require-supabase`
to import current UEFA results, repair links/outcomes, rebuild league/All Football
insights and regenerate legacy singles. The normal football forecast/history
refreshes then consume the corrected result rows. Re-running the old workflow
revision alone cannot fix the source filter.

Live recovery completed later on 2026-09-27 NZ. The source-filter correction is
on remote `main` at `b699379`; the result/insight pipeline was run against the
linked database and settled 18 of 34 captured matches, leaving 16 pending and
zero unmatched/missing-result rows. The separate forward refresh then settled
five stored forecasts and saved four eligible upcoming Nations League forecasts.
Rebuilding historical backtests added 11 Nations League $2.00+ matches (including
one in $2.00–$2.49). Public RPC and live browser checks verified both screens.
The four upcoming recommendations appear in Price gap $2.00+ and Market odds
$2.00+; no upcoming exact-cohort forecast exists, and context probabilities remain
unavailable. Refreshing league singles alone does not update these screens.

On 2026-09-29 at 00:03 UTC, all upcoming forecast reads were empty although ten
captured Nations League fixtures started within 24 hours. Their last prices were
from 2026-09-28 18:07 UTC, almost six hours old. Market run 36497720571 exhausted
TAB HTTP 403 retries; successful forecast run 36500547278 correctly produced zero
eligible rows under the one-hour source-freshness rule. Even the preceding
successful capture and forecast runs were over an hour apart. Separate GitHub
cron schedules do not guarantee freshness or timely execution.

A fresh local TAB probe succeeded. Running the updated capture pipeline saved
18 upcoming market snapshots and nine cohort forecasts representing eight distinct
matches on 2026-09-30 NZ. One match belongs to both exact/cumulative cohorts.
No timing limits were relaxed, forecast timestamps backdated or odds invented.
The exact bucket model still lacks its 30-match sample; market/context exact
models can score the one exact match, and all three cumulative models are available.

On 2026-10-01 NZ the same timing gap recurred without a capture failure. Market
run 36796572950 saved prices at 00:31:06 UTC; forecast run 36801550654 evaluated
them at approximately 01:32:20 UTC and returned zero eligible rows. The prices
were just over one hour old. Both runs still used `b699379`, which does not include
the local capture-to-forecast orchestration change. Of all ten leagues, only
Nations League had stored matches within the next 24 hours (eight matches, four
qualifying $2.00+ favourites). Running the updated local pipeline at 02:35 UTC
captured 26 markets and saved four new forecasts with all three cumulative model
probabilities. Exact-cohort models had no qualifying matches. Live repair is
complete; publishing the existing pipeline fix remains necessary for scheduled
reliability. The independent schedules are not evidence of an hourly freshness
guarantee, and the forecast freshness rule was not relaxed.

## UEFA Champions League Current Market Capture

The first UCL slice mirrors the NRL/NPC pipeline with separate `ucl_*` tables.
As of 2026-09-07, TAB current markets are validated at `SOCCER` /
`uefa-champions-league`, with a three-runner `Match Result` market: home, draw,
and away. The capture script writes one canonical `ucl_market_snapshots` row per
TAB source event, including `draw_fixed_win_price` for auditability. UCL
fixed-win aggregates still track only home, away, favourite, favourite at home,
and favourite away team selections; a drawn final score is settled as a
non-paying loss for each of those selections. As of 2026-09-11, the captured
draw price also feeds separate `fixed_draw_single` aggregates; the draw
selection wins only when the official final score is level.

Implemented scripts:

- `refresh:ucl-market-snapshots`: captures current TAB `Match Result` prices.
- `refresh:ucl-goal-scorer-market-snapshots`: captures current TAB `Anytime
  Goalscorer` prices and excludes `No Goalscorer`.
- `refresh:ucl-results`: reads UEFA public match, lineup, and event endpoints
  and writes `official_uefa` rows only for matches with captured TAB fixed-win
  prices by default.
- `reconcile:ucl-fixed-win`: derives `ucl_fixed_win_snapshot_results` and treats
  draws as settled losses for home/away/favourite team selections; aggregate
  rebuilds derive underdog rows from those settled team results.
- `rebuild:ucl-same-game-multis`: derives favourite-team plus top-two
  goalscorer same-game rows from captured fixed-win and goalscorer prices.
- `rebuild:ucl-insight-aggregates`: rebuilds fixed-win, fixed-draw,
  goalscorer, and same-game rows in `ucl_insight_aggregates`, including
  50c/25c exact and cumulative fixed-win/draw price buckets.
- `generate:ucl-single-predictions`: writes current fixed-win and goalscorer
  single rows to `ucl_single_predictions`.
- `refresh:ucl-current-markets`: captures TAB market rows, refreshes matching
  priced UEFA fixtures, reconciles, rebuilds, and regenerates current
  predictions.
- `refresh:ucl-results-and-insights`: refreshes priced official UEFA rows,
  reconciles, rebuilds, and regenerates current predictions.

The GitHub Actions `.github/workflows/ucl-market-refresh.yml` schedule runs the
current-market wrapper every 15 minutes across the usual European evening UCL
window. `.github/workflows/ucl-result-refresh.yml` runs repeated post-match
catch-up passes. Both wrappers are idempotent. Historical UEFA rows are not
backfilled unless a matching fixed-win price snapshot exists.
As of 2026-09-09, UCL result refresh defaults use UEFA's `seasonYear`
convention rather than the plain calendar year: July-December uses the next
year, while January-June uses the current year. This keeps September 2026
fixtures on `seasonYear=2027` so captured TAB rows can match and settle.
As of 2026-09-10, UCL matchers include the source-backed TAB/UEFA club aliases
needed for the first September 2026 fixture set, including `Atletico Madrid` vs
`Atleti`, `Manchester United` vs `Man Utd`, `Lille OSC` vs `Lille`, and
`Bodø/Glimt` normalization. A manual refresh after this update matched all 18
captured TAB rows, rebuilt 12 settled fixed-win selections and 6 pending
fixtures, and cleared the unmatched UCL fixed-win rows.
As of 2026-09-11, UCL fixed-draw aggregate rebuilds use only captured
`draw_fixed_win_price` rows matched to official results. They do not infer draw
prices for unpriced UEFA history.

## English Premier League Current Market Capture

The first EPL slice mirrors the UCL pipeline with separate `epl_*` tables.
As of 2026-09-09, TAB current markets are targeted at `SOCCER` /
`premier-league`, with a three-runner `Match Result` market: home, draw, and
away. The capture script writes one canonical `epl_market_snapshots` row per
TAB source event, including `draw_fixed_win_price` for auditability. EPL
fixed-win aggregates still track only home, away, favourite, favourite at home,
and favourite away team selections; a drawn final score is settled as a
non-paying loss for each of those selections. As of 2026-09-11, the captured
draw price also feeds separate `fixed_draw_single` aggregates; the draw
selection wins only when the official final score is level.

Implemented scripts:

- `refresh:epl-market-snapshots`: captures current TAB `Match Result` prices.
- `refresh:epl-goal-scorer-market-snapshots`: captures current TAB `Anytime
  Goalscorer` prices and excludes `No Goalscorer`.
- `refresh:epl-results`: reads Premier League public fixture, score, goal, and
  squad endpoints and writes `official_premier_league` rows only for matches
  with captured TAB fixed-win prices by default.
- `reconcile:epl-fixed-win`: derives `epl_fixed_win_snapshot_results` and
  treats draws as settled losses for home/away/favourite team selections;
  aggregate rebuilds derive underdog rows from those settled team results.
- `rebuild:epl-same-game-multis`: derives favourite-team plus top-two
  goalscorer same-game rows from captured fixed-win and goalscorer prices.
- `rebuild:epl-insight-aggregates`: rebuilds fixed-win, fixed-draw,
  goalscorer, and same-game rows in `epl_insight_aggregates`, including
  50c/25c exact and cumulative fixed-win/draw price buckets.
- `generate:epl-single-predictions`: writes current fixed-win and goalscorer
  single rows to `epl_single_predictions`.
- `refresh:epl-current-markets`: captures TAB market rows, refreshes matching
  priced Premier League fixtures, reconciles, rebuilds, and regenerates current
  predictions.
- `refresh:epl-results-and-insights`: refreshes priced official Premier League
  rows, reconciles, rebuilds, and regenerates current predictions.

The GitHub Actions `.github/workflows/epl-market-refresh.yml` schedule runs the
current-market wrapper every 15 minutes across broad Premier League
weekend/midweek UTC windows. `.github/workflows/epl-result-refresh.yml` runs
repeated post-match catch-up passes across those days. Both wrappers are
idempotent. Historical Premier League rows are not backfilled unless a matching
fixed-win price snapshot exists. EPL result refresh defaults to the season
start year: July-December uses the current year, while January-June uses the
previous year.
As of 2026-09-11, EPL fixed-draw aggregate rebuilds use only captured
`draw_fixed_win_price` rows matched to official results. They do not infer draw
prices for unpriced Premier League history.

## Spanish La Liga Current Market Capture

The La Liga slice mirrors the EPL/UCL football pipeline with separate
`laliga_*` tables. As of 2026-09-11, the official/public La Liga service is
validated for 2026 season fixtures, scores, teams, and squad rows through
`subscription=laliga-easports-2026` and `competition=primera-division`.
The default TAB competition slug is `spanish-la-liga`, but local TAB GraphQL
validation was blocked by HTTP 403 in the same environment that blocks EPL
GraphQL probes, so the capture scripts and workflow expose
`--competition-slug` for quick correction if TAB uses a different slug.

Implemented scripts:

- `refresh:laliga-market-snapshots`: captures current TAB `Match Result`
  prices into one canonical row per TAB source event, including the draw price.
- `refresh:laliga-goal-scorer-market-snapshots`: captures current TAB
  `Anytime Goalscorer` prices where the TAB event can be matched to official
  La Liga fixture and squad rows.
- `refresh:laliga-results`: reads public La Liga fixture, score, team, and
  squad endpoints and writes `official_laliga` rows only for matches with
  captured TAB fixed-win prices by default.
- `reconcile:laliga-fixed-win`: derives `laliga_fixed_win_snapshot_results`;
  drawn final scores settle as losses for home/away/favourite team selections,
  and aggregate rebuilds derive underdog rows from those settled team results.
- `rebuild:laliga-same-game-multis`: derives favourite-team plus top-two
  goalscorer same-game rows when both scorer prices and official scorer rows
  exist.
- `rebuild:laliga-insight-aggregates`: rebuilds fixed-win, fixed-draw,
  goalscorer, and same-game rows in `laliga_insight_aggregates`, including
  50c/25c exact and cumulative fixed-win/draw price buckets.
- `generate:laliga-single-predictions`: writes current fixed-win and
  goalscorer single rows to `laliga_single_predictions`.
- `refresh:laliga-current-markets`: captures TAB market rows, refreshes
  matching priced La Liga fixtures, reconciles, rebuilds, and regenerates
  current predictions.
- `refresh:laliga-results-and-insights`: refreshes priced official La Liga
  rows, reconciles, rebuilds, and regenerates current predictions.

The GitHub Actions `.github/workflows/laliga-market-refresh.yml` schedule runs
the current-market wrapper every 15 minutes across broad weekend/midweek UTC
windows. `.github/workflows/laliga-result-refresh.yml` runs repeated
post-match catch-up passes. Fixed-win and fixed-draw Insights can settle from
captured TAB prices plus official La Liga scores. Goalscorer and same-game
settlement should be treated as partially scaffolded until a stable no-key
per-match scorer event feed is validated.

## Additional Football League Current Market Capture

German Bundesliga, Italian Serie A, French Ligue 1, MLS, UEFA Europa League,
and EFL Cup use the same football-shaped pipeline as La Liga with separate
`bundesliga_*`, `seriea_*`, `ligue1_*`, `mls_*`, `europaleague_*`, and
`eflcup_*` tables. TAB `Match Result` capture stores one canonical row per
source event with home, draw, and away prices. Fixed-win team selections settle
home/away/favourite outcomes from matched public final scores; aggregate
rebuilds derive underdog rows from those settled team results. Full-time draws
are counted as settled losses for those team selections. Fixed-draw rows
are stored separately and win only when the final score is level.

Implemented scripts:

- `refresh:{league}-market-snapshots`: captures current TAB `Match Result`
  prices for the selected league slug.
- `refresh:{league}-results`: reads the shared public fixture/result loader for
  Bundesliga, Serie A, Ligue 1, MLS, Europa League, or EFL Cup and writes
  priced official rows by default.
- `reconcile:{league}-fixed-win`: derives fixed-win snapshot result rows from
  matched public scores.
- `rebuild:{league}-insight-aggregates`: rebuilds fixed-win and fixed-draw
  aggregate rows, including 50c/25c exact and cumulative price buckets.
- `generate:{league}-single-predictions`: writes current fixed-win single
  predictions.
- `refresh:{league}-current-markets` and
  `refresh:{league}-results-and-insights`: run the capture/result,
  reconciliation, aggregate, and prediction steps in order.

As of 2026-09-16, Bundesliga, Serie A, Ligue 1, MLS, and Europa League use
FixtureDownload JSON fixture/result files. EFL Cup uses TheSportsDB's public
league event endpoints because FixtureDownload did not expose a validated
Carabao/EFL Cup feed. Bundesliga, Serie A, Ligue 1, Europa League, and EFL Cup
retain canonical `official_*` Supabase source values even where the fetch
provider is not an official league API. Historical calibration is not
backfilled unless a matching TAB fixed-win/draw price snapshot exists.
Reconciliation links priced snapshots to the matched fixture row and leaves the
result as `missing_result` when the feed has not supplied a usable final score.
FixtureDownload blank score cells are treated as pending unknowns rather than
`0-0` results. Goalscorer and Same Game % rows remain scaffolded until
source-backed per-match scorer events and TAB goalscorer market mapping are
validated for each league.
As of 2026-09-15, additional-football TAB `Match Result` capture retries
transient TAB GraphQL edge failures, including temporary 403/429/5xx responses
and network resets, up to three attempts before failing the scheduled workflow.
Persistent source blocks still fail loudly so missing current market snapshots
are visible.

## Tennis Current Market Capture

The first Tennis slice is grouped as one app-facing Insights sport with
sport-specific `tennis_*` tables. As of 2026-09-10, TAB current markets are
validated at `TENNIS` with two-runner `Match Betting` markets. The app does not
show home/away, multis, or predictions for Tennis because neutral venues and
competition coverage make those branches misleading at this stage.

Implemented scripts:

- `refresh:tennis-market-snapshots`: captures current TAB `Match Betting`
  prices for supported ATP/WTA singles competitions into
  `tennis_market_snapshots`.
- `refresh:tennis-results`: reads The Odds API tennis tournament event/scores
  endpoints and writes result-backed `tennis_matches` rows.
- `reconcile:tennis-fixed-win`: derives
  `tennis_fixed_win_snapshot_results` by matching TAB player pairs to Odds API
  matches by tournament key, player names, and kickoff window.
- `rebuild:tennis-insight-aggregates`: rebuilds favourite-only fixed-win rows
  in `tennis_insight_aggregates`, including tour, competition, 50c/25c exact
  player price buckets, other-player price buckets, price-difference buckets,
  and cumulative `*_plus` threshold rows.
- `refresh:tennis-current-markets`: runs current TAB capture, optional result
  refresh, reconciliation, and aggregate rebuild. The scheduled workflow skips
  Odds API result refreshes so frequent market capture does not burn settlement
  source quota.
- `refresh:tennis-results-and-insights`: runs result refresh, reconciliation,
  and aggregate rebuild for post-match catch-up.

The Odds API does not expose a working aggregate `tennis` scores endpoint, so
the collector discovers and queries tournament-specific keys such as
`tennis_atp_us_open` and `tennis_wta_us_open`. TAB ITF, Challenger, WTA125, and
doubles events are excluded until a matching result source is validated. This
prevents unmatched lower-tier rows from becoming permanent calibration noise.
Historical Tennis calibration is not backfilled without matching TAB fixed-win
prices.

The GitHub Actions `.github/workflows/npc-market-refresh.yml` schedule runs the
current-market wrapper every 15 minutes during typical NPC match windows.
Repeated pre-kickoff captures update the same source-event row instead of
creating additional calibration selections. As of 2026-09-04,
`.github/workflows/npc-result-refresh.yml` runs the official result wrapper
with repeated idempotent morning catch-up schedules after the usual match window
and includes future fixtures so upcoming TAB market snapshots can match
official NPC rows.

Local fixture validation now has a first automated test suite at
`apps/mobile/test/fixturePipeline.test.mjs`, run with
`npm --workspace @feeling-gamba/mobile test`. It reads the bundled saved JSON
fixtures directly and checks the collected date range, flattened race-card ID
uniqueness, active-starter parsing from scratched/vacant rows, AU/NZ/HK track
filter metadata, bet-back bonus starter thresholds, and exclusion of missing
favourite results from settled denominators.

For backfill, prefer race-level `derived.favourites` rows over older saved
`summary.favouriteOutcomes` buckets. Some historical fixture summaries were
generated before missing-result handling was consistent. Once rows are loaded
into Supabase, insight derivation should store aggregate results in
`insight_aggregates`; the frontend should not recompute historical insights
from bundled fixtures at runtime.

The `2026-06-01` to `2026-06-15` AU-inclusive backfill produced:

- AUS: 146 matched meetings, 1,518 races, and 1,521 settled favourite
  selections.
- NZ: 19 matched meetings, 187 races, and 187 settled favourite selections.
- AUS discipline split: 79 greyhound meetings / 945 races, 46 harness meetings
  / 405 races, and 21 thoroughbred meetings / 168 races.
- NZ discipline split: 9 greyhound meetings / 93 races, 6 harness meetings / 59
  races, and 4 thoroughbred meetings / 35 races.
- Co-favourite races can create more favourite selections than races; aggregate
  denominators should count settled favourite selections, not only race rows.

Track matching should normalize case and aliases:

- `New plymouth` -> `New Plymouth`
- `Cambridge (G)` -> greyhound Cambridge
- `Cambridge` -> harness/thoroughbred Cambridge, distinguished by `race_code`
- `Doomben` is AUS in Betcha venue data, kept as comparison data rather than
  domestic NZ, and should be visible through the AUS country and course filters.
- On `2026-06-16`, corrected Doomben matching from `AU` to Betcha's `AUS`
  country code and backfilled the affected bundled/raw fixtures.
- Backfill result: 21 Doomben meetings, 174 Doomben races, 163 settled
  favourite selections, and no remaining Doomben entries in ignored source
  meetings.
- The `2026-06-10` and `2026-06-11` Doomben meetings were abandoned; their races
  remain visible as race rows but do not count as favourite-result selections.

## Edge Functions

### `discover-races`

Purpose:

- Find today's and tomorrow's target-track meetings.
- Upsert `meetings`, `races`, and initial `runners`.
- Store all known source IDs.

Inputs:

```json
{
  "date": "2026-05-23",
  "tracks": ["Ellerslie", "New Plymouth"],
  "codes": ["horse", "harness", "greyhound"]
}
```

Source order:

1. TAB GraphQL `racingDay` for `RacingRace` IDs and open market status.
2. Betcha GraphQL `racingDay` as a secondary race-card and promotions source.
3. TAB Form Guide date/race pages for declared runners and form metadata.
4. Code-specific official sources when available, such as HRNZ for harness.

Expected writes:

- `meetings`
- `races`
- `runners`
- `source_fetches`

### `capture-market-snapshots`

Purpose:

- Capture current fixed-win favourite and TAB MarketMover while the race-card
  market is open.
- Run repeatedly for races near jump time.

Selection rule:

- Find races for target tracks where:
  - `advertised_start` is between now and 2 hours ahead, or
  - `advertised_start` was within the last 10 minutes and no near-jump snapshot exists.
  - `status` is not final/abandoned.

Source:

- TAB GraphQL `node(id: "RacingRaceCard:<uuid>")`.
- Betcha GraphQL `BlackbookRaceEntrantInfo` with `node(id:
  "RacingRace:<uuid>")` and `marketsConnection(types: [FINAL_FIELD])`; store
  the compatible `RacingRaceCard:<uuid>` key for downstream matching.

Parsing rules:

- Current starter count = runner rows where `scratchedTimestamp is null`.
- Fixed-win product type = `940b8704-e497-4a76-b390-00918ff7d282`.
- Favourite = shortest non-null fixed-win decimal price among non-scratched runners.
- MarketMover = runner row where `isMarketMover = true`.
- Store one `odds_snapshots` row per runner per snapshot.
- Mark `is_favourite = true` only for the shortest fixed-win runner at that snapshot.
- Mark `is_market_mover = true` only when TAB explicitly flags the runner.

Snapshot cadence:

- Every 10 minutes from T-120 to T-30.
- Every 5 minutes from T-30 to T-5.
- Every 1 minute from T-5 to jump if volume remains low.
- Always derive the MVP favourite/MM from the closest successful snapshot before
  `advertised_start`, preferably inside the final 5 minutes.

### `collect-results`

Purpose:

- Fetch final results, finishing position, dividends, margins, and final starter
  counts after each race.

Selection rule:

- Find races where `advertised_start` is between 5 minutes and 48 hours ago and either:
  - no result has been stored, or
  - status is not final, or
  - the most recent result fetch failed.

Source order:

1. TAB GraphQL race-card `results` for runner-level result and dividends.
2. Betcha GraphQL race-card `results` as a secondary source.
3. HRNZ result pages for harness final placings/favourite rank.
4. NZTR/LOVERACING result feeds/pages for thoroughbred final results.
5. GRNZ official result source once confirmed.

Expected writes:

- `race_results`
- `race_dividends`
- updates to `races.status`, `starter_count`, `scratched_count`
- `source_fetches`

### `reconcile-race-day`

Purpose:

- A lower-frequency cleanup job that fills gaps after the meeting has finished.
- Re-fetches missing final results and compares declared runner count vs starters.

Suggested schedule:

- Daily at 21:30 NZ time.
- Daily at 06:00 NZ time for the previous day.

### `backfill-historical-results`

Purpose:

- Pull race results from the initial collection start date through the current
  date for thoroughbred, harness, and greyhound racing.
- Populate final results, starter counts, dividends, and favourite data where a
  source can explicitly identify it.
- Support favourite-performance statistics without inventing missing favourite
  or MarketMover values.

Initial mode:

- Manual worker or manually invoked Edge Function.
- Do not enable as a broad recurring job until source terms, rate limits, and
  parser reliability are confirmed.

Selection rule:

- Race dates between the configured collection start date and the current date.
- Race codes: `horse`, `harness`, `greyhound`.
- Use `--all-domestic` for normal historical backfills so all AUS/NZ/HK
  domestic-region meetings returned by the source are written to Supabase.
- Use `--pilot-tracks` only for targeted diagnostics or reproducing older
  fixture files.

Source order:

1. TAB GraphQL race-card `results` for settled results, dividends, and retained
   favourite/market fields where available.
2. Betcha GraphQL race-card `results` as a secondary source.
3. TAB Form Guide for declared fields and runner metadata.
4. HRNZ result pages for harness official results and result-page favourite rank.
5. NZTR/LOVERACING and GRNZ official sources once confirmed.

Expected writes:

- `meetings`
- `races`
- `runners`
- `odds_snapshots` only when historical market data is explicitly available
- `race_results`
- `race_dividends`
- `source_fetches`
- `ingestion_runs`

Statistics rules:

- Pre-race favourite statistics should use the closest known pre-jump snapshot.
- If only result-page favourite rank is available, store it separately and do not
  silently merge it into pre-race favourite percentages.
- Exclude races with missing favourite or final result from percentage
  denominators and count them separately.
- Group starter-count breakdowns by final `starter_count`, not declared runner
  count.

### `refresh-race-days-and-insights`

Purpose:

- Run weekly to discover and ingest the latest completed race dates.
- Include all available races for horse, harness, and greyhound across all
  countries/courses returned by the configured source coverage.
- Upsert `race_day_entries` for the refreshed window and rebuild
  `insight_aggregates` across the full collected range after new race-day data
  is inserted or reconciled.

Selection rule:

- Local/manual implementation:
  `npm --workspace @feeling-gamba/ingestion run refresh:race-days-and-insights`.
- Hosted implementation:
  `supabase/functions/refresh-race-days-and-insights`.
- Both implementations default to `all_domestic` coverage for AUS/NZ/HK
  domestic-region `HORSE`, `HARNESS`, and `GREYHOUND` meetings returned by
  Betcha.
- The local worker defaults to the latest 14 completed Auckland dates, ending
  yesterday, so late results and corrections can be picked up.
- The hosted Edge Function defaults to the latest 7 completed Auckland dates,
  ending yesterday, to stay inside Supabase Edge Function runtime limits.
- Operators can pass `--from=YYYY-MM-DD --to=YYYY-MM-DD` for a fixed window.
- Operators can pass `--pilot-tracks` or hosted `coverageMode: "pilot"` only
  when they intentionally want the old allow-list coverage for a small run.
- Both implementations fetch current source data first, then write the selected
  window to Supabase, then rebuild all-time `insight_aggregates` from
  `race_day_entries` / collected race data through the refreshed window end.
- Both implementations reconcile stored promotion predictions after race data is
  refreshed, then rebuild `prediction_aggregates` for the Predictions tab.
- The hosted function requires `RACE_DAY_REFRESH_ADMIN_TOKEN` as an Edge
  Function secret and `x-refresh-token` request header for write runs.
- If a manual backfill has inserted older records, leave them in storage and
  only fill gaps; do not cap historical storage to two weeks.

Expected writes:

- `meetings`
- `races`
- `runners`
- `odds_snapshots` when explicit prices are available
- `race_results`
- `race_dividends`
- `race_day_entries`
- `insight_aggregate_runs`
- `insight_aggregates`
- `source_fetches`
- `ingestion_runs`

Runtime app rule:

- The Historical Data tab should request the latest 20 racing rows across
  AUS/NZ/HK from `race_day_entries` when opened with the Racing sport selected.
- After the user applies filters, the app should query Supabase with those
  filter parameters instead of downloading all historical rows.

Six-month catch-up command:

- To repair the missing historical coverage, run the broad local fetch and
  backfill for the six-month window. From 2026-06-20 this is
  `2025-12-20` through `2026-06-19`; using the configured collection start
  `2025-12-15` is acceptable and gives a few extra days.
- Fetch source fixtures:
  `npm --workspace @feeling-gamba/ingestion run fetch:pilot-date -- --from=2025-12-15 --to=2026-06-19 --all-domestic`
- Upsert the same window to Supabase:
  `npm --workspace @feeling-gamba/ingestion run backfill:race-fixtures -- --from=2025-12-15 --to=2026-06-19 --all-domestic --require-supabase`
- Reconcile prediction outcomes after the backfill:
  `npm --workspace @feeling-gamba/ingestion run reconcile:predictions -- --from=2025-12-15 --to=2026-06-19 --require-supabase`

### `backfill-ufc-kaggle`

Purpose:

- Import the first five-year UFC historical baseline.
- Use the Vali Hameed UFC master Kaggle dataset as the result source.
- Fill result-only prices from the Jerzy Szocik daily UFC betting odds dataset
  when there is an exact event-date plus unordered fighter-pair match.
- Rebuild UFC favourite price, other fighter price, and price-difference
  aggregate buckets for the UFC Insights sport toggle.
- Emit UFC price bucket rows at both 50c and 25c granularity, with exact and
  cumulative threshold-and-above rows for favourite price, other fighter price,
  and price difference.

Initial mode:

- Manual local worker:
  `npm --workspace @feeling-gamba/ingestion run backfill:ufc-kaggle -- --master-csv=/path/to/ufc-master.csv --odds-csv=/path/to/UFC_betting_odds.csv --require-supabase`
- Dry-run validation:
  `npm --workspace @feeling-gamba/ingestion run backfill:ufc-kaggle -- --master-csv=/path/to/ufc-master.csv --odds-csv=/path/to/UFC_betting_odds.csv --dry-run`
- Default date window is `2021-07-24` through `2026-07-24`.
- Operators can override the window with `--from=YYYY-MM-DD --to=YYYY-MM-DD`.

Expected writes:

- `ufc_fight_entries`
- `ufc_insight_aggregates`

Import rules:

- Convert Vali `RedOdds` and `BlueOdds` from American moneyline to decimal
  fixed-win prices.
- Keep Vali-priced rows as `price_match_status = 'master_priced'`.
- For rows missing one or both Vali odds, search daily odds by exact
  `event_date` plus unordered normalized fighter pair.
- Reduce duplicate daily odds rows by taking the latest row per `source +
  region`, then the median decimal price for each fighter.
- Store exact daily fills as `price_match_status = 'daily_exact'`.
- Leave unmatched rows as `price_match_status = 'result_only'`.
- Exclude result-only rows, equal-price fights, draws/no contests, and unknown
  winners from UFC favourite-return denominators.
- Do not use same-date word-order matches or +/- one-day date matches in
  Insights until a review workflow explicitly approves them.

Runtime app rule:

- The Historical Data tab should show a Racing/UFC sport toggle.
- The UFC view should read the latest 20 fights from `ufc_fight_entries` by
  default and query Supabase by event-date range when the user changes dates.
- Historical Data should also show a Model backtests view backed by
  `historical_multi_backtest_recommendations` and
  `historical_multi_backtest_legs`; the app displays all-time aggregate
  performance through `get_historical_multi_backtest_summary` rather than an
  individual multi history/date browser. Rebuild it with:
  `npm --workspace @feeling-gamba/ingestion run backfill:historical-multi-backtests -- --sport=all --require-supabase`.
  The rebuild must score each source date from rows strictly before that date.
- The Insights tab should show a Racing/UFC sport toggle.
- The UFC Insights view should read `ufc_insight_aggregates` and display
  favourite price, other fighter price, and price-difference breakdowns with
  50c/25c and Exact/+ controls. Current UFC prediction models continue reading
  only 50c exact aggregate rows.

### `refresh-nrl-results`

Purpose:

- Load completed NRL fixture results from official NRL public match-centre data.
- Store source-specific NRL teams, players, matches, and try-scorer events.
- Store player-match appearance rows from official rosters so try-scorer
  percentage insights have a real denominator.
- Provide settlement data for future NRL fixed-win, try-scorer, and same-game
  model history.

Initial mode:

- Manual local worker:
  `npm --workspace @feeling-gamba/ingestion run refresh:nrl-results -- --season=2026 --round=25 --require-supabase`
- Scheduled recent-result refresh:
  `.github/workflows/nrl-result-refresh.yml` runs
  `npm --workspace @feeling-gamba/ingestion run refresh:nrl-results-and-insights -- --require-supabase`
  daily after the usual weekend match window, discovers recently completed
  official rounds, refreshes those results, reconciles fixed-win snapshots,
  rebuilds same-game multi rows, and rebuilds app-facing NRL Insights.
  As of 2026-09-04, the discovery/import scripts ignore official NRL draw
  payloads whose selected season or selected round does not match the requested
  round, because the public endpoint can fall back to the current round for
  future round numbers.
- Upcoming fixture preload:
  `npm --workspace @feeling-gamba/ingestion run refresh:nrl-results -- --season=2026 --round=26 --include-fixtures --require-supabase`
- Dry-run validation:
  `npm --workspace @feeling-gamba/ingestion run refresh:nrl-results -- --season=2026 --round=25 --dry-run`
- Multi-round catch-up:
  `npm --workspace @feeling-gamba/ingestion run refresh:nrl-results -- --season=2026 --from-round=1 --to-round=25 --require-supabase`
- Scheduled dry-run validation:
  `npm --workspace @feeling-gamba/ingestion run refresh:nrl-results-and-insights -- --dry-run --lookback-days=10 --season=2026`

Source rules:

- Use official NRL `draw/data` for fixture rows and final scores.
- Use each fixture's `matchCentreUrl + "data"` route for stable official
  `matchId`. Completed fixtures also return timeline events and roster-backed
  player names.
- Send explicit browser-like `User-Agent`, `Accept`, and `Referer` headers;
  the direct JSON route returned HTTP `406` without them on 2026-08-25.
- Store official NRL rows with `source = 'official_nrl'`.
- Store upcoming fixture shells as `result_status = 'pending'`.
- Keep ESPN as a fallback/cross-check only unless official NRL becomes
  unavailable.

Expected writes:

- `nrl_teams`
- `nrl_players`
- `nrl_player_match_appearances`
- `nrl_matches`
- `nrl_try_scorers`

### `refresh-npc-results`

Purpose:

- Load NPC fixture and result rows from the official Provincial Rugby Opta
  widget feed.
- Store source-specific NPC teams and matches for TAB fixed-win snapshot
  matching and settlement.
- Provide official fixture shells for upcoming NPC prediction generation.

Initial mode:

- Manual local worker:
  `npm --workspace @feeling-gamba/ingestion run refresh:npc-results -- --season=2026 --include-fixtures --require-supabase`
- Scheduled post-match refresh:
  `.github/workflows/npc-result-refresh.yml` runs
  `npm --workspace @feeling-gamba/ingestion run refresh:npc-results-and-insights -- --require-supabase`
  daily after the usual match window. It refreshes official fixture/result
  rows, reconciles fixed-win snapshots, rebuilds app-facing NPC Insights, and
  regenerates current NPC predictions.
- Dry-run validation:
  `npm --workspace @feeling-gamba/ingestion run refresh:npc-results -- --season=2026 --dry-run --include-fixtures`

Source rules:

- Use official Provincial Rugby's Opta Rugby Union `ru1` season feed with
  competition id `208`.
- Use Opta season `2027` for the app's 2026 NPC season; the importer defaults
  to `season + 1` and accepts `--opta-season=N` as an override.
- Store official NPC rows with `source = 'official_provincial_rugby'`.
- Store upcoming fixture shells as `result_status = 'pending'`.
- Skip placeholder TBC finals rows until the source assigns real teams.
- Treat drawn final scores as settled non-paying losses during fixed-win
  reconciliation.
- NPC insight rebuilds emit price-bucket rows at both `0.50` and `0.25`
  `bucket_size` values, matching the NRL app-facing breakdown toggle. Fixed-win
  price, other-team price, and non-negative price-difference rows also emit
  cumulative `*_plus` scopes for threshold-and-above analysis.

Expected writes:

- `npc_teams`
- `npc_matches`
- `npc_fixed_win_snapshot_results`
- `npc_insight_aggregates`
- `npc_single_predictions`

### `refresh-nrl-market-snapshots`

Purpose:

- Capture current NRL fixed-win prices from open `Match Betting`
  markets.
- Capture current NRL half-time/full-time same-team double prices from open
  TAB markets when the event exposes a half-time/full-time market.
- Store one canonical `nrl_market_snapshots` row per source event. Repeated
  pre-kickoff cron captures update that row instead of creating additional
  calibration selections.
- Best-effort match snapshots to existing official NRL match rows by home/away
  team names, nickname suffixes, and kickoff time.

Initial mode:

- Manual local worker:
  `npm --workspace @feeling-gamba/ingestion run refresh:nrl-market-snapshots -- --require-supabase`
- Dry-run validation:
  `npm --workspace @feeling-gamba/ingestion run refresh:nrl-market-snapshots -- --dry-run --event-count=8`
- Source checks:
  `npm --workspace @feeling-gamba/ingestion run refresh:nrl-market-snapshots -- --source=tab --dry-run`

Source rules:

- Query the retained market adapter with `category = RUGBY_LEAGUE` and
  `competitionSlug = nrl`.
- Use open `MATCH` events only.
- Refuse to store rows when the generated snapshot time is at or after the
  event's advertised start.
- Select the open market named `Match Betting`.
- Require non-suspended `HOME` and `AWAY` entrants with fractional odds.
- Convert fractional odds to decimal odds before storage.
- Mark a favourite only when one side has a strictly lower fixed-win price.

Expected writes:

- `nrl_market_snapshots`
- `nrl_half_time_full_time_snapshots`

Current limitation:

- The snapshot adapter can only attach `matched_nrl_match_id` when a matching
  official NRL row already exists.
- NRL try-scorer cash and true same-game cash remain blocked until enough
  source-backed player try-scorer price history or quoted SGM prices exist.
- Historical NRL HT/FT prices are not inferred; the HT/FT calibration history
  starts from successful pre-kickoff TAB captures.

### `validate-nrl-try-scorer-markets`

Purpose:

- Run a read-only TAB NRL market probe for exact `Anytime Try Scorer` markets.
- Confirm whether upcoming match events expose priced player try-scorer entrants
  before adding write ingestion.

Initial mode:

- Manual local validation:
  `npm --workspace @feeling-gamba/ingestion run validate:nrl-try-scorer-markets -- --event-count=10 --markets-first=500 --entrants-first=60 --sample-entrants=5`

Source rules:

- Query open NRL `MATCH` events through the retained TAB market adapter.
- Use `marketsConnection(first: 500)` or pagination; smaller pages can miss the
  exact `Anytime Try Scorer` market on full match payloads.
- Treat `Anytime Try Scorer` as the source-backed player try-scorer price market
  for the current Same Game percentage model.
- Do not write Supabase rows from this validation script.

2026-08-28 finding:

- The validation run found seven exact `Anytime Try Scorer` markets across 10
  open NRL payload events, with 238 priced player entrants.
- Production capture writes those entrants with
  `refresh-nrl-try-scorer-market-snapshots` before kickoff.
- The write worker must match TAB entrant names and team roles back to official
  `nrl_player_match_appearances` rows so Same Game settlement can use official
  scorer IDs.

### `refresh-nrl-try-scorer-market-snapshots`

Purpose:

- Capture current NRL `Anytime Try Scorer` player prices from open match
  markets.
- Store one `nrl_try_scorer_market_snapshots` row per event-market-player
  selection, updating the latest captured price for that selection.
- Match events to official NRL fixture shells and match player entrants to
  official NRL player-match appearances for same-game settlement.

Initial mode:

- Manual local worker:
  `npm --workspace @feeling-gamba/ingestion run refresh:nrl-try-scorer-market-snapshots -- --require-supabase`
- Dry-run validation:
  `npm --workspace @feeling-gamba/ingestion run refresh:nrl-try-scorer-market-snapshots -- --dry-run --event-count=10 --markets-first=500 --entrants-first=60`

Source rules:

- Query open NRL `MATCH` events through the retained TAB market adapter.
- Use `marketsConnection(first: 500)` by default because smaller pages can miss
  the exact `Match Betting` or player try-scorer market on TAB events with many
  prop markets.
- Refuse to store rows when the generated snapshot time is at or after the
  event's advertised start.
- Require the event to expose `Match Betting` so home/away teams can be matched
  to official NRL fixtures.
- Parse entrant labels formatted as `Player Name (Team Name)`.
- Use the entrant home/away role and parsed team name to match against
  `nrl_player_match_appearances`; unresolved player IDs are retained for audit
  but cannot settle same-game scorer outcomes.

Expected writes:

- `nrl_try_scorer_market_snapshots`

### `refresh-nrl-current-markets`

Purpose:

- Run the regular pre-match NRL market collection flow in one operator command.
- Capture fixed-win `Match Betting` snapshots and `Anytime Try Scorer` player
  price snapshots from the same open-event window.
- Capture half-time/full-time same-team double prices from the same open-event
  window when available.
- Reconcile fixed-win and half-time/full-time rows, rebuild same-game multi
  tracking rows, rebuild NRL Insights, and regenerate current NRL single
  predictions.

Initial mode:

- Scheduled GitHub Actions workflow:
  `.github/workflows/nrl-market-refresh.yml`
- Scheduled command:
  `npm --workspace @feeling-gamba/ingestion run refresh:nrl-current-markets -- --require-supabase`
- Manual fixture preload plus market capture:
  `npm --workspace @feeling-gamba/ingestion run refresh:nrl-current-markets -- --season=2026 --round=26 --require-supabase`
- Dry-run validation:
  `npm --workspace @feeling-gamba/ingestion run refresh:nrl-current-markets -- --dry-run --event-count=10`

Source rules:

- The recurring run scans open NRL market events and assumes official fixture
  shells/player appearances have already been loaded for the relevant round.
- The GitHub Actions schedule runs every 15 minutes during the usual NRL match
  window so current fixed-win and try-scorer prices are captured before
  advertised kickoff. As of 2026-08-31, the UTC window starts at `02:00` so
  early Sunday NZST kickoffs are not first seen exactly at advertised start.
- Passing `--season` plus `--round` or `--from-round` / `--to-round` preloads
  official fixture shells before market capture.
- The job runs fixed-win and half-time/full-time capture before try-scorer
  capture, then reconciles and rebuilds the same-game/insight/prediction read
  models.
- Recurring schedules are useful only while markets are open before kickoff; a
  match that closes before player prices are captured will remain
  `missing_price` in the same-game audit.

Expected writes:

- `nrl_market_snapshots`
- `nrl_half_time_full_time_snapshots`
- `nrl_try_scorer_market_snapshots`
- `nrl_fixed_win_snapshot_results`
- `nrl_half_time_full_time_results`
- `nrl_same_game_multi_results`
- `nrl_insight_aggregates`
- `nrl_single_predictions`

### `reconcile-nrl-fixed-win`

Purpose:

- Convert stored NRL fixed-win snapshots into explicit result/status
  rows.
- Match snapshots to official NRL result rows through `matched_nrl_match_id`.
- Store `$1` fixed-win returns for home, away, and favourite selections once a
  matched official result is settled.
- Preserve pending, unmatched, missing-result, draw, and non-standard statuses
  for auditability.

Initial mode:

- Manual local worker:
  `npm --workspace @feeling-gamba/ingestion run reconcile:nrl-fixed-win -- --require-supabase`
- Dry-run validation:
  `npm --workspace @feeling-gamba/ingestion run reconcile:nrl-fixed-win -- --dry-run --limit=200`

Source rules:

- Use `nrl_market_snapshots` as the price source of truth.
- Reconcile only one canonical fixed-win snapshot per source event, using the
  latest stored pre-kickoff capture when older repeated rows exist.
- Use official `nrl_matches` rows as the settlement source of truth.
- Do not infer settled outcomes for snapshots that are not attached to an
  official NRL match row.
- Keep pending and unresolved rows out of settled return denominators.

Expected writes:

- `nrl_fixed_win_snapshot_results`

### `reconcile-nrl-half-time-full-time`

Purpose:

- Convert stored NRL half-time/full-time snapshots into explicit result/status
  rows.
- Match snapshots to official NRL result rows through `matched_nrl_match_id`.
- Store `$1` returns for home/home, away/away, and the shorter-priced same-team
  favourite once a matched official result has source-backed halftime and final
  scores.

Initial mode:

- Manual local worker:
  `npm --workspace @feeling-gamba/ingestion run reconcile:nrl-half-time-full-time -- --require-supabase`
- Dry-run validation:
  `npm --workspace @feeling-gamba/ingestion run reconcile:nrl-half-time-full-time -- --dry-run --limit=200`

Source rules:

- Use `nrl_half_time_full_time_snapshots` as the price source of truth.
- Reconcile only one canonical snapshot per source event, using the latest
  stored pre-kickoff capture.
- Use official `nrl_matches.home_half_time_score`,
  `nrl_matches.away_half_time_score`, `home_score`, and `away_score` as the
  settlement source of truth.
- Treat halftime draws and fulltime draws as settled losses for the tracked
  same-team doubles.
- Treat cross-team outcomes, such as home leading at halftime and away winning
  fulltime, as settled losses for both same-team doubles.
- Keep pending and unresolved rows out of settled return denominators.

Expected writes:

- `nrl_half_time_full_time_results`

### `rebuild-nrl-insight-aggregates`

Purpose:

- Rebuild app-facing NRL Insights rows from stored fixed-win snapshot results,
  official NRL matches, player appearances, and try events.
- Store fixed-win single performance for favourites, home/away sides, price
  buckets, seasons, and rounds.
- Store try-scorer percentage rows from player-match appearances and official
  try events.
- Store try-scorer price-bucket rows from captured `Anytime Try Scorer` prices
  and official try-scorer settlement.
- Store same-game multi percentage rows from `nrl_same_game_multi_results` once
  player try-scorer price snapshots exist.
- Store half-time/full-time double rows from
  `nrl_half_time_full_time_results` for home, away, favourite, favourite at
  home, and favourite away.

Initial mode:

- Manual local worker:
  `npm --workspace @feeling-gamba/ingestion run rebuild:nrl-insight-aggregates -- --require-supabase`
- Dry-run validation:
  `npm --workspace @feeling-gamba/ingestion run rebuild:nrl-insight-aggregates -- --dry-run`

Source rules:

- Fixed-win cash metrics use reconciled current-market snapshot rows only.
- Half-time/full-time cash metrics use reconciled HT/FT snapshot rows only and
  cannot be backfilled before those prices are captured.
- Fixed-win aggregate denominators count one canonical source event, not every
  pre-kickoff cron snapshot. This keeps calibration aligned with one game as
  one fixed-win selection.
- Try-scorer percentages use official NRL appearance rows as the denominator
  and official try events as the numerator.
- Try-scorer overall/player/team rows remain percentage-only. Try-scorer
  price-bucket rows use source-backed player try-scorer prices and can populate
  $1 return metrics once settled.
- Fixed-win price-bucket rows use both home and away fixed-win selections, not
  team-specific rows.
- Fixed-win selected-team price, other-team price, price-difference, and
  try-scorer price bucket rows are emitted for both `0.50` and `0.25`
  `bucket_size` values. Existing settled data can be backfilled by rerunning
  this rebuild after the `bucket_size` migration is applied.
- Fixed-win selected-team price, other-team price, and price-difference rows
  are emitted as both exact buckets and cumulative `*_plus` buckets. Cumulative
  price-difference rows only use non-negative thresholds because signed exact
  rows remain the source for underdog gap analysis.
- Fixed-win team and same-game team scopes are no longer generated for the
  app-facing NRL Insights view.
- Same-game multi percentage uses the stored model
  `nrl_favourite_top2_try_scorers_same_game_percentage_v1`: pre-game favourite
  team fixed win plus the two shortest-priced favourite-team try scorers.
  Returns are estimated by multiplying the three fixed-leg prices and must not
  be labelled as true bookmaker same-game cash.
- Calibration note from 2026-08-29: Sea Eagles v Dragons on 2026-08-28 stored
  a `$4.445` estimated return, while the manually observed actual same-game
  return was `$3.39` per `$1`. Keep these observations as calibration evidence
  until a quoted same-game payout basis is captured.
- Pending, unmatched, and missing-result rows are counted for auditability but
  excluded from settled win-rate and return denominators.

Expected writes:

- `nrl_insight_aggregates`

Operational note:

- Settlement finding from 2026-09-05: one daily NRL/NPC result-refresh schedule
  was not enough to guarantee yesterday's evening matches were reconciled
  before the app was checked. NRL/NPC result workflows now mirror the racing
  catch-up pattern with four idempotent morning schedules. NRL runs at `30 18`,
  `30 20`, `30 22`, and `30 23` UTC; NPC runs at `45 18`, `45 20`, `45 22`,
  and `45 23` UTC. Each pass scans the same lookback/season source data and
  rewrites the derived read models, so a delayed source update or missed GitHub
  cron should be caught by the next run.

### `rebuild-nrl-same-game-multis`

Purpose:

- Build historical NRL same-game multi tracking rows for the favourite team
  plus the two shortest-priced favourite-team try scorers.
- Preserve one row per fixed-win favourite snapshot result, including
  `missing_price` rows while player try-scorer price snapshots are unavailable.
- Provide the source rows consumed by NRL Insights -> Multis -> Same Game %.

Initial mode:

- Manual local worker:
  `npm --workspace @feeling-gamba/ingestion run rebuild:nrl-same-game-multis -- --require-supabase`
- Dry-run validation:
  `npm --workspace @feeling-gamba/ingestion run rebuild:nrl-same-game-multis -- --dry-run`

Source rules:

- Fixed-win favourite prices come from reconciled
  `nrl_fixed_win_snapshot_results`.
- When both unmatched and later matched fixed-win rows exist for the same source
  event, prefer the matched row so stale unmatched rows do not duplicate the
  Same Game denominator.
- Try-scorer prices must come from source-backed
  `nrl_try_scorer_market_snapshots`.
- Official NRL try-scorer rows settle whether the two selected players scored.
- Until player try-scorer prices are captured, rows are written as
  `missing_price` and excluded from settled return denominators.

Expected writes:

- `nrl_same_game_multi_results`

### `generate-nrl-single-predictions`

Purpose:

- Generate persisted current NRL single prediction rows for the NRL Predictions
  branch.
- Rank current fixed-win favourites from `Match Betting` markets by
  official 2026 team win percentage.
- Rank likely try-scorer candidates by official 2026 player/team
  appearance-to-try percentage.

Initial mode:

- Manual local worker:
  `npm --workspace @feeling-gamba/ingestion run generate:nrl-single-predictions -- --require-supabase`
- Dry-run validation:
  `npm --workspace @feeling-gamba/ingestion run generate:nrl-single-predictions -- --dry-run`

Source rules:

- Fixed-win percentage predictions use current favourite prices and
  official NRL season-to-date team results.
- Try-scorer percentage predictions use official player/team aggregate rows and
  upcoming official match shells. They must be labelled as
  `historical_team_roster` until current official lineups are validated.
- Do not generate NRL cash-win predictions from historical fixed-win results
  until enough settled current-market snapshots exist.
- Do not generate NRL try-scorer cash predictions until source-backed player
  try-scorer prices are captured.

Expected writes:

- `nrl_single_predictions`

Current result:

- The first live write generated 64 NRL single prediction rows for the current
  source date: 16 fixed-win percentage singles and 48 try-scorer percentage
  singles.

### `fetch-current-promotions`

Purpose:

- Fetch current public racing promotions from TAB and Betcha.
- Page through all active public promotion results from each provider using the
  broad public promotions query, then filter the app-facing set to race-specific
  racing promotion signals.
- Match race-specific promotion URLs to current race cards.
- Expand race-range promotions, such as Races 1-2, to each covered race card.
- Derive current favourite, fixed-win price, starter count, MarketMover, and
  missing-price state.
- Attach historical starter-count, price-bucket, and cash-plus-bonus statistical
  signals for race-specific promotion cards.

Initial mode:

- Manual local worker:
  `npm --workspace @feeling-gamba/ingestion run fetch:current-promotions`.
- The manual worker loads `.env`/`.env.local`, writes local raw/app fixtures,
  and upserts the generated app-facing payload to Supabase
  `current_promotion_snapshots` when `EXPO_PUBLIC_SUPABASE_URL` plus
  `FEELING_GAMBA_SUPABASE_SECRET_KEY`, `SUPABASE_SECRET_KEY`, or
  `SUPABASE_SERVICE_ROLE_KEY` are configured. For hosted Edge Function secrets,
  prefer `FEELING_GAMBA_SUPABASE_SECRET_KEY` because `SUPABASE_*` names are
  reserved by Supabase.
- `EXPO_PUBLIC_SUPABASE_URL` should be the Supabase project URL origin, such as
  `https://example.supabase.co`; the worker normalizes copied REST URLs that
  include `/rest/v1`.
- Promos treats `current_promotion_snapshots` rows older than 15 minutes as
  stale. The app can call an optional backend refresh endpoint configured as
  `EXPO_PUBLIC_PROMOTION_REFRESH_URL`; that endpoint must run server-side with
  source access and Supabase service-role secrets, never from Expo.
- The first backend refresh endpoint is scaffolded as the
  `refresh-current-promotions` Supabase Edge Function under
  `supabase/functions/refresh-current-promotions`.
- `refresh-current-promotions` reuses the shared promotion generator, reads
  global, race-code, and country+race-code starter, price, distance-band, and
  track-condition signal rows from `insight_aggregates`, fetches fresh public
  TAB/Betcha promotion race-card data, then upserts
  `current_promotion_snapshots`.
- `supabase/config.toml` sets
  `[functions.refresh-current-promotions].verify_jwt = false` so the Expo app
  can call the refresh URL without user auth. The function still keeps Supabase
  secret keys server-side, skips source calls when the latest snapshot is under
  15 minutes old, and only honours `force: true` when
  `PROMOTION_REFRESH_ADMIN_TOKEN` is configured and sent as `x-refresh-token`.
- The worker should run at least daily for the Auckland source date, and more
  often during live race windows if source terms and rate limits allow.

### `fetch-current-predictions`

Purpose:

- Scan Betcha current race cards for all NZ/AUS/HK domestic-region meetings
  returned by the source independently of active promotions.
- Derive current favourite, fixed-win price, starter count, MarketMover, and
  missing-price state.
- Attach historical starter-count, price-bucket, distance-band,
  track-condition, other-starters average fixed-win price, cash, and
  cash-plus-bonus statistical signals from stored `insight_aggregates`.
- Rank bet-back candidates by country, discipline, and model, including
  `global_bucket_cash_blend_v1`, `global_bucket_cash_even_blend_v1`,
  `global_bucket_cash_price_only_v1`, and
  `global_bucket_cash_starter_only_v1`, and
  `global_other_starters_average_price_cash_v1`.
- Keep candidate rankings available in Predictions even when no public
  race-specific promotion URL matches current race cards.

Initial mode:

- Manual local worker:
  `npm --workspace @feeling-gamba/ingestion run fetch:current-predictions`.
- Immediate write run for today's race cards after the migration is applied:
  `npm --workspace @feeling-gamba/ingestion run fetch:current-predictions -- --require-supabase`.
- The manual worker loads `.env`/`.env.local`, writes local raw/app fixtures,
  and upserts the generated app-facing payload to Supabase
  `current_prediction_snapshots` when `EXPO_PUBLIC_SUPABASE_URL` plus
  `FEELING_GAMBA_SUPABASE_SECRET_KEY`, `SUPABASE_SECRET_KEY`, or
  `SUPABASE_SERVICE_ROLE_KEY` are configured.
- Predictions reads `current_prediction_snapshots` for the current Auckland
  source date. The app can call an optional backend refresh endpoint configured
  as `EXPO_PUBLIC_PREDICTION_REFRESH_URL`; that endpoint must run server-side
  with source access and Supabase service-role secrets, never from Expo.
- If the app's automatic stale-cache refresh fails while a same-day prediction
  snapshot is available, Predictions keeps rendering the cached snapshot and
  shows the refresh error as context instead of hiding the candidates.
- Prediction outcome reconciliation prefers stored runner/result rows, but can
  settle Betcha prediction rows from the race row's compact `resultsSummary`
  when post-event race-card responses omit entrants. This keeps final races with
  top-three summary data from being stranded as `missing_runner`; genuinely
  abandoned races with no result summary remain missing.
- The backend refresh endpoint is scaffolded as the
  `refresh-current-predictions` Supabase Edge Function under
  `supabase/functions/refresh-current-predictions`.
- `refresh-current-predictions` reads historical signal rows from stored
  `insight_aggregates`, fetches fresh public Betcha current race-card data,
  determines the first eligible advertised start in the all-domestic NZ/AUS/HK
  prediction coverage, and upserts `current_prediction_snapshots` only when the
  request was generated before that first race started.
- The same endpoint accepts a sport-scoped JSON body for app-triggered refreshes.
  `{ "sport": "racing" }` refreshes only racing current predictions and keeps
  any existing UFC snapshot payload, while `{ "sport": "ufc" }` refreshes only
  UFC insight aggregates/current Betcha fight-card markets, updates UFC multis
  in `current_prediction_snapshots`, and writes UFC multi recommendation rows
  plus UFC single prediction rows without rebuilding racing prediction
  aggregates. `{ "sport": "pfl" }` refreshes only PFL insight aggregates and
  current fixed-win MMA odds, then writes the PFL section of
  `current_prediction_snapshots` only after current fighter pairs match the
  reviewed PFL event allow-list.
- UFC current prediction payloads include per-model single candidates for the
  favourite price, other fighter price, and price-difference historical bucket
  models, plus 65%+, 75%+, and 85%+ threshold single models based on each fight's
  strongest qualifying UFC bucket signal. The separate
  `ufc_single_price_difference_win_percentage_75_plus_v1` model keeps only
  current favourites whose price-difference bucket signal is at least 75%.
  These singles are persisted to `ufc_single_predictions` so Prediction History
  can track $1 unit-stake results over time.
- UFC current prediction payloads include
  `ufc_multi_other_fighter_price_win_percentage_top6_v1` as a multi-only model.
  It reuses the other-fighter price bucket signal but caps stored
  recommendations at six legs; it does not write duplicate UFC single rows.
- PFL uses the same visible Singles/Multis -> Win % hierarchy and model tab
  shape as UFC. Current PFL prediction generation reads The Odds API current MMA
  H2H prices only when an odds event matches the reviewed PFL allow-list by
  event date and unordered fighter pair. PFL prediction history persistence
  remains reserved until PFL-specific tables/RPCs are added. Do not write PFL
  rows into UFC-specific history tables.
- PFL historical backfill must pass the source proof documented in
  `docs/integrations/pfl-data-sources.md` before migrations or importer code are
  added. As of 2026-08-26, Betcha can only be treated as a forward current-market
  snapshot candidate when PFL cards are open; it is not a historical PFL
  backfill source. A PFL backfill needs source-backed fixed-win prices joined to
  settled fight winners before `pfl_fight_entries` / `pfl_insight_aggregates`
  are created.
- The first PFL seed path creates `pfl_fight_entries` and
  `pfl_insight_aggregates` with
  `supabase/migrations/202608260001_pfl_historical_data_and_insights.sql`, then
  imports the source-backed PFL New York July 31, 2026 seed with:
  `npm --workspace @feeling-gamba/ingestion run backfill:pfl-seed -- --require-supabase`.
  The seed intentionally includes only the eight Bookmakers Review priced fights
  in PFL favourite-return insights; the ninth fight is stored as result-only
  audit data. As of 2026-09-07, the seed aggregate builder emits 50c/25c exact
  and cumulative threshold rows for favourite price, other fighter price, and
  price difference; current PFL prediction models continue reading only 50c
  exact aggregate rows.
  because no fixed-win price was captured from the indexed odds page.
- PFL current predictions must stay empty until current MMA odds match the
  reviewed PFL allow-list. The 2026-08-26 The Odds API current MMA proof
  returned prices for generic MMA fights but no organisation label and no
  matches against the reviewed PFL card/fighter allow-list, so those rows were
  not treated as PFL predictions.
- The scheduled GitHub Actions current-prediction workflow calls the endpoint
  by sport, currently racing and UFC. Add `{ "sport": "pfl" }` to that workflow
  after `ODDS_API_KEY` is configured in the deployed Edge Function environment,
  so slow source scans for one sport do not make the combined request hit the
  Supabase Edge request idle timeout.
- Racing current-card detail fetches use bounded concurrency when scanning
  domestic NZ/AUS/HK race cards so large mornings do not spend the whole Edge
  request on sequential Betcha race-card calls.
- After the selected sport's standard finalisation cutoff has passed,
  `refresh-current-predictions` returns the same-day cached pre-finalisation
  snapshot when one exists. It must not write a new snapshot, upsert
  `promotion_predictions`, or rebuild `prediction_aggregates` for that sport.
- If Betcha returns a racing meeting list but every race-card detail request
  fails, treat the run as a source failure and skip racing snapshot,
  prediction-row, and multi-row writes. This prevents an empty candidate payload
  from replacing the current usable prediction snapshot.
- Local historical racing collection records individual race-card detail
  failures in the generated fixture and keeps the rest of the date. It uses the
  current `BlackbookRaceEntrantInfo` race detail operation and adapts that
  source shape back to the stored race-card fixture shape. Rows whose race-card
  detail fails are stored without derived runner/result data so one empty
  source response does not block every other race from that date.
- The prediction refresh stores Betcha bet-back candidate predictions in
  `promotion_predictions`. The unique key is
  `(prediction_model, source, source_race_card_id)` so model variations can run
  in parallel on the same race card. Existing rows are replaced only when the
  prediction signature changes, such as favourite, fixed-win price, starter
  count, rank, model score, or signal changing.
- The racing refresh also writes `single_win_percentage_60_plus_v1` and
  `single_win_percentage_65_plus_v1` rows for every current favourite with a
  blended historical win score at or above the selected threshold. These are
  stored as single-runner prediction rows, not multi recommendations, so
  Prediction History can answer whether a flat `$1` stake on every threshold
  win-rate single is profitable over time.
- After storing pre-finalisation predictions, the prediction refresh rebuilds
  `prediction_aggregates` so the Predictions tab can show pending predictions
  before any races have settled.
- `refresh-race-days-and-insights` reconciles non-settled predictions after it
  writes weekly race data. It matches `source_race_card_id` to stored races and
  the predicted runner number to `runners` / `race_results`, then stores the
  outcome on `promotion_predictions`.
- No-race matches remain `pending` until at least 24 hours after advertised
  start so same-day predictions are not marked `race_not_found` before
  race-day ingestion catches up.
- Prediction return outcomes use the predicted fixed-win price and the same
  bonus-credit rule as Insights: 2nd earns `$1` for 5+ final starters, and 3rd
  earns `$1` for 8+ final starters.
- After reconciliation, the weekly refresh rebuilds model-scoped
  `prediction_aggregates` for the Predictions tab. The app reads these stored
  aggregates instead of calculating prediction performance from raw prediction
  rows.
- `supabase/config.toml` sets
  `[functions.refresh-current-predictions].verify_jwt = false` so the Expo app
  can call the refresh URL without user auth. The function still keeps Supabase
  secret keys server-side, skips source calls when the latest snapshot is under
  15 minutes old, and only honours `force: true` when
  `PREDICTION_REFRESH_ADMIN_TOKEN` or `PROMOTION_REFRESH_ADMIN_TOKEN` is
  configured and sent as `x-refresh-token`.
- The worker should run once each morning before the first expected eligible NZ
  or AU race. Manual/app-triggered refreshes are allowed, but the server-side
  first-race guard prevents late-day writes from polluting prediction
  performance.

Source order:

1. TAB GraphQL public `PromotionsList`.
2. Betcha GraphQL public `PromotionsList`.
3. TAB/Betcha race-card `node(id: "RacingRaceCard:<uuid>")` for race facts.
4. TAB/Betcha `racingDay` to expand race ranges from the same meeting.
5. Betcha `racingDay` and race-card `node` for daily bet-back candidate scans.

Parsing rules:

- Treat `rootCategoryGroup`, `/racing` URI, and racing keywords in description
  as promotion classification signals, but exclude generic account, signup,
  withdrawal, safer-betting, and clearly sports-only housekeeping entries from
  the app-facing racing promotion list.
- Request `pageInfo { hasNextPage endCursor }` from `PromotionsList` and keep
  fetching with `after` until `hasNextPage` is false.
- Store/count all active public promotions from each provider before filtering
  to racing promotions for the app view.
- Include lightweight summaries of all active public promotions in generated
  diagnostics and Supabase payloads, but the Promos page should display only
  race-specific promotion signals from `current_promotion_snapshots`.
- Record `sourceDate` using `Pacific/Auckland` and include Auckland refresh
  metadata so stale Supabase snapshots can be identified in the app.
- Deduplicate user-facing racing recommendations by normalized description and
  URI because providers can return the same broad offer under multiple IDs.
- Extract direct race-card UUIDs from `/racing/<track>/<uuid>` URLs.
- Extract race ranges from text like `Races 1-2`.
- Extract target runner numbers from text like `#4` where present.
- Use fixed-win prices only when the source returns numeric fixed-win decimals.
- If fixed-win decimals are missing, show a missing-price state and do not
  invent a favourite.
- Exclude favourites with missing final result positions from favourite outcome
  denominators so abandoned or unsettled races do not count as losses.
- For Betcha bet-back candidates, scan all NZ/AUS/HK domestic-region meetings
  returned by the source. The old pilot-track list remains useful for
  diagnostics and known alias handling, but it is not the prediction coverage
  boundary.
- Derive each candidate favourite from the current shortest fixed-win price.
- The current default prediction model ranks candidates by a blended historical
  cash-plus-bonus average: 65% favourite price bucket and 35% final
  starter-count bucket using global history.
- The global cash bucket blend ranks candidates with 65% favourite price-bucket
  cash average and 35% starter-count cash average, excluding bonus-credit value.
- The global cash 50/50 blend ranks candidates with 50% favourite price-bucket
  cash average and 50% starter-count cash average, excluding bonus-credit value.
- The global cash price-only variation ranks candidates with 100% favourite
  price-bucket cash average, excluding bonus-credit value.
- The global cash starter-count-only variation ranks candidates with 100% final
  starter-count cash average, excluding bonus-credit value.
- The other-starters average price variation ranks candidates with 100% of the
  matching bucket's cash average for the average fixed-win price of all other
  priced starters. Prices at `$70.00` or above are excluded from that average
  and counted separately so outlier handling is visible.
- Keep the metric implementation ready for `median_other_fixed_win_price` as a
  follow-up signal; do not treat the average as the final field-shape measure if
  one or two long-priced outsiders are distorting results.
- The country+discipline model ranks the same source-backed favourites using
  country+discipline buckets where available, with each bucket value shrunk
  toward the matching global bucket value before the same 65%/35% blend.
- The distance+condition model ranks the same favourites with a conservative
  country+discipline blend of 45% price bucket, 25% starter-count bucket, 20%
  distance-band bucket, and 10% track-condition bucket, each shrunk toward the
  matching broader bucket where available.
- The 65%+ win single model uses the win-percentage signal, not cash return:
  65% favourite price-bucket win rate and 35% starter-count win rate. It writes
  all priced favourites whose blended score is `>= 65` as separate single
  outcomes.
- Group candidate rankings by country and discipline, keeping at most five
  candidates per country/discipline group.
- Order each prediction variation by that variation's model-specific
  `cashAverageScore`. Cash-plus-bonus values can be retained for supporting
  context, but must not drive recommendations.
- Use the same `$1` bonus-credit rule as Insights: favourite win pays fixed-win
  cash return; favourite 2nd or 3rd earns one `$1` bonus face-value credit.
- Show candidate rankings as statistical signals, not instructions to bet.
- Recommendation labels are statistical signals only; do not produce stake
  sizing, bankroll guidance, or automated wagering actions.

Prototype status on 2026-06-15:

- Script path:
  `packages/ingestion/scripts/fetch-current-promotions.mjs`.
- Canonical output:
  `data/raw/promotions/current-racing-promotions-2026-06-15.json`.
- Former app fixture / development diagnostic:
  `apps/mobile/src/data/fixtures/currentRacingPromotions.json`.
- Live public promotions fetched: 3 racing promotions across TAB and Betcha.
- All active public promotion pages fetched: Betcha returned 10 promotions over
  1 page; TAB returned 10 promotions over 1 page.
- Race-specific promotions matched: 2.
- Matched current races: Whanganui Straight R1 and R2.
- Both matched sources returned starter counts but no numeric fixed-win decimals
  at fetch time, so the app shows price unavailable and starter-history signals.

Source check on 2026-06-16:

- TAB `PromotionsList` with `positions: [PROMOTIONS]`, `positions:
  [INDICATORS]`, both positions, desktop/mobile/no `availableOn`, and no
  position filter was checked for the expected Cambridge thoroughbred Wednesday
  promo.
- Omitting the `positions` filter exposed more public racing-related TAB items
  than the global promotions-page query, so `fetch-current-promotions` now uses
  the broader public promotions query before filtering.
- The expected Cambridge race-specific promo was not present in any checked
  unauthenticated TAB public promotions result.
- TAB's web bundle exposes authenticated/client promotion surfaces such as
  race-level `promotion(positions: [INDICATORS])`, `ClientPromotions`, and
  `PersonalisedPromotionsList`, but unauthenticated probes returned forbidden or
  unauthenticated errors. Treat those as future authenticated-source candidates,
  not current public MVP inputs.
- Current refreshed payload: 11 deduplicated racing-related public promotions
  across TAB and Betcha, including 2 race-specific promotion groups. The Promos
  page hides broad unmatched racing offers and keeps them as diagnostics only.
- Betcha bet-back candidate scan on the same refresh checked 1 configured
  pilot-track meeting, 12 Whanganui Straight races, and wrote 8 ranked
  candidates to the local diagnostic payload. Doomben is now included in the
  scan configuration and appears when Betcha returns a current Doomben meeting.

Source check on 2026-06-18:

- Refreshed current promotions using Auckland source date `2026-06-18`.
- Current payload now records `sourceTimeZone: Pacific/Auckland` and
  `generatedAtNz` alongside the UTC `generatedAt`.
- Public TAB/Betcha promotion refresh found 16 racing-related public promos, 5
  race-specific promotion groups, and 8 Betcha bet-back candidates.
- The Betcha Cambridge R1/R2 race-specific cards now return fixed-win
  favourites, confirming the earlier missing-price state was stale fixture data
  or prices not yet available at the earlier fetch time rather than a permanent
  source limitation.
- The Promos page shows a stale-cache warning when the Supabase promotion
  snapshot is older than the live-racing freshness target or its `sourceDate`
  differs from today's Auckland date. It does not fall back to bundled
  promotion JSON when Supabase configuration, cache rows, or cache reads are
  unavailable.

## Recurring Scheduling

Use scheduled invocations to keep Edge Functions current. Prefer GitHub Actions
for the first daily race-day catch-up so no database cron migration is needed;
Supabase Cron remains available for jobs that are safer to manage inside the
database later.

Proposed recurring jobs:

| Job | Schedule | Function | Notes |
| --- | --- | --- | --- |
| `discover-today-races` | `0 6 * * *` NZ time | `discover-races` | Creates today's race records early. |
| `discover-tomorrow-races` | `0 18 * * *` NZ time | `discover-races` | Pre-loads future race cards when available. |
| `refresh-race-discovery` | `0 * * * *` | `discover-races` | Captures late markets, changed fields, or added meetings. |
| `capture-market-snapshots` | `*/5 * * * *` | `capture-market-snapshots` | The function decides which races need snapshots. |
| `collect-results` | `*/10 * * * *` | `collect-results` | Runs during and after race windows. |
| `reconcile-race-day` | `30 21 * * *` and `0 6 * * *` NZ time | `reconcile-race-day` | Backfills failures and final results. |
| `refresh-race-days-and-insights` | active: daily GitHub Actions schedules `10 18 * * *`, `10 20 * * *`, and `10 22 * * *` UTC | `refresh-race-days-and-insights` | Refreshes the latest 4 completed Auckland source dates as one request per date/country/category slice, then runs separate aggregate and source-date-scoped reconciliation requests. Multiple idempotent morning schedules reduce stale pending prediction outcomes when GitHub cron is delayed or misses a run. |
| `refresh-current-promotions` | daily, for example `0 7 * * *` NZ time, plus optional manual/app-triggered stale refreshes | `refresh-current-promotions` | Refreshes current public racing promotion cache. Function skips unnecessary source calls when cache is fresher than 15 minutes. |
| `refresh-current-predictions` | active: daily GitHub Actions schedules `35 17 * * *` and `35 18 * * *` UTC; optional Supabase Cron backup `35 17,18 * * *` UTC | `refresh-current-predictions` | Captures the daily pre-finalisation prediction snapshot without waiting for an app open, writes racing model variants including the global cash blends, and refuses to write late refreshes after the selected sport's standard finalisation cutoff has passed. The scheduled workflow invokes racing and UFC as separate sport-scoped requests so one sport cannot consume the whole Edge timeout budget. App-triggered scoped UFC/PFL refreshes can refresh fight-card predictions independently before cutoff. Normalized prediction rows and tracked multi rows must be written before `current_prediction_snapshots` so Predictions and Prediction History share the same generated payload. |
| `send-prediction-finalised-notifications` | optional Supabase Cron every 5 minutes | `send-prediction-finalised-notifications` | Checks user-favourited prediction models for the current Auckland source date, confirms the selected model has active current predictions after its sport finalisation timestamp, creates idempotent notification events, and sends neutral Expo push notifications to stored user push tokens. Use `supabase/sql/schedule-prediction-finalised-notifications.sql` after creating the `prediction_notification_admin_token` Vault secret and matching `PREDICTION_NOTIFICATION_ADMIN_TOKEN` Edge Function secret. |
| `refresh-ufc-results` | active: daily GitHub Actions schedule `30 21 * * *` UTC | `refresh:ufc-results` and `reconcile:ufc-predictions` | Loads completed UFC fight-result rows from ESPN's public UFC scoreboard as result-only rows, then reconciles UFC multi recommendation outcomes against `ufc_fight_entries`. |
| `refresh-nrl-results` | active: GitHub Actions catch-up schedules `30 18 * * *`, `30 20 * * *`, `30 22 * * *`, and `30 23 * * *` UTC | `refresh:nrl-results-and-insights` | Loads completed NRL official fixture, match result, roster, and try-scorer rows for recently completed rounds, reconciles NRL fixed-win and HT/FT snapshots, rebuilds same-game rows and NRL Insights. Multiple idempotent runs reduce stale pending rows when GitHub cron is delayed or the official source settles late. |
| `refresh-npc-results` | active: GitHub Actions catch-up schedules `45 18 * * *`, `45 20 * * *`, `45 22 * * *`, and `45 23 * * *` UTC | `refresh:npc-results-and-insights` | Loads official Provincial Rugby/Opta NPC fixture, result, player appearance, and try-scorer rows, rematches/reconciles fixed-win and HT/FT snapshots, rebuilds same-game rows and NPC Insights, and regenerates NPC single predictions. Multiple idempotent runs reduce stale pending rows when GitHub cron is delayed or the official source settles late. |
| `refresh-nrl-current-markets` | active: GitHub Actions `*/15 2-11 * * 4,5,6,0` UTC during usual NRL match windows | `refresh:nrl-current-markets` | Captures open NRL fixed-win and anytime try-scorer prices before advertised kickoff, reconciles fixed-win snapshots, rebuilds same-game rows and NRL Insights, and regenerates NRL single predictions. |
| `refresh-npc-current-markets` | active: GitHub Actions `*/15 0-9 * * 4,5,6,0` UTC during usual NPC match windows | `refresh:npc-current-markets` | Captures open NPC fixed-win and anytime try-scorer prices before advertised kickoff, reconciles fixed-win snapshots, rebuilds same-game rows and NPC Insights, and regenerates NPC single predictions. |
| `refresh-nfl-current-markets` | active: GitHub Actions `*/30 0-4,16-23 * * 0,1,4,5` UTC during common NFL market windows | `refresh:nfl-current-markets` | Captures open NFL TAB Head To Head prices before advertised kickoff, reconciles fixed-win snapshots, and rebuilds NFL Insights. Optional manual inputs can preload nflverse fixture rows for a supplied season/week range. |
| `refresh-nfl-results` | active: GitHub Actions catch-up schedule `30 5,8,11 * * 1,2,5` UTC | `refresh:nfl-results-and-insights` | Loads recent nflverse NFL fixture/result rows, reconciles NFL fixed-win snapshots, and rebuilds fixed-win-only NFL Insights. |
| `refresh-tennis-current-markets` | active: GitHub Actions `*/30 * * * *` UTC | `refresh:tennis-current-markets -- --skip-results` | Captures open supported ATP/WTA singles TAB Match Betting prices, reconciles fixed-win snapshots against already refreshed Tennis result rows, and rebuilds Tennis Insights. |
| `refresh-tennis-results` | active: GitHub Actions `20 */3 * * *` UTC | `refresh:tennis-results-and-insights` | Refreshes The Odds API tournament scores, reconciles Tennis fixed-win snapshots, and rebuilds favourite-only Tennis Insights. |
| `refresh-nrl-market-snapshots` | called by `refresh-nrl-current-markets`; manual diagnostics remain available | `refresh:nrl-market-snapshots` | Captures open NRL `Match Betting` fixed-win prices into `nrl_market_snapshots`; requests 500 open TAB markets per event by default because high-market events can expose the match market late in the connection. |
| `validate-nrl-try-scorer-markets` | manual validation only | `validate:nrl-try-scorer-markets` | Read-only probe for TAB NRL `Anytime Try Scorer` markets and priced player entrants before adding write ingestion. |
| `refresh-nrl-try-scorer-market-snapshots` | called by `refresh-nrl-current-markets`; manual diagnostics remain available | `refresh:nrl-try-scorer-market-snapshots` | Captures current NRL `Anytime Try Scorer` player prices and matches them to official player appearances. |
| `refresh-npc-try-scorer-market-snapshots` | called by `refresh-npc-current-markets`; manual diagnostics remain available | `refresh:npc-try-scorer-market-snapshots` | Captures current NPC `Anytime Try Scorer` player prices, excludes non-player `Penalty Try` selections, and matches TAB entrants to official RU7 player appearances where there is a single safe same-team match. |
| `reconcile-nrl-fixed-win` | called by `refresh-nrl-current-markets`; manual diagnostics remain available | `reconcile:nrl-fixed-win` | Converts NRL fixed-win snapshots into explicit result/status rows once official NRL fixture rows are available. |
| `rebuild-nrl-same-game-multis` | called by `refresh-nrl-current-markets`; manual diagnostics remain available | `rebuild:nrl-same-game-multis` | Builds NRL favourite-team same-game multi result rows from fixed-win favourites plus source-backed top-two try-scorer prices. |
| `rebuild-npc-same-game-multis` | called by `refresh-npc-current-markets` and `refresh-npc-results-and-insights`; manual diagnostics remain available | `rebuild:npc-same-game-multis` | Builds NPC favourite-team same-game multi result rows from fixed-win favourites plus source-backed top-two try-scorer prices. |
| `rebuild-nrl-insight-aggregates` | called by `refresh-nrl-current-markets`; manual diagnostics remain available | `rebuild:nrl-insight-aggregates` | Rebuilds NRL fixed-win single, try-scorer percentage, and same-game percentage aggregate rows for the NRL Insights sport toggle. |
| `generate-nrl-single-predictions` | called by `refresh-nrl-current-markets`; manual diagnostics remain available | `generate:nrl-single-predictions` | Generates current NRL fixed-win percentage and try-scorer percentage single prediction rows for Predictions. |

Notification work parked on 2026-08-28:

- Implemented local notification schema, Expo token registration, model favourite UI, sender Edge Function, and Supabase Cron SQL.
- Created/updated `prediction_notification_admin_token` in Supabase Vault and set matching `PREDICTION_NOTIFICATION_ADMIN_TOKEN` as an Edge Function secret.
- Manual dry-run call to `send-prediction-finalised-notifications` returned `{"dryRun":true,"eventCount":0,"events":[],"sourceDate":"2026-08-28","targetDeliveryCount":0}`.
- Remaining deployment/testing: apply/deploy any unpushed code if needed, build a new native app because `expo-notifications` is a native dependency, sign in on device, enable `Notify when finalised`, confirm `user_push_tokens` and `user_favourite_prediction_models` rows, then observe the scheduled cron after a favourited model finalises.

Historical backfill should start as a manual run in bounded chunks. Add a
recurring schedule only after source terms, runtime, and parser reliability are
confirmed.

Operational check on 2026-10-13 NZ: latest observed overnight run
`38191371488` completed successfully on 12 October NZ and refreshed source
dates 8–11 October. Stored race-day entries stop at 11 October; all 162 single
predictions and both multi recommendations for 12 October remain pending.
Earlier data is not universally pending: 10 October has 274 settled race-day
entries and 171 settled single predictions; 11 October has 205 settled races,
five abandoned races, 104 settled singles and 24 missing-result singles.
No overnight run for 13 October NZ was present in the inspected run history.
Recovery needs a source refresh including 12 October followed by reconciliation;
successful older workflow runs do not establish current source-date coverage.

Recovered on 2026-10-13 NZ through manual workflow run
`38320520150` with `lookback_days=1`, writes enabled and no forced lock override.
The run succeeded; a subsequent database read confirmed 184 settled race-day
entries for 12 October, all 162 single predictions settled, and both multi
recommendations settled. Today's predictions remain pending as expected.
The existing scheduled catch-up windows are unchanged; GitHub scheduling delays
can still delay future completed-date imports.

The daily race-day refresh is deployed as `refresh-race-days-and-insights` and
scheduled through `.github/workflows/overnight-race-refresh.yml`. The workflow
calls the hosted Edge Function at `18:10`, `20:10`, and `22:10` UTC, which gives
the same completed Auckland-date window multiple idempotent morning catch-up
attempts in New Zealand. The scheduled run uses a 4-day completed Auckland-date
lookback, but it does not send that as one large Edge Function request. Instead,
it loops over each completed source date and calls the hosted function with
`from` and `to` set to that date. Each date is further sliced by country (`NZ`,
`AUS`, `HK`) and source category (`HORSE`, `HARNESS`, `GREYHOUND`). These
source-fetch chunks use `refreshRaceData: true`, `rebuildInsights: false`, and
`reconcileOutcomes: false`. After all source slices finish, the workflow
rebuilds insights locally in the GitHub runner with
`npm --workspace @feeling-gamba/ingestion run rebuild:insight-aggregates`,
then runs separate hosted requests for promotion-prediction outcome
reconciliation, multi-bet recommendation reconciliation, user race-bet
reconciliation, and prediction aggregate rebuild. Promotion-prediction and
multi-bet recommendation reconciliation use the same inclusive completed
source-date window passed to the hosted refresh request, so a daily settlement
run does not scan the full historical pending backlog. The workflow records
individual reconciliation failures and still attempts later independent
reconciliation phases before failing at the end, so a single-prediction timeout
does not leave tracked multis stale. UFC result loading and UFC
multi recommendation reconciliation are handled by the separate
`.github/workflows/ufc-result-refresh.yml` workflow so UFC source checks do not
depend on the racing overnight schedule. The split is required because the combined final
aggregate/reconcile request started hitting Supabase's 150 second request idle
timeout as the stored data set grew, and the all-history insight rebuild later
hit Supabase Edge's CPU limit even after paging memory use. The local insight
rebuild still pages through stored `race_day_entries` and accumulates aggregate
buckets incrementally, but runs outside the Edge worker CPU budget. The local
`refresh:race-days-and-insights` wrapper must use the same Supabase-backed
insight rebuild path, not the old fixture-backed `--insights-only` backfill, so
manual missed-date recovery does not fail on absent local fixture files. Manual
workflow dispatch can use a larger lookback, up to 14 completed Auckland dates,
for catch-up runs such as recovering data after the app only shows race days
through `2026-06-21`.

2026-08-28 operational note: GitHub Actions did not create the expected
scheduled overnight race refresh for the 2026-08-27 source date. A manual
workflow dispatch with `lookback_days=1` wrote the race data and rebuilt
insights, but the hosted prediction reconciliation request hit Supabase Edge's
150 second idle timeout before multi reconciliation. The local
`npm --workspace @feeling-gamba/ingestion run reconcile:predictions -- --require-supabase`
pass completed the pending settlement. Keep reconciliation split or date-scoped
before relying on the hosted all-pending reconciliation path for large backlogs.

The UFC result refresh is deployed as `.github/workflows/ufc-result-refresh.yml`.
It runs daily at `21:30` UTC, scans the latest 14 UTC scoreboard dates using
ESPN's public UFC scoreboard, upserts completed fights into
`ufc_fight_entries`, and then runs
`npm --workspace @feeling-gamba/ingestion run reconcile:ufc-predictions`.
Imported ESPN rows are settlement-only: they set `price_match_status` to
`result_only`, mark prices missing, and are excluded from UFC Insights. Manual
dispatch can increase the lookback to 30 days for catch-up runs or run dry mode
to verify source coverage without writing. As of `2026-09-21`, reconciliation
also applies a UFC-specific fighter alias map for known Betcha/ESPN naming
differences such as spacing and fighter nicknames.

The NRL result refresh is implemented as a manual local worker in
`packages/ingestion/scripts/refresh-nrl-results-from-official.mjs`. It requires
an explicit `--season` and either `--round` or `--from-round` / `--to-round`.
The first live dry run against 2026 round 25 parsed 8 completed matches, 16
teams, 304 players, and 80 try-scorer rows. As of the NRL Insights update, the
worker also writes `nrl_player_match_appearances` from official roster rows.
A 2026 round 26 `--include-fixtures` write loaded 8 pending fixture shells and
16 teams. Keep it manual until NRL model generation and operational scheduling
rules are implemented.
The first completed-season backfill for 2026 rounds 1-25 wrote 188 settled
matches, 7,143 player-match appearances, 520 players, 17 teams, and 1,570
try-scorer rows.

The NRL market snapshot refresh is implemented as a manual local worker in
`packages/ingestion/scripts/refresh-nrl-market-snapshots-from-tab.mjs`.
The initial two-source validation found TAB and Betcha returned the same
current NRL events and prices. Betcha was removed from the NRL path on
2026-08-25 to avoid duplicate current-market rows, and the app-facing Insights
and Predictions branches no longer expose source/provider labels. Keep the
snapshot worker manual until NRL fixed-win prediction selection and scheduling
rules are implemented.

The NRL fixed-win reconciler is implemented as a manual local worker in
`packages/ingestion/scripts/reconcile-nrl-fixed-win-snapshots.mjs`. The first
live Supabase write produced 32 status rows: 16 pending rows for the round 26
snapshots matched to official fixture shells, and 16 unmatched rows for the
earlier audit snapshot captured before fixture preload. No settled returns were
available yet because the loaded fixed-win markets were for upcoming fixtures.

The NRL insight aggregate rebuild is implemented as a manual local worker in
`packages/ingestion/scripts/rebuild-nrl-insight-aggregates.mjs`. It writes
`nrl_insight_aggregates` for fixed-win singles and try-scorer percentages.
Try-scorer percentage rows require `nrl_player_match_appearances`, so completed
rounds loaded before that table existed should be refreshed once after the
migration is applied. Try-scorer cash and same-game cash insights remain blocked
until source-backed player try-scorer prices or quoted SGM prices are
validated.
After the completed 2026 rounds 1-25 backfill, the rebuild wrote 1,135
aggregate rows: 46 fixed-win rows and 1,089 try-scorer percentage rows from
7,143 player appearances and 1,570 try events. The rebuild source read included
196 NRL matches because the database also contained 8 pending round 26 fixture
shells. The later NRL source simplification removed provider-specific aggregate
scopes from app-facing Insights.

If a current prediction snapshot exists but its tracked prediction rows were not
written, replay the saved payload with
`npm --workspace @feeling-gamba/ingestion run repair:prediction-snapshot -- --source-date=YYYY-MM-DD --require-supabase`.
The replay rewrites `promotion_predictions`, `multi_bet_recommendations`,
`ufc_multi_recommendations`, and `ufc_single_predictions`, reconciles outcomes
unless `--skip-reconcile` is passed, and rebuilds `prediction_aggregates`.

2026-10-15 NZ investigation: both 14 October racing capture runs
(`38474159604`, `38481937108`) returned HTTP 500 on the existing-signature
Supabase lookup with an HTTP/2 stream protocol error. The lookup constructed
one unbounded URL containing duplicate race-card IDs across prediction models.
No `promotion_predictions`, `multi_bet_recommendations`,
`current_prediction_snapshots`, or `current_promotion_snapshots` rows were stored
for 14 October. Snapshot persistence follows tracking writes, so this failure
left no saved payload to replay. Do not reconstruct these as genuine forward
predictions using later prices or outcomes.

The local repair deduplicates race IDs per source, limits signature queries to
40 IDs each, and pages results in stable ID order. Read errors still abort
tracking rather than assuming existing history is absent. Regression tests cover
duplicate model rows, bounded requests, pagination and failed reads; all 40
ingestion tests pass. The changed shared module needs Edge Function deployment
before hosted capture uses the repair.
If only one model's aggregate rows are missing, rebuild that model without
scanning every prediction model:
`npm --workspace @feeling-gamba/ingestion run rebuild:prediction-aggregates -- --prediction-model=single_win_percentage_65_plus_v1 --require-supabase`.
If historical single win-percentage rows need to be recovered from already
stored threshold multi legs, run
`npm --workspace @feeling-gamba/ingestion run backfill:single-win-percentage -- --threshold=60 --require-supabase`
or
`npm --workspace @feeling-gamba/ingestion run backfill:single-win-percentage -- --threshold=65 --require-supabase`
and then rebuild the same model-scoped aggregates. This backfill only recovers
the runners that were persisted as matching threshold multi legs, so it does not
reconstruct any uncaptured candidates beyond the multi-leg storage cap.
If historical UFC Singles -> Win % rows need to be recovered from already
stored UFC same-card multi legs, run
`npm --workspace @feeling-gamba/ingestion run backfill:ufc-singles-from-multis -- --require-supabase`.
The UFC backfill writes `ufc_single_predictions` rows keyed by the same UFC
percentage model, source date, card, and event as the stored multi leg; it skips
existing single rows unless `--replace-existing` is passed.
For UFC threshold single models, run
`npm --workspace @feeling-gamba/ingestion run backfill:ufc-singles-from-multis -- --threshold=65 --require-supabase`
or
`npm --workspace @feeling-gamba/ingestion run backfill:ufc-singles-from-multis -- --threshold=75 --require-supabase`.
For the stricter 85% threshold model, run
`npm --workspace @feeling-gamba/ingestion run backfill:ufc-singles-from-multis -- --threshold=85 --require-supabase`.
These threshold backfills write `ufc_single_win_percentage_65_plus_v1`,
`ufc_single_win_percentage_75_plus_v1`, or
`ufc_single_win_percentage_85_plus_v1` rows and keep the strongest qualifying
stored UFC multi-leg signal per model/source date/card/event.
For the price-difference-only 75%+ UFC single model, run
`npm --workspace @feeling-gamba/ingestion run backfill:ufc-singles-from-multis -- --price-difference-75-plus --require-supabase`.
That backfill reads only `ufc_multi_price_difference_win_percentage_v1` stored
legs and writes `ufc_single_price_difference_win_percentage_75_plus_v1`.

Deploy `refresh-race-days-and-insights` after merging changes to the slice
request body. If the workflow is updated before the Edge Function is redeployed,
the hosted function will ignore new `countries`, `categories`,
`refreshRaceData`, granular reconcile flags, and `reconcileOutcomes` fields and
can still time out on all-domestic requests or combined final phases.

The daily prediction refresh is deployed as `refresh-current-predictions` and
scheduled through `.github/workflows/current-prediction-refresh.yml`. The
workflow calls the hosted Edge Function at `17:35` and `18:35` UTC, which is
early morning in New Zealand, so current prediction snapshots are captured even
when nobody opens the app. Each scheduled run invokes the function once for
`sport: "racing"` and once for `sport: "ufc"` rather than sending one combined
refresh request. The second run is a backup and can replace the same Auckland
source-date racing snapshot before the first eligible race if prices or fields
changed. If both scheduled racing runs miss the pre-race window and no same-day
cached racing snapshot exists, the workflow fails instead of silently creating
late-day prediction data.

Supabase Edge Function limits are a practical constraint: request idle timeout
is 150 seconds, with a 150 second Free plan / 400 second Paid plan worker
wall-clock limit. Keep the scheduled window bounded and review logs before
expanding the lookback.

Required GitHub repository secrets for the overnight workflow:

- `SUPABASE_PROJECT_REF`
- `RACE_DAY_REFRESH_ADMIN_TOKEN`
- `FEELING_GAMBA_SUPABASE_SECRET_KEY` or `SUPABASE_SERVICE_ROLE_KEY` for the
  local GitHub Actions insight aggregate rebuild

The same `RACE_DAY_REFRESH_ADMIN_TOKEN` value must also be configured as a
Supabase Edge Function secret for `refresh-race-days-and-insights`.

Troubleshooting:

- If the workflow returns `401` with `Unauthorized refresh request.`, the
  `RACE_DAY_REFRESH_ADMIN_TOKEN` GitHub repository secret is missing or does not
  match the Supabase Edge Function secret of the same name.
- Set or rotate the Supabase-side value with
  `npx supabase secrets set RACE_DAY_REFRESH_ADMIN_TOKEN=<same-token> --project-ref <project-ref>`.
- If the workflow returns `504` with `IDLE_TIMEOUT` or `546` with
  `WORKER_RESOURCE_LIMIT`, reduce the manual `lookback_days` and confirm the
  latest `refresh-race-days-and-insights` Edge Function and
  `.github/workflows/overnight-race-refresh.yml` have both been deployed from
  the latest commit. The workflow chunks by date, country, source category, and
  final reconciliation task, and the insight rebuild should run in GitHub
  Actions rather than the hosted Edge Function.
- The workflow must fail on non-2xx HTTP responses. Each `curl` call writes the
  response to a file before `jq` formats it so pipe handling cannot hide HTTP
  failures.

Manual local refresh dry run:

```bash
npm --workspace @feeling-gamba/ingestion run refresh:race-days-and-insights -- --dry-run
```

Manual local refresh write:

```bash
npm --workspace @feeling-gamba/ingestion run refresh:race-days-and-insights -- --require-supabase
```

Manual prediction-only reconciliation:

```bash
npm --workspace @feeling-gamba/ingestion run reconcile:predictions -- --require-supabase
```

First live weekly-refresh catch-up on `2026-06-19`:

- Command:
  `npm --workspace @feeling-gamba/ingestion run refresh:race-days-and-insights -- --from=2026-06-16 --to=2026-06-18 --require-supabase`
- Source fetch wrote raw fixtures for `2026-06-16`, `2026-06-17`, and
  `2026-06-18`.
- Matched 32 meetings and 331 races across the refreshed window.
- Supabase full-window upsert run `591aa091-7fa8-45ee-bda1-f60bf43b4b5e`
  wrote 331 `race_day_entries`, 2,479 `race_results`, 2,556
  `odds_snapshots`, and 1,394 `race_dividends`.
- All-time insight rebuild run `36e2aa0c-438c-4dd9-9cef-249a7e9bea5a`
  rebuilt 878 `insight_aggregates` from `2025-12-15` through `2026-06-18`.
- Hosted dry-run on `2026-06-19` returned the expected 7-day Auckland window:
  `2026-06-12` through `2026-06-18`.
- Hosted one-day write on `2026-06-19` for `2026-06-18` succeeded:
  run `72a17af5-9158-4cda-8cc3-ae9fd341fcc2` refreshed 129
  `race_day_entries`; aggregate run `7bbb354c-dca2-4bfb-b564-51d0d4e2eb44`
  rebuilt 878 `insight_aggregates` from 4,140 `race_day_entries`.
- Previous Supabase Cron job: `refresh-race-days-and-insights-weekly`, schedule
  `0 7 * * 1`, called the hosted function with `lookbackDays: 7` and
  `rebuildInsights: true`. It was superseded by the daily GitHub Actions
  overnight workflow so prediction outcomes are not stuck pending for most of
  the week.

## Edge Function Deployment Notes

The Supabase CLI is not required for local Expo development, but it is needed to
deploy Edge Functions from this repo.

Install or run the CLI:

```bash
npx supabase --help
```

or install it as a local dev dependency:

```bash
npm install supabase --save-dev
```

Production deployment sequence:

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push
npx supabase secrets set FEELING_GAMBA_SUPABASE_SECRET_KEY=<rotated-secret-key>
npx supabase functions deploy refresh-current-promotions --no-verify-jwt --use-api
npx supabase functions deploy refresh-current-predictions --no-verify-jwt --use-api
```

`--no-verify-jwt` matches the checked-in function config for public app-triggered
refreshes. `--use-api` avoids needing a local Docker daemon for bundling.

After deploy, set the Expo public refresh URL:

```bash
EXPO_PUBLIC_PROMOTION_REFRESH_URL=https://<project-ref>.supabase.co/functions/v1/refresh-current-promotions
EXPO_PUBLIC_PREDICTION_REFRESH_URL=https://<project-ref>.supabase.co/functions/v1/refresh-current-predictions
```

Optionally apply `supabase/sql/schedule-refresh-current-predictions.sql` after
replacing the project ref and bearer token to add a Supabase Cron backup for the
same morning prediction refresh window.

The hosted Edge Function also supports Supabase's default secret-key environment
shape (`SUPABASE_SECRET_KEYS` or legacy `SUPABASE_SERVICE_ROLE_KEY`), but custom
secrets set through the CLI must not use the reserved `SUPABASE_` prefix. If a
secret is pasted into chat or logs, rotate it before setting the replacement
secret.

## Manual Historical Fixture

The local historical fixture command supports either a single date or a date
range.

Single date:

```bash
npm --workspace @feeling-gamba/ingestion run fetch:pilot-date -- --date=2025-12-15
```

Date range:

```bash
npm --workspace @feeling-gamba/ingestion run fetch:pilot-date -- --from=2025-12-16 --to=2025-12-31
```

Course filter:

```bash
npm --workspace @feeling-gamba/ingestion run fetch:pilot-date -- --date=2025-12-20 --tracks="Te Rapa"
```

Multiple course filters use comma-separated names or aliases:

```bash
npm --workspace @feeling-gamba/ingestion run fetch:pilot-date -- --from=2025-12-16 --to=2025-12-31 --tracks="Addington,Cambridge"
```

Output:

- `data/raw/betcha-graphql/pilot-tracks-2025-12-15.json`
- `data/raw/betcha-graphql/pilot-tracks-2025-12-16-to-2025-12-31.manifest.json`
- Daily range files such as
  `data/raw/betcha-graphql/pilot-tracks-2025-12-18.json`
- Filtered course files include the filter slug, for example
  `data/raw/betcha-graphql/pilot-tracks-cambridge-2025-12-18.json`
- Bundled Expo preview copy:
  `apps/mobile/src/data/fixtures/pilot-tracks-2025-12-15.json`

## Manual Supabase Fixture Backfill

After the race-data schema migration is applied, saved raw fixtures can be
loaded into Supabase without making source-network requests.

Dry run one date:

```bash
npm --workspace @feeling-gamba/ingestion run backfill:race-fixtures -- --date=2025-12-15 --dry-run
```

Write one date to Supabase:

```bash
npm --workspace @feeling-gamba/ingestion run backfill:race-fixtures -- --date=2025-12-15 --require-supabase
```

Write a bounded date range:

```bash
npm --workspace @feeling-gamba/ingestion run backfill:race-fixtures -- --from=2025-12-15 --to=2025-12-31 --require-supabase
```

Rules:

- Load `.env.local` and `.env` without printing secrets.
- Use `FEELING_GAMBA_SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, or
  `SUPABASE_SECRET_KEY`; do not use the public Expo key for writes.
- Upsert normalized `meetings`, `races`, `runners`, `odds_snapshots`,
  `race_results`, `race_market_state`, `race_day_entries`, and
  `insight_aggregates`.
- Delete and reinsert `race_dividends` for the target races during reruns
  because dividend combinations can be null and are source-derived rows.
- Insert `source_fetches`, `ingestion_runs`, and `insight_aggregate_runs` for
  auditability.

Verified sample run on `2026-06-18`:

- Command:
  `npm --workspace @feeling-gamba/ingestion run backfill:race-fixtures -- --date=2025-12-15 --require-supabase`
- Supabase ingestion run id: `b151ff50-295f-4421-a108-bafc8da145d4`.
- Rows written/upserted: 1 meeting, 12 races, 107 runners, 83 odds snapshots,
  83 race results, 60 race dividends, 12 race market states, 12
  `race_day_entries`, 28 `insight_aggregates`, and 1 `source_fetches` row.
- Read-back count check confirmed 12 `race_day_entries` for `2025-12-15` and
  28 `insight_aggregates`.

Verified full collected-range run on `2026-06-18`:

- Command:
  `npm --workspace @feeling-gamba/ingestion run backfill:race-fixtures -- --from=2025-12-15 --to=2026-06-15 --require-supabase`
- Supabase ingestion run id: `3c479fbe-69a9-4500-84c5-0434927f05e5`.
- Rows written/upserted: 385 meetings, 3,809 races, 36,680 runners, 31,238
  odds snapshots, 30,536 race results, 17,505 race dividends, 3,809 race market
  states, 3,809 `race_day_entries`, 756 `insight_aggregates`, and 183
  `source_fetches` rows.
- Read-back count check confirmed 3,809 `race_day_entries` for
  `2025-12-15` through `2026-06-15` and 756 `insight_aggregates`.
- Follow-up on `2026-06-18`: the first full backfill only inserted
  starter-count and price-bucket aggregate scopes because the aggregate-scope
  filter accidentally dropped rows without `starter_count`. The local script now
  keeps overall, country, course, race-code, starter-count, and price-bucket
  scopes, and supports
  `npm --workspace @feeling-gamba/ingestion run backfill:race-fixtures -- --from=2025-12-15 --to=2026-06-15 --insights-only --require-supabase`
  to upsert corrected `insight_aggregates` without rewriting race rows.

Observed for `2025-12-15` on 2026-06-15:

- TAB Form Guide returned no meetings for `2025-12-15`.
- Betcha GraphQL returned 20 source meetings for `regions: ["DOMESTIC"]`.
- Pilot-track alias filtering matched Addington greyhounds only.
- The fixture contains 12 Addington races, race-card runner rows, fixed-win
  prices, MarketMover flags, final result rows, dividends, active starter counts,
  derived `$1` fixed-win favourite return fields, bonus-bet credit fields, and
  aggregate favourite outcome summaries.
- Fixture aggregate: 12 favourite selections, 6 wins, 2 seconds, 1 third, `$12`
  total stake, `$9.24` total return, `-$2.76` profit/loss, and `0.77` average
  return per `$1` staked.
- Bonus-bet fixture aggregate: 3 bonus-bet credits for favourites finishing 2nd
  or 3rd, `$3.00` bonus face value, `$12.24` cash-plus-bonus face value,
  `$0.24` cash-plus-bonus net value, and `1.02` average cash-plus-bonus value
  per `$1` staked.
- Bonus-bet credit is tracked as face value and is not converted into
  withdrawable cash value.
- At that stage, the Expo preview mapped bundled December 2025 daily fixtures
  through `apps/mobile/src/data/collectedRaceDay.ts`; the current direction is
  to move runtime race-day data to Supabase read models.
- Other pilot tracks had no matched meeting on that date:
  Ellerslie, New Plymouth, Te Rapa, Alexandra Park, Doomben, Wingatui,
  Whanganui, and Cambridge.

Observed for `2025-12-16` to `2025-12-31` on 2026-06-15:

- Betcha GraphQL returned 381 source meetings.
- Pilot-track alias filtering matched 18 meetings and 184 races.
- Matched tracks:
  - Addington: 6 greyhound meetings, 70 races.
  - Cambridge: 4 meetings across greyhound and harness, 39 races.
  - Alexandra Park: 2 harness meetings, 22 races.
  - New Plymouth: 2 thoroughbred meetings, 15 races.
  - Whanganui: 1 greyhound meeting, 12 races.
  - Ellerslie: 1 thoroughbred meeting, 10 races.
  - Te Rapa: 1 thoroughbred meeting, 8 races.
  - Wingatui: 1 thoroughbred meeting, 8 races.
- No Doomben pilot comparison meetings matched in this range.
- Favourite aggregate for Dec 16-31:
  - 189 favourite selections, 85 wins, 29 seconds, 21 thirds.
  - `$189.00` staked, `$174.50` cash returned, `-$14.50` cash net.
  - `$50.00` bonus-bet credit, `$224.50` cash-plus-bonus face value,
    `$35.50` cash-plus-bonus net.
  - Cash average return: `0.923`; cash-plus-bonus average value: `1.188`.
- At that stage, the Expo preview bundled all local December daily fixtures from
  `apps/mobile/src/data/fixtures/pilot-tracks-2025-12-15.json` through
  `apps/mobile/src/data/fixtures/pilot-tracks-2025-12-31.json`.
- Full local December aggregate, Dec 15-31:
  - 201 favourite selections, 91 wins, 31 seconds, 22 thirds.
  - `$201.00` staked, `$183.74` cash returned, `-$17.26` cash net.
  - `$53.00` bonus-bet credit, `$236.74` cash-plus-bonus face value,
    `$35.74` cash-plus-bonus net.
  - Cash average return: `0.914`; cash-plus-bonus average value: `1.178`.

Observed for `2026-01-01` to `2026-01-31` on 2026-06-15:

- Ran `npm --workspace @feeling-gamba/ingestion run fetch:pilot-date -- --from=2026-01-01 --to=2026-01-31`.
- Output daily files:
  `data/raw/betcha-graphql/pilot-tracks-2026-01-01.json` through
  `data/raw/betcha-graphql/pilot-tracks-2026-01-31.json`.
- Output manifest:
  `data/raw/betcha-graphql/pilot-tracks-2026-01-01-to-2026-01-31.manifest.json`.
- Betcha GraphQL returned 782 source meetings.
- Pilot-track alias filtering matched 36 meetings and 357 races.
- Matched tracks:
  - Addington: 14 meetings across greyhound and harness, 158 races.
  - Whanganui: 6 meetings across greyhound and thoroughbred, 63 races.
  - Cambridge: 6 meetings across greyhound and harness, 54 races.
  - Ellerslie: 4 thoroughbred meetings, 33 races.
  - Te Rapa: 2 thoroughbred meetings, 17 races.
  - Alexandra Park: 2 harness meetings, 15 races.
  - Wingatui: 1 thoroughbred meeting, 9 races.
  - New Plymouth: 1 thoroughbred meeting, 8 races.
- No Doomben pilot comparison meetings matched in this range.
- Favourite aggregate for Jan 2026:
  - 372 favourite selections, 145 wins, 67 seconds, 50 thirds.
  - Win rate `38.98%`, 2nd rate `18.01%`, 3rd rate `13.44%`.
  - `$372.00` staked, `$318.18` cash returned, `-$53.82` cash net.
  - `$117.00` bonus-bet credit, `$0.315` bonus average per `$1` staked.
  - `$435.18` cash-plus-bonus face value, `$63.18` cash-plus-bonus net.
  - Cash average return: `0.855`; cash-plus-bonus average value: `1.170`.
- Discipline aggregates for Jan 2026:
  - Thoroughbred: 88 selections, 28 wins, `$78.70` cash returned from `$88.00`,
    `$26.00` bonus credit, cash average `0.894`, cash-plus-bonus average `1.190`.
  - Greyhound: 228 selections, 99 wins, `$198.83` cash returned from `$228.00`,
    `$74.00` bonus credit, cash average `0.872`, cash-plus-bonus average `1.197`.
  - Harness: 56 selections, 18 wins, `$40.65` cash returned from `$56.00`,
    `$17.00` bonus credit, cash average `0.726`, cash-plus-bonus average `1.029`.
- January was collected as a monthly chunk. Continue the year-to-date backfill in
  bounded month chunks before attempting one large Jan 1 to current-date run.
- The Expo preview later bundled Dec 2025 and Jan 2026 daily fixture copies via
  `apps/mobile/src/data/fixtures/localRaceFixtures.ts`. That remains useful for
  development tests, but new runtime data should be backfilled into Supabase
  instead of copied into the app bundle.

If Supabase Cron runs in UTC for the project, convert NZ schedules explicitly.
Prefer storing all race times as `timestamptz` and using `Pacific/Auckland` only
for human scheduling/reporting.

## Database Additions

The existing model is enough for race data, but ingestion will be easier with
small operational tables.

### `ingestion_runs`

One row per Edge Function invocation.

Suggested fields:

- `id uuid primary key`
- `function_name text not null`
- `triggered_by text` - `cron`, `manual`, `retry`
- `started_at timestamptz not null`
- `finished_at timestamptz`
- `success boolean`
- `summary jsonb`
- `error_message text`

### `ingestion_locks`

Lightweight lock to prevent overlapping jobs for the same date/source.

Suggested fields:

- `lock_key text primary key`
- `locked_at timestamptz not null`
- `expires_at timestamptz not null`
- `run_id uuid references ingestion_runs(id)`

Use short TTLs. If a function crashes, the next run can proceed after expiry.

### `race_market_state`

Optional derived table for fast app reads.

Suggested fields:

- `race_id uuid primary key references races(id)`
- `selected_snapshot_id uuid references odds_snapshots(id)`
- `favourite_runner_id uuid references runners(id)`
- `market_mover_runner_id uuid references runners(id)`
- `snapshot_at timestamptz`
- `source text not null`
- `updated_at timestamptz not null`

This table should be derived from `odds_snapshots`, not used as the source of truth.

### `race_day_entries`

Stored app-facing race-day read model.

Suggested fields:

- `race_id uuid primary key`
- `meeting_date date`
- `country text`
- `race_code text`
- `course_name text`
- `course_slug text`
- `race_number int`
- `advertised_start timestamptz`
- `declared_runner_count int`
- `starter_count int`
- favourite, MarketMover, winner, price, return, bonus-credit, and missing-data
  columns.

Use this table for the Race Days default latest-20-race read and filtered race-day
queries.

### `insight_aggregate_runs`

One row per insight derivation run. Store source date bounds, run summary,
success state, and error message.

### `insight_aggregates`

Stored app-facing aggregate read model for Insights and promotion signals.

Rules:

- Store scope-specific rows for overall, country, course, race code,
  country+race-code, starter-count, and price-bucket views.
- Starter-count and price-bucket rows should include country+race-code scoped
  variants for prediction model comparisons.
- The app may derive Insight country and track filter options from any stored
  aggregate rows carrying `country`, `course_name`, and `course_slug`; do not
  make filter metadata depend only on direct `country` or `course` scope rows.
- Scope filtering must only drop invalid starter-count rows with missing
  `starter_count`; overall, country, course, and race-code scopes do not carry a
  starter count and must still be stored.
- Include cash return, bonus-credit, cash-plus-bonus, denominators, and
  missing-data counts.
- Rebuild or upsert after `refresh-race-days-and-insights`, historical backfill,
  and reconciliation jobs change settled race data.
- Public app reads should use this table; source/raw normalized tables remain
  server-side.

## Idempotency Rules

- Upsert meetings by `(race_code, country, course_slug, meeting_date)`.
- Upsert races by `(meeting_id, race_number)`.
- Upsert runners by `(race_id, runner_number)`.
- Insert odds snapshots append-only, but de-dupe by
  `(race_id, runner_id, source, snapshot_at)` if retries reuse the same timestamp.
- Upsert final results by `(race_id, runner_id)`.
- Always write a `source_fetches` row for success and failure.

## Error Handling

- Record raw TAB/Form Guide/official-source responses in `source_fetches`.
- Treat schema errors as parser failures, not race failures.
- Retry failed race-card fetches on the next scheduled run.
- If TAB GraphQL fails for a race, keep Form Guide metadata and mark market state
  as missing rather than inventing favourite/MM.
- Alert manually if a target-track meeting has no successful discovery by 09:00 NZ.

## Security

- Keep TAB calls server-side only.
- Store Supabase service role key as an Edge Function secret.
- Use Row Level Security for app-facing tables; ingestion functions write through
  service role only.
- If invoking functions through Cron HTTP calls, store project URL and invocation
  token in Supabase Vault or project secrets.
- Review TAB terms before running broad or high-frequency automated jobs.

## Implementation Steps

1. Add Supabase CLI configuration and migrations.
2. Create the data model tables already outlined in `data-model.md`.
3. Add operational tables: `ingestion_runs`, `ingestion_locks`, and optionally
   `race_market_state`.
4. Implement source adapters in shared Edge Function code:
   - TAB GraphQL client
   - Betcha GraphQL client
   - TAB Form Guide parser
   - HRNZ parser
   - placeholder NZTR/GRNZ result adapters
5. Implement `discover-races`.
6. Implement `capture-market-snapshots`.
7. Implement `collect-results`.
8. Add Cron schedules.
9. Add historical backfill support from the initial collection start date
   through the current date for thoroughbred, harness, and greyhound results.
10. Add statistics derivation for favourite win, 2nd, and 3rd percentages,
    including starter-count breakdowns, and store the results in
    `insight_aggregates`.
11. Add the weekly `refresh-race-days-and-insights` job after manual missing-day
    ingestion is reliable.
12. Add fixtures and parser tests for Ellerslie 2026-05-23 and Cambridge harness
   2026-05-21.
13. Run one day in manual mode before enabling recurring schedules.
14. Run a small historical backfill sample before attempting full monthly chunks.

## Validation Plan

Planned checks:

- Unit tests for TAB GraphQL race-card parsing.
- Unit tests for TAB Form Guide race page parsing.
- Unit tests for favourite selection from fixed-win prices.
- Unit tests for `isMarketMover` mapping.
- Manual dry run for Ellerslie using 2026-05-23 race-card IDs.
- Manual dry run for Cambridge harness using 2026-05-21 result pages.
- Manual dry run for a small historical backfill window before full monthly
  chunks.
- Statistics checks for favourite win/2nd/3rd percentages and denominator counts.

Operational checks:

- Confirm each target track has a meeting row only when actually racing.
- Confirm every race has one selected pre-jump snapshot before deriving MVP stats.
- Confirm races with scratchings show different declared runner count and starter
  count where applicable.
- Confirm `source_fetches` has a row for every external request.
- Confirm races missing favourite or final result data are excluded from
  percentage denominators and counted separately.

## Sources

- Supabase scheduled Edge Functions: `https://supabase.com/docs/guides/functions/schedule-functions`
- Supabase Edge Functions: `https://supabase.com/docs/guides/functions`
- Supabase Cron: `https://supabase.com/docs/guides/cron`
- TAB GraphQL notes: `../integrations/tab-api.md`
- Betcha GraphQL notes: `../integrations/betcha-api.md`
- TAB Form Guide notes: `../integrations/tab-form-guide.md`
- Race ID discovery notes: `../integrations/race-id-discovery.md`

## Football price-gap experiment (2026-09-25)

Operational check on 2026-10-13 NZ: no stored forward forecasts had future
kickoffs. Latest trial run `38294356608` at 07:57 NZDT produced zero eligible
forecasts. UCL capture `38309136698` at 10:12 NZDT subsequently stored 18
snapshots, including nine matches within the next 24 hours, five meeting the
$2+ price-gap threshold. Those prices were older than one hour at the database
check, with no intervening trial run in the inspected history. UCL's market
wrapper generates legacy singles but does not invoke the shared forward trial
used by the app; only Nations League currently chains that trial after capture.
The other leagues' retained upcoming markets were outside the 24-hour window
or absent.

Implemented locally on 2026-10-13 NZ: all ten league market wrappers now invoke
the shared trial after fixed-win reconciliation and before aggregate rebuilds.
`--skip-predictions` skips it, and dry-run/write flags pass through without
unsupported batch-size flags. This avoids dependence on independent schedules
landing within the freshness window; freshness and prospective-only rules are
unchanged. Regression coverage checks ordering and flags across all ten wrappers;
all 38 ingestion tests pass. Publication remains pending.

A live run of the repaired UCL pipeline on 13 October NZ captured 18 current
markets, reconciled them and saved six forward cohort records for five upcoming
matches. The app-facing read confirmed one exact-cohort market forecast and five
cumulative-cohort forecasts with market and historical-rate probabilities.
The exact historical-rate and richer models still abstain for insufficient
history. No forecast timestamps were backdated.

Apply `202609250001_football_price_gap_trial.sql` before enabling
`.github/workflows/football-price-gap-trial.yml`. It runs at UTC minute 7 and 37
every hour, using existing league market snapshots and reconciled result tables
for EPL, UCL, La Liga, Bundesliga, Serie A, Ligue 1, MLS, Europa League, EFL Cup
and Nations League. Existing league capture/settlement jobs remain prerequisites;
the trial does not fetch bookmaker markets or fabricate missing history.

Manual read-only check:
`npm --workspace @feeling-gamba/ingestion run refresh:football-price-gap-trial -- --dry-run`.
Normal run uses `--require-supabase`. Both need configured Supabase read access
through the existing service key environment. Manual workflow dispatch defaults
to dry run. The job fails visibly on missing tables/source read errors; it does
not publish a partial-league model. Insert-ignore and a database guard preserve
forecasts during retries. Source corrections reconcile outcomes separately.

Disable the trial workflow to stop collection; retained history remains readable.
The forward job does not backfill past forecasts. Current football recommendations
now read its pending upcoming forecasts through the six shared model/cohort
variations. No additional job or schema change is required; locks and notifications
remain unavailable for these variations. Trial timing and model rules are in
statistics-plan.md.

### Historical football replay (2026-09-25 correction)

After `202609250002_football_price_gap_backtest.sql` and
`202609250003_football_backtest_scoped_replace.sql`, run
`npm --workspace @feeling-gamba/ingestion run backfill:football-price-gap-history -- --require-supabase`
to reconstruct history from existing reconciled results across all ten leagues.
`--dry-run` reads and computes without requiring the backtest schema or writing.
Read all sources successfully before atomically replacing the derived backtest;
never replace from a partial-league read. On 2026-09-27 the football workflow was
updated to run this rebuild after each successful forward refresh, sharing the
manual dispatch's dry-run flag. This closes the gap where settlement updated
forward history but the default Historical backtest remained stale. The workflow
change is included in the approved 2026-10-01 main-branch publication; subsequent
scheduled runs rebuild history. The recovery above already ran both commands
manually against live data.
Only captured pre-kickoff odds and consistent settled outcomes enter the replay;
no new bookmaker requests or invented historical odds are needed.

Live history was rebuilt again on 2026-09-29 at 01:57 UTC after the app's public
reads confirmed the last backtest build was still 2026-09-26 22:55 UTC. The replay
now includes 74 distinct qualifying matches, 15 from Nations League (nine overall
and one Nations League match also appear in the overlapping exact cohort).
Forward history remains separate with 17 distinct saved forecasts: nine settled,
eight pending. The default exact historical-rate model still has zero scored
probabilities because its earlier cohort sample is too small; that does not mean
no matches were captured. The automatic historical rebuild is included in the
approved 2026-10-01 publication of the prepared workflow change.

## Opponent-price model rollout (2026-10-15)

The shared forward refresh and historical replay now also generate cohort
`opponent_3_50_plus` across all ten leagues when the opponent price is >= 3.50.
Historical replay no longer discards every sub-$2-gap match; it checks eligibility
against all three cohorts. No schedule, source or freshness changes are needed.
Apply `202610150001_football_opponent_price_model.sql` before publishing updated
runners. Then use the existing forward refresh and historical backfill commands
above (dry-run first); history uses only retained pre-kickoff prices. Current
forecasts still require fresh prices within 24 hours of kickoff and cannot be
backdated. Local implementation and migration validation are complete. The live migration
was applied successfully on 2026-10-15 after a transient pooler authentication
timeout. Data refresh and publication remain outstanding for this change.

## Home and blend trial activation (2026-10-15)

Apply `202610150002_football_home_and_blend_trials.sql` before publishing the
updated generator. Existing per-league capture-linked refreshes and the shared
football workflow generate an additional home-only cohort with the unchanged
one-hour freshness/24-hour kickoff window. Blend uses frozen opponent-price
components and needs no extra generator, job or model training. The normal
backfill also reconstructs home-only history, separately from forward forecasts.
Validation includes all existing SQL suites plus home eligibility, component
immutability, null-aware blend scoring, matched return denominators and anon reads.

Migration `202610150002` was applied to the linked database on 2026-10-15.
The live history rebuild saved 105 home-only rows; blend summaries scored 36
of 156 opponent-price rows. The initial forward refresh found zero eligible
fresh upcoming matches. Code publication to `main` enables continued scheduled
collection; no timestamps or prices were invented to seed the trials.

## Sports source resilience update — 2026-10-20 NZ

Sports market adapters share bounded GraphQL response handling: three attempts,
20 seconds per attempt, retrying empty/invalid JSON, transient transport failures
and HTTP 408/425/429/5xx. Access rejection (401/403), schema errors and missing data
objects fail immediately; valid empty markets remain successful. Diagnostics
record HTTP metadata and body size, never treating missing bodies as empty lists.
Fixed-win queries use the live-validated `SportsMarketSnapshot` operation name;
see TAB API notes for the recurring upstream operation-name dependency and its
limitations. Schedules and freshness eligibility remain unchanged. EFL Cup result
reads use TheSportsDB public key `123` after key `3` was permanently disabled.

## Shadow model trial operations

Apply `202611240001_model_shadow_forecasts.sql` before enabling
[Model Shadow Trials](../../.github/workflows/model-shadow-trials.yml). Two
independent GitHub Actions jobs run at UTC minute 11 and 41. They read existing
league market/result tables and settled racing predictions from Supabase. The
racing job uses the canonical Race Days start for final time validation. These
jobs make no additional TAB or Betcha requests. Manual dispatch defaults to
read-only. The summary is available in the Actions job output, with denominators
and paired model/baseline scores. Empty candidate windows succeed with zero new
rows. Source read, database and input errors fail visibly.

To replay an operational **dry run** with the service-role environment set:

```sh
node packages/ingestion/scripts/refresh-model-shadow-trial.mjs football_draw_v1 --dry-run
node packages/ingestion/scripts/refresh-model-shadow-trial.mjs thoroughbred_favourite_v1 --dry-run
```

Remove `--dry-run` for a normal forward run. No historical forecasts are inserted.
Individual forecasts are inserted once and only settlement columns can change.
Disable the workflow to stop generating research records while retaining existing
history. See the [statistical specification](./statistics-plan.md#football-draw-and-thoroughbred-favourite-shadow-trials-2026-11-24).

Apply `202611240002_model_forecast_app_read.sql` before distributing the app
version with the new Predictions and Prediction History branches. Verify the
public RPC can read both models and the base table remains inaccessible to app
roles. The existing forecast jobs supply these views on their current schedule.
