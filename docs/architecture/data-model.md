# Supabase Data Model

## Cricket Big Bash pilot (2026-12-18 NZ)

`202612180001_cricket_bbl_pilot.sql` adds private `cricket_bbl_matches` and `cricket_bbl_tab_snapshots` tables. Fixtures use Cricket Australia match ID and season/match number, and retain unique TAB event and Cricsheet result IDs. Snapshots retain TAB market and entrant IDs, decimal prices and capture time. A partial unique index allows one first eligible market forecast per fixture. Fixture-locked writes keep retries and simultaneous captures consistent. A corrected fixture schedule flags the match for review and removes it from upcoming forecasts and scoring.

Service-role RPCs `capture_cricket_bbl` and `settle_cricket_bbl` handle writes. Result revisions update separately from frozen forecast inputs. Public `get_cricket_bbl_pilot` returns full-scope metrics and a 20-row page, with history dates and cutoffs in Pacific/Auckland. Verified team winners score and contribute returns in the pilot. Ties, no results and unresolved outcomes retain their official state.

## Context

The database should normalize racing entities while preserving raw source details. Source data will be incomplete or inconsistent across TAB GraphQL, TAB Form Guide, HRNZ, and future sources.

As of `2026-06-18`, race-day browsing and Insights should use Supabase as the
runtime source of truth. Local JSON fixtures may seed development backfills and
parser tests, but the app should not depend on bundled race fixtures once the
Supabase read models are populated.

As of `2026-06-21`, Google-authenticated user identity is in scope. The first
user-owned tables are implemented in
`supabase/migrations/202606210001_user_profiles_and_favourite_tracks.sql` and
`supabase/migrations/202606210003_user_race_bets.sql`, with bookmaker-specific
tracking added by `supabase/migrations/202606210004_user_race_bet_bookmaker.sql`.
As of `2026-07-17`, signed-in users can lock one current win-percentage multi
recommendation per source date/model, implemented in
`supabase/migrations/202607170004_user_locked_multi_recommendations.sql`.
As of `2026-08-27`, all current prediction branches use a standard
finalisation cutoff of 15 minutes before the selected sport's first relevant
race, fight, or match starts. Generic current prediction view locks are stored
in `supabase/migrations/202608270002_user_locked_current_predictions.sql`.
Model-finalised mobile notifications are stored in
`supabase/migrations/202608270003_prediction_notifications.sql`: users can
favourite an exact prediction hierarchy branch and receive one Expo push
notification after that model finalises with active current predictions.
As of `2026-08-05`, racing percentage multi locks moved away from a fixed
10:00am NZ time cutoff.
As of `2026-08-26`, `single_win_percentage_60_plus_v1` and
`single_win_percentage_65_plus_v1` are additional single-runner
`prediction_model` values stored in `promotion_predictions`. They track each
current favourite whose blended historical win score is at least the selected
threshold as a separate notional `$1` single and do not require a new table.
As of `2026-07-24`, `multi_win_percentage_60_plus_v1` and
`multi_place_percentage_v1` are additional multi-only `prediction_model`
values for tracked percentage multis; they use the existing multi
recommendation tables. `multi_place_percentage_v1` adds an RPC migration for
place-hit rank filtering, but does not require a new table.
As of `2026-07-24`, UFC historical support is implemented as a separate
sport-specific read path in
`supabase/migrations/202607240002_ufc_historical_data_and_insights.sql`. The
first UFC importer combines the Vali Hameed UFC master Kaggle dataset with exact
date+fighter-pair matches from the Jerzy Szocik daily odds dataset. UFC rows do
not use racing `meetings`, `races`, `runners`, starter-count, country, track, or
discipline fields.
As of `2026-07-24`, current UFC percentage multi predictions use separate UFC
recommendation and lock tables in
`supabase/migrations/202607240003_ufc_prediction_multis.sql`, because the
racing multi tables depend on race-card fields and a first-eligible-race
prediction lock rule.
As of `2026-08-25`, NRL settlement support starts with sport-specific source
tables in `supabase/migrations/202608250001_nrl_settlement_data.sql`. Official
NRL match, team, player, and try-scorer rows are stored separately from racing
and UFC because the source identity model and scoring events do not fit the
race/runner shape. Current-market fixed-win snapshot capture writes current
`Match Betting` prices to `nrl_market_snapshots`, and
`supabase/migrations/202608250002_nrl_fixed_win_snapshot_results.sql` adds
fixed-win snapshot result/status rows for settled return tracking.
`supabase/migrations/202608250003_nrl_insight_aggregates.sql` adds NRL player
match appearances plus `nrl_insight_aggregates`, so Insights can show
fixed-win single aggregates and official try-scorer percentage aggregates.
As of `2026-08-28`,
`supabase/migrations/202608280002_nrl_price_bucket_insights.sql` adds NRL
price-bucket aggregate fields so Insights can show fixed-win and anytime
try-scorer likelihood by 50c decimal price bucket without team-specific
breakdowns.
As of `2026-08-31`,
`supabase/migrations/202608310001_nrl_fixed_win_comparison_bucket_insights.sql`
adds NRL fixed-win comparison bucket scopes for the other team's fixed-win
price and the favourite-vs-other price difference.
As of `2026-09-04`,
`supabase/migrations/202609040001_team_sport_insight_bucket_size.sql` adds a
`bucket_size` column to NRL and NPC aggregate rows so app-facing price
breakdowns can be stored in both default 50c and optional 25c decimal buckets.
As of `2026-09-07`,
`supabase/migrations/202609070002_team_sport_plus_price_buckets.sql` extends
NRL, NPC, and UCL fixed-win aggregate scopes with cumulative price threshold
rows for selected-team price, other-team price, and non-negative price
difference. As of `2026-09-09`,
`supabase/migrations/202609090001_epl_pipeline.sql` creates EPL aggregate
tables with the same 50c/25c exact and cumulative bucket scope values from the
start.
As of `2026-09-04`,
`supabase/migrations/202609040002_team_sport_half_time_full_time_double.sql`
adds NRL/NPC halftime score fields plus separate
`*_half_time_full_time_snapshots` and `*_half_time_full_time_results` tables.
The HT/FT tables track one canonical TAB source-event row for the same-team
home/home and away/away double, derive the favourite from the shorter same-team
double price, and feed `half_time_full_time_double` aggregate rows for the same
selection groups used by fixed win: home, away, favourite, favourite at home,
and favourite away. Historical HT/FT prices are not inferred; calibration starts
from captured pre-kickoff market rows.
As of `2026-09-07`, UEFA Champions League support uses the same narrow
sport-specific pattern with `ucl_*` tables in
`supabase/migrations/202609070001_ucl_pipeline.sql`. TAB `Match Result`
snapshots store home, draw, and away prices, but app-facing fixed-win
calibration tracks home/away/favourite team selections plus derived underdog
aggregate rows. Drawn final scores are settled non-paying losses for those team
selections. Official UEFA fixture,
lineup, appearance, and goal-event rows are written only when they match a
captured TAB fixed-win snapshot; unpriced official-only history is not
backfilled.
As of `2026-09-09`, English Premier League support uses the same UCL-shaped
sport-specific pattern with `epl_*` tables in
`supabase/migrations/202609090001_epl_pipeline.sql`. TAB `Match Result`
snapshots store home, draw, and away prices. Premier League public fixture and
goal rows provide official settlement; player rows use official squad-roster
proxy appearances until a stable public match-lineup endpoint is validated.
Historical EPL calibration is not backfilled without matching TAB fixed-win
snapshots.
As of `2026-09-11`, Spanish La Liga support uses the same football pipeline
shape with `laliga_*` tables in
`supabase/migrations/202609110002_laliga_pipeline.sql`. TAB `Match Result`
snapshots store home, draw, and away prices, while the public La Liga service
provides fixture, score, team, and squad rows. Fixed-win and fixed-draw
calibration remains price-backed only: official La Liga rows are written for
settlement when they match captured TAB fixed-win snapshots, and official-only
history is not backfilled without stored prices. The scorer/same-game table
shape is present, but goalscorer settlement remains a source-confidence gap
until a stable per-match La Liga goal-event feed is validated.
As of `2026-09-23`, UEFA Nations League uses the additional-football table shape
under `nationsleague_*` via
`202609230001_nations_league_pipeline.sql`, with public-read RLS, service-role
writes, underdog aggregate selection support and the shared prediction-lock /
model-preference sport constraints extended. Official matches use `official_uefa`,
competition `2014` and UEFA's biennial ending-year season. Match scores represent
regulation time only. Nations League aggregates also feed All Football; current
singles read `nationsleague_single_predictions`. History remains a reserved
state matching EPL/UCL. Scorer and same-game tables are scaffolded only.

As of `2026-09-11`, German Bundesliga, Italian Serie A, French Ligue 1, and
MLS support use the same football pipeline shape with `bundesliga_*`,
`seriea_*`, `ligue1_*`, and `mls_*` tables in
`supabase/migrations/202609110003_bundesliga_pipeline.sql`,
`supabase/migrations/202609110004_seriea_pipeline.sql`,
`supabase/migrations/202609110005_ligue1_pipeline.sql`, and
`supabase/migrations/202609110006_mls_pipeline.sql`. As of `2026-09-16`,
UEFA Europa League and EFL Cup add the same table family in
`supabase/migrations/202609160001_europa_league_pipeline.sql` and
`supabase/migrations/202609160002_efl_cup_pipeline.sql`. Bundesliga, Serie A,
Ligue 1, MLS, and Europa League fixture/result rows are sourced from
FixtureDownload JSON while EFL Cup rows are sourced from TheSportsDB's public
league event endpoints. They retain canonical `official_bundesliga`,
`official_seriea`, `official_ligue1`, `fixture_download`,
`official_europa_league`, and `official_efl_cup` source values in Supabase. The
first slice is fixed-win and fixed-draw only: official
fixture/result rows are written by default only when they match captured TAB
`Match Result` prices, full-time draws are non-paying losses for
home/away/favourite/underdog fixed-win aggregate selections, and goalscorer/same-game rows
remain scaffolded until source-backed scorer events and TAB scorer market
mapping are validated. A matched fixed-win snapshot can remain
`missing_result` when the fixture feed has no final score for the matched row.
As of `2026-09-11`,
`supabase/migrations/202609110001_football_fixed_draw_insights.sql` allows UCL
and EPL aggregate tables to store `fixed_draw_single` rows. These rows use the
captured TAB `draw_fixed_win_price` from the same canonical Match Result
snapshot rows that feed fixed-win team selections, then settle as wins only
when the official final score is level. They are stored separately from
home/away/favourite/underdog fixed-win aggregate selections and are not backfilled from
official-only results without captured draw prices.
As of `2026-09-10`, Tennis support uses a fixed-win-only sport-specific pattern
with `tennis_*` tables in
`supabase/migrations/202609100001_tennis_fixed_win_pipeline.sql`. TAB
`Match Betting` snapshots store two player prices, while The Odds API
tournament event/scores endpoints provide settlement for supported ATP/WTA
singles competitions. The app groups those competitions under one Tennis
Insights sport and does not expose home/away, multis, or predictions for
Tennis. ITF, Challenger, WTA125, and doubles rows are excluded until a
source-backed settlement path is validated.
As of `2026-09-16`, NFL support uses a fixed-win-only sport-specific pattern
with `nfl_*` tables in
`supabase/migrations/202609150001_nfl_fixed_win_pipeline.sql`. TAB
`Head To Head` snapshots store two team prices from the
`AMERICAN_FOOTBALL` / `nfl` competition, while nflverse `nfldata` `games.csv`
provides fixture and final-score settlement. The app exposes NFL under an
American Football Insights group. Tied final scores are stored as `draw` outcome
rows and excluded from settled fixed-win return counts until TAB tied-game
settlement rules are source-validated. Touchdown/player-prop and same-game rows
remain out of scope until source-backed player-event settlement is validated.
As of `2026-09-12`,
`supabase/migrations/202609120001_sport_group_insight_aggregates.sql` adds
`sport_group_insight_aggregates` as an additive read model for the Insights
top-level sport views. It does not replace or rewrite league source tables.
The rebuild script combines compatible rows from league aggregate tables for
`football`, `rugby_league`, and `rugby_union` by summing counts, stakes, and
returns, then recalculating win percentage, average return, and ROI. League
drilldowns continue to read their existing `nrl_*`, `npc_*`, `ucl_*`, `epl_*`,
`laliga_*`, `bundesliga_*`, `seriea_*`, `ligue1_*`, `mls_*`,
`europaleague_*`, and `eflcup_*` tables.
As of `2026-08-26`, PFL has a UFC-shaped current prediction branch and the
first historical seed tables are defined in
`supabase/migrations/202608260001_pfl_historical_data_and_insights.sql`.
`pfl_fight_entries` and `pfl_insight_aggregates` mirror the UFC fixed-win
history/aggregate shape with PFL-specific table names and `pfl:*` aggregate
scope keys. PFL rows must not be written into `ufc_fight_entries`,
`ufc_insight_aggregates`, or UFC prediction tables because those tables and RPCs
are sport-specific and would pollute UFC statistics. Current PFL predictions
are stored only inside `current_prediction_snapshots` until PFL-specific
prediction tables/RPCs are added.
As of `2026-09-07`,
`supabase/migrations/202609070003_combat_sport_price_bucket_modes.sql` adds
`bucket_size` and cumulative `*_plus` scopes to UFC/PFL insight aggregates so
Insights can switch between 50c/25c and exact/threshold-and-above views while
current prediction models continue to consume 50c exact rows.

The design should support:

- Google-authenticated app users.
- Daily ingestion.
- Multiple racing codes.
- Multiple sports through sport-specific historical read models where the
  source shape does not fit racing meetings/runners.
- Multiple source IDs for the same race.
- Odds snapshots over time.
- Final results and dividends.
- Source-backed promotion signals.
- Parser/debug auditability.
- User-owned favourite tracks and personal race-performance logs behind
  row-level security.

The initial Supabase race-data migration is
`supabase/migrations/202606180002_race_data_and_insight_read_models.sql`.
It creates server-side normalized race tables plus two public app-facing read
models: `race_day_entries` and `insight_aggregates`.

## Proposed Tables

### Supabase Auth Users

Supabase Auth owns the canonical user identity in `auth.users`.

Rules:

- Google is the first configured provider.
- Expo uses Supabase PKCE OAuth with the app redirect scheme
  `feelinggamba://auth/callback`.
- User-owned application tables should reference `auth.users(id)` and enforce
  `auth.uid() = user_id` through RLS.

### `profiles`

Implemented user profile table, one row per authenticated user.

Suggested fields:

- `id uuid primary key references auth.users(id) on delete cascade`
- `email text`
- `display_name text`
- `avatar_url text`
- `created_at timestamptz`
- `updated_at timestamptz`

Rules:

- A profile row is created automatically when Supabase Auth inserts a new user.
- A user can read and update only their own profile.
- Profile data should not be required for public race, insight, or promotion
  reads.

### `user_favourite_tracks`

Implemented user-owned favourite course list.

Suggested fields:

- `id uuid primary key`
- `user_id uuid references auth.users(id) on delete cascade`
- `country text`
- `race_code text`
- `course_slug text`
- `course_name text`
- `created_at timestamptz`

Suggested unique key:

- `(user_id, country, race_code, course_slug)`

Rules:

- A user can read/write only their own favourites.
- Favourites should filter or shortcut existing Supabase race and insight read
  models; they should not duplicate public race rows.
- RLS policies allow authenticated users to select, insert, update, and delete
  only rows where `auth.uid() = user_id`.

### `user_race_bets`

Implemented manual personal race log. This is a user-entered performance record,
not an automated wagering action.

Key fields:

- `id uuid primary key`
- `user_id uuid references auth.users(id) on delete cascade`
- `bookmaker text` - `tab` or `betcha`
- `source text`
- `source_race_card_id text`
- `source_date date`
- `race_code text`
- `country text`
- `course_name text`
- `course_slug text`
- `race_number int`
- `race_name text`
- `selected_runner_number int`
- `selected_runner_name text`
- `selected_fixed_win_price numeric`
- `selected_starter_count int`
- `outcome_status text`
- `outcome_race_id uuid references races(id) on delete set null`
- `outcome_runner_id uuid references runners(id) on delete set null`
- `outcome_result_position int`
- `outcome_starter_count int`
- `outcome_win_return numeric`
- `outcome_bonus_credit numeric`
- `outcome_total_value_with_bonus_credit numeric`
- `raw jsonb`
- `recorded_at timestamptz`
- `created_at timestamptz`
- `updated_at timestamptz`

Unique key:

- `(user_id, bookmaker, source, source_race_card_id)`

Rules:

- A user can read/write only their own bet log rows.
- Promos can create or update one logged record for a visible race-card signal;
  repeated taps update the existing record for the selected bookmaker rather
  than duplicating it.
- TAB and Betcha tracked bets are separate rows so the same race can be tracked
  once per bookmaker.
- Weekly race-day refresh reconciles pending rows by matching
  `source_race_card_id` to `races` and the selected runner number to
  `runners` / `race_results`.
- Settled personal performance calculations must exclude pending and missing
  outcomes from return denominators.
- Personal return metrics use `$1` unit-return calculations only. The table does
  not store real stake size.
- Do not add stake sizing, bankroll guidance, account scraping, or automated
  wagering.

### `user_balance_accounts`

Manual personal balance tracker account for signed-in users. This is a
user-entered ledger, not a betting recommendation, stake-sizing engine, or
bookmaker account integration.

Key fields:

- `id uuid primary key`
- `user_id uuid references auth.users(id) on delete cascade`
- `currency text not null default 'NZD'`
- `initial_balance numeric(12, 2)`
- `current_balance numeric(12, 2)`
- `opened_at timestamptz`
- `created_at timestamptz`
- `updated_at timestamptz`

Unique key:

- `(user_id)` so each signed-in user has one active manual balance account.

Rules:

- A user can read only their own balance account through RLS.
- Balance mutations should go through the `create_user_balance_account` and
  `add_user_balance_event` RPC functions so the current balance and event log
  remain consistent.
- Balances cannot be negative in the MVP.

### `user_balance_events`

Append-style manual balance history used to draw the Account balance line
graph.

Key fields:

- `id uuid primary key`
- `user_id uuid references auth.users(id) on delete cascade`
- `account_id uuid references user_balance_accounts(id) on delete cascade`
- `event_type text` - `initial`, `deposit`, `withdrawal`, or `manual_update`
- `amount numeric(12, 2)`
- `balance_delta numeric(12, 2)`
- `balance_after numeric(12, 2)`
- `note text`
- `occurred_at timestamptz`
- `created_at timestamptz`

Rules:

- A user can read only their own balance events through RLS.
- Deposit and withdrawal events store a positive `amount`; withdrawals store a
  negative `balance_delta`.
- Manual update events store the resulting `balance_after` and the implied
  `balance_delta`, so corrections are visible on the graph.
- Events are not linked to predictions, recommendations, or tracked promo bets
  for stake sizing.

### `user_locked_multi_recommendations`

Implemented owner-secured lock table for the signed-in user's current
percentage multi recommendation. This preserves the exact current
recommendation the user chose before the recommendation cache can refresh again.

Key fields:

- `id uuid primary key`
- `user_id uuid references auth.users(id) on delete cascade`
- `source text`
- `source_date date`
- `source_time_zone text`
- `prediction_model text`
- `recommendation_type text` - `neutral` or `positive`
- `locked_at timestamptz`
- `lock_cutoff_at timestamptz`
- `generated_at timestamptz`
- `generated_at_nz text`
- `leg_count int`
- `combined_fixed_win_price numeric`
- `average_score numeric`
- `legs jsonb`
- `raw jsonb`
- `created_at timestamptz`
- `updated_at timestamptz`

Unique key:

- `(user_id, source, source_date, prediction_model)`

Rules:

- A user can read, insert, and delete only their own locked multi rows through
  RLS.
- The app and insert RLS policy allow creating a lock only before the stored
  `lock_cutoff_at`, which is copied from the current racing prediction
  finalisation timestamp.
- The first lock for a user/source/source-date/model wins; later app refreshes
  should display the locked snapshot instead of replacing it with a newer live
  recommendation.
- The stored legs are the signed-in user's personal percentage-multi snapshot.
  Prediction History can read them through authenticated RPCs and derive
  outcomes from stored `races`, `runners`, and `race_results` rows so a user's
  locked multi can be counted separately from the later shared recommendation.
  Locks still do not store real stake size and do not enable automated
  wagering.

### `user_locked_current_predictions`

Owner-secured lock table for the signed-in user's selected current prediction
view. It is sport/model generic and complements the specialised percentage
multi lock tables that feed Prediction History.

Key fields:

- `id uuid primary key`
- `user_id uuid references auth.users(id) on delete cascade`
- `source_date date`
- `source_time_zone text`
- `prediction_sport text` - `racing`, `ufc`, `pfl`, `nrl`, or `npc`
- `prediction_format text` - `singles` or `multis`
- `prediction_type text` - `cash`, `win_percentage`, or `placing`
- `prediction_model text`
- `generated_at timestamptz`
- `generated_at_nz text`
- `locked_at timestamptz`
- `lock_cutoff_at timestamptz`
- `payload jsonb`
- `created_at timestamptz`

Unique key:

- `(user_id, source_date, prediction_sport, prediction_format,
  prediction_type, prediction_model)`

Rules:

- A user can read, insert, and delete only their own locked current prediction
  rows through RLS.
- Insert RLS allows a lock only when `now() < lock_cutoff_at`.
- The lock cutoff is the selected sport's standard finalisation timestamp: 15
  minutes before the first relevant race, fight, or match starts.
- The payload is the current visible prediction view at the time of locking and
  must remain a manual user-owned record only; it must not drive stake sizing,
  bankroll guidance, or automated wagering.

### `user_push_tokens`

Owner-secured Expo push tokens for signed-in mobile devices.

Key fields:

- `id uuid primary key`
- `user_id uuid references auth.users(id) on delete cascade`
- `expo_push_token text`
- `platform text`
- `device_id text`
- `enabled boolean`
- `last_seen_at timestamptz`
- `last_error text`
- `created_at timestamptz`
- `updated_at timestamptz`

Unique keys:

- `(expo_push_token)`
- `(user_id, expo_push_token)`

Rules:

- A user can read, insert, update, and delete only their own push-token rows
  through RLS.
- The Expo app should request notification permission only when a signed-in
  user enables model notifications, then upsert the current device token.
- The server-side notification worker may disable tokens after permanent Expo
  delivery errors such as `DeviceNotRegistered`.

### `user_favourite_prediction_models`

Owner-secured model notification preference keyed by the Predictions hierarchy.

Key fields:

- `id uuid primary key`
- `user_id uuid references auth.users(id) on delete cascade`
- `sport text` - `racing`, `ufc`, `pfl`, `nrl`, or `npc`
- `prediction_format text` - `singles` or `multis`
- `prediction_type text`
- `model_key text`
- `enabled boolean`
- `notify_on_finalised boolean`
- `created_at timestamptz`
- `updated_at timestamptz`

Unique key:

- `(user_id, sport, prediction_format, prediction_type, model_key)`

Rules:

- A user can read, insert, update, and delete only their own favourite model
  rows through RLS.
- The key must match the visible Predictions hierarchy exactly so future sports
  and model branches can be added without changing the preference shape.
- A favourite does not imply a bet or stake; it only opts the user into a
  neutral finalised-prediction alert.

### `prediction_notification_events`

Server-side idempotency ledger for model-finalised notification events.

Key fields:

- `id uuid primary key`
- `source_date date`
- `source_time_zone text`
- `sport text`
- `prediction_format text`
- `prediction_type text`
- `model_key text`
- `event_type text`
- `prediction_key text`
- `finalises_at timestamptz`
- `active_prediction_count int`
- `payload jsonb`
- `created_at timestamptz`

Unique key:

- `(event_type, source_date, sport, prediction_format, prediction_type,
  model_key, prediction_key)`

Rules:

- The Edge Function creates one event only after the selected sport/model has
  a finalisation timestamp at or before `now()` and at least one active current
  prediction.
- `prediction_key` is reserved for future card/match-level alerts; the MVP
  uses one event per model/source date.
- No public read policy is required; the service role owns event creation.

### `user_prediction_notifications`

Per-user delivery ledger for Expo push attempts.

Key fields:

- `id uuid primary key`
- `user_id uuid references auth.users(id) on delete cascade`
- `push_token_id uuid references user_push_tokens(id) on delete cascade`
- `event_id uuid references prediction_notification_events(id) on delete cascade`
- `status text` - `queued`, `sent`, `failed`, or `skipped`
- `expo_ticket_id text`
- `expo_receipt_status text`
- `error text`
- `sent_at timestamptz`
- `created_at timestamptz`
- `updated_at timestamptz`

Unique key:

- `(user_id, push_token_id, event_id)`

Rules:

- The unique key prevents duplicate sends when the notification cron retries.
- Users may read their own delivery rows; writes are server-side through the
  notification worker.
- Expo receipt follow-up can extend `expo_receipt_status` later without
  changing the preference/event schema.

### `meetings`

One row per track meeting.

Key fields:

- `id uuid primary key`
- `race_code text not null` - `horse`, `harness`, `greyhound`
- `course_name text not null`
- `course_slug text`
- `country text not null default 'NZ'`
- `region text`
- `meeting_date date not null`
- `source_primary text`
- `source_meeting_id text`
- `created_at timestamptz`
- `updated_at timestamptz`

Suggested unique key:

- `(race_code, country, course_slug, meeting_date)`

### `races`

One row per race.

Key fields:

- `id uuid primary key`
- `meeting_id uuid references meetings(id)`
- `race_number int not null`
- `race_name text`
- `advertised_start timestamptz`
- `status text`
- `distance_m int`
- `track_condition text`
- `declared_runner_count int` - field size before late scratchings where available
- `starter_count int` - final number of runners that started
- `scratched_count int`
- `source_race_id text`
- `source_form_id text`
- `source_race_card_id text`
- `created_at timestamptz`
- `updated_at timestamptz`

Suggested unique key:

- `(meeting_id, race_number)`

### `runners`

One row per runner in a race.

Key fields:

- `id uuid primary key`
- `race_id uuid references races(id)`
- `runner_number int`
- `runner_name text not null`
- `barrier text`
- `trainer_name text`
- `driver_or_jockey_name text`
- `scratched boolean default false`
- `source_runner_id text`
- `created_at timestamptz`
- `updated_at timestamptz`

Suggested unique key:

- `(race_id, runner_number)`

Runner count rules:

- `declared_runner_count` should come from source-level race metadata such as TAB Form Guide `NumberOfRunners` when available.
- `starter_count` should count non-scratched runners once final fields/results are known.
- `scratched_count` should count runners marked as scratched in the final field.
- For historical result pages that only list final participants, set `starter_count` from parsed result rows and leave `declared_runner_count` null unless a declared field source is available.

### `odds_snapshots`

Point-in-time pricing and market metadata.

Key fields:

- `id uuid primary key`
- `race_id uuid references races(id)`
- `runner_id uuid references runners(id)`
- `source text not null`
- `snapshot_at timestamptz not null`
- `win_price numeric`
- `place_price numeric`
- `is_favourite boolean`
- `is_market_mover boolean`
- `raw jsonb`

Notes:

- This table is the source of truth for market state over time.
- `is_market_mover` should only be populated when the source explicitly provides it.
- Current prediction models can derive field-shape signals from this table,
  including the average fixed-win price of non-favourite starters.

### `race_results`

Final runner-level outcomes.

Key fields:

- `id uuid primary key`
- `race_id uuid references races(id)`
- `runner_id uuid references runners(id)`
- `finish_position int`
- `finish_status text`
- `margin text`
- `result_time text`
- `win_dividend numeric`
- `place_dividend numeric`
- `tote_win_dividend numeric`
- `tote_place_dividend numeric`
- `raw jsonb`

Suggested unique key:

- `(race_id, runner_id)`

### `race_dividends`

Race-level exotic and pool dividends.

Key fields:

- `id uuid primary key`
- `race_id uuid references races(id)`
- `source text not null`
- `product text not null` - e.g. `quinella`, `trifecta`, `first4`, `double`
- `combination text`
- `amount numeric`
- `raw_text text`
- `raw jsonb`

### `source_fetches`

Audit table for every fetch attempt.

Key fields:

- `id uuid primary key`
- `source text not null`
- `url text`
- `method text`
- `request_key text`
- `status_code int`
- `fetched_at timestamptz not null`
- `parser_version text`
- `success boolean not null`
- `error_message text`
- `raw_storage_path text`
- `raw jsonb`

### `ingestion_runs`

One row per manual worker or scheduled function invocation.

Key fields:

- `id uuid primary key`
- `function_name text not null`
- `triggered_by text` - `manual`, `cron`, or `retry`
- `started_at timestamptz`
- `finished_at timestamptz`
- `success boolean`
- `summary jsonb`
- `error_message text`

### `ingestion_locks`

Small lock table to prevent overlapping ingestion for the same source/date.

Key fields:

- `lock_key text primary key`
- `locked_at timestamptz`
- `expires_at timestamptz`
- `run_id uuid references ingestion_runs(id)`

### `race_market_state`

Derived selected market state for each race.

Key fields:

- `race_id uuid primary key references races(id)`
- `selected_snapshot_id uuid references odds_snapshots(id)`
- `favourite_runner_id uuid references runners(id)`
- `market_mover_runner_id uuid references runners(id)`
- `snapshot_at timestamptz`
- `source text`
- `updated_at timestamptz`

Rules:

- Derive from `odds_snapshots`.
- Do not treat this table as the market source of truth.

### `promotions`

Stores source-backed public racing promotions from TAB and Betcha.

Suggested fields:

- `id uuid primary key`
- `source text` - `tab_graphql_promotions` or `betcha_graphql_promotions`
- `source_promotion_id text`
- `description text`
- `uri text`
- `root_category_group text`
- `expiry timestamptz`
- `raw jsonb`
- `fetched_at timestamptz`

Rules:

- Store public promotions separately from authenticated/personalized promotions.
- Treat broad racing promotions separately from race-specific promotion URLs;
  broad unmatched offers are diagnostic records and are not app-facing by
  default.
- Keep raw source payloads because promotion terms and text parsing can change.

### `current_promotion_snapshots`

Stores the current app-facing promotion payload while the MVP still uses a
single generated recommendations document for source-backed promotion signals.

Suggested fields:

- `id uuid primary key`
- `source_date date`
- `source_time_zone text`
- `generated_at timestamptz`
- `generated_at_nz text`
- `payload jsonb`
- `summary jsonb`
- `created_at timestamptz`
- `updated_at timestamptz`

Rules:

- Use this as the Promos screen cache until the full normalized
  `promotions`/`promotion_recommendations` model is wired.
- Allow public read access through RLS because the payload contains public
  promotion facts only.
- Restrict writes to server-side ingestion using the Supabase secret/service
  role key.

### `current_prediction_snapshots`

Stores the current app-facing Betcha candidate prediction payload independently
from promotions so current race-card predictions can refresh even when there
are no active race-specific promotion URLs.

Suggested fields:

- `id uuid primary key`
- `source_date date`
- `source_time_zone text`
- `generated_at timestamptz`
- `generated_at_nz text`
- `payload jsonb`
- `summary jsonb`
- `created_at timestamptz`
- `updated_at timestamptz`

Rules:

- Use this as the Predictions screen current-candidate cache.
- Allow public read access through RLS because the payload contains public race
  facts and statistical signals only.
- Treat rows older than 15 minutes as stale because live race cards and
  fixed-win prices can change during the day.
- Restrict writes to `fetch-current-predictions` /
  `refresh-current-predictions` using the Supabase secret/service role key.
- Do not replace the current row when the racing source scan returns race IDs
  but every race-card detail request fails; preserve the previous usable
  snapshot instead.

### `promotion_predictions`

Stores the latest Betcha bet-back candidate prediction for each prediction model
and source race card. This is a statistical tracking record, not an instruction
to bet.

Key fields:

- `id uuid primary key`
- `prediction_model text`
- `source text`
- `source_race_card_id text`
- `source_date date`
- `predicted_at timestamptz`
- `prediction_signature text`
- `race_code text`
- `country text`
- `course_name text`
- `course_slug text`
- `race_number int`
- `race_name text`
- `advertised_start timestamptz`
- `predicted_runner_number int`
- `predicted_runner_name text`
- `predicted_fixed_win_price numeric`
- `predicted_other_starters_average_fixed_win_price numeric`
- `predicted_other_starters_price_count int`
- `predicted_other_starters_price_outlier_count int`
- `predicted_starter_count int`
- `rank int`
- `cash_average_score numeric`
- `blended_cash_plus_bonus_average numeric`
- `outcome_status text`
- `outcome_result_position int`
- `outcome_win_return numeric`
- `outcome_bonus_credit numeric`
- `outcome_total_value_with_bonus_credit numeric`
- `raw jsonb`

Rules:

- Keep one row per `(prediction_model, source, source_race_card_id)` so multiple
  prediction variations can run in parallel on the same race card.
- Current prediction refresh writes these rows independently of promotions so
  same-day race cards can receive predictions even when no source-backed
  promotion is matched.
- Current model keys:
  - `global_bucket_blend_v1`: scores current favourites using all-country
    historical cash averages for matching favourite price and final
    starter-count buckets, with cash-plus-bonus retained only as supporting
    context.
  - `global_bucket_cash_blend_v1`: scores current favourites using all-country
    historical cash averages for matching favourite price and final
    starter-count buckets; bonus-credit value is excluded.
  - `global_bucket_cash_even_blend_v1`: scores current favourites using an even
    50/50 blend of all-country favourite price-bucket cash average and final
    starter-count cash average; bonus-credit value is excluded.
  - `global_bucket_cash_price_only_v1`: scores current favourites using only
    the all-country favourite price-bucket cash average; bonus-credit value is
    excluded.
  - `global_bucket_cash_starter_only_v1`: scores current favourites using only
    the all-country final starter-count cash average; bonus-credit value is
    excluded.
  - `global_other_starters_average_price_cash_v1`: scores current favourites
    using the all-country cash average for the matching bucket of average
    fixed-win price among the other priced starters. Other-starter prices at
    `$70.00` or above are excluded from the average to reduce outlier
    distortion; the excluded count is stored with each prediction row.
  - `country_code_bucket_blend_shrunk_v1`: scores current favourites using
    country-and-discipline cash buckets where available, shrunk toward matching
    global cash bucket values to reduce small-sample noise.
  - `country_code_distance_condition_v1`: scores current favourites using
    country-and-discipline cash buckets for price, starter-count,
    distance-band, and track-condition signals with conservative shrinkage
    toward broader cash history.
  - `single_win_percentage_60_plus_v1` and
    `single_win_percentage_65_plus_v1`: track each current favourite whose
    blended win score is at least the selected threshold, where the score is 65%
    favourite price-bucket win rate and 35% starter-count win rate. Each
    eligible row is a separate `$1` single outcome; `cash_average_score` stores
    the win score and `blended_cash_plus_bonus_average` is null.
- Current candidate lists are ordered by the active prediction model's
  `cashAverageScore`, which is calculated differently for each prediction type.
  Cash-plus-bonus value remains supporting context and must not drive
  recommendations.
- Upsert only when the prediction signature changes, such as favourite, price,
  starter count, rank, signal, or model score changing.
- Reconcile outcomes by matching `source_race_card_id` to `races` and the
  predicted runner number to `runners` / `race_results`.
- Keep no-race matches pending until at least 24 hours after advertised start so
  same-day predictions are not marked `race_not_found` before race-day ingestion
  catches up.
- Calculate prediction returns from the stored predicted fixed-win price, not
  from the later final favourite.
- Apply the same bonus-credit rule as Insights: 2nd earns `$1` for 5+ final
  starters; 3rd earns `$1` for 8+ final starters.
- Public RLS read access is allowed because rows contain app-facing prediction
  facts and outcomes only.
- The Predictions tab may read recent rows for itemised race history, but must
  continue using model-scoped `prediction_aggregates` for performance metrics.
- Itemised history reads may filter by `source_date`, `country`, `race_code`,
  and `course_slug`.
- The Predictions tab may call `get_prediction_history_summary` to summarise
  the full selected history date range because the visible history list is
  paginated and must not be used as an aggregate denominator.
- The Predictions tab reads itemised history through
  `get_prediction_history_entries` so ordering is applied before pagination.

### `multi_bet_recommendations`

Stores one tracked multi bet recommendation per model/source date when the
pre-race candidate snapshot has enough eligible legs. Most rows are keyed to a
single-runner prediction model; dedicated multi-only models may also use this
table. This is a statistical tracking record, not a staking recommendation.

Key fields:

- `id uuid primary key`
- `prediction_model text`
- `source text`
- `source_date date`
- `predicted_at timestamptz`
- `prediction_signature text`
- `recommendation_type text` - `neutral` or `positive`
- `leg_count int`
- `combined_fixed_win_price numeric`
- `average_cash_score numeric`
- `outcome_status text`
- `outcome_win_return numeric`
- `outcome_settled_leg_count int`
- `outcome_winning_leg_count int`
- `outcome_missing_result_count int`
- `outcome_missing_runner_count int`
- `raw jsonb`

Rules:

- Keep one current row per `(prediction_model, source, source_date,
  recommendation_type)`, while the refresh worker removes stale same-day
  recommendation types for the same model when a later pre-race refresh changes
  the active recommendation.
- When a changed same-day recommendation replaces the stored leg snapshot, reset
  the parent outcome fields to `pending` before reconciliation so stale results
  from the previous leg set do not leak into Prediction History.
- Prefer a `positive` multi when at least two Positive priced legs exist for
  the model; otherwise store a `neutral` multi from Positive-or-Neutral priced
  legs.
- Store two to five legs for cash-score and original win-percentage multis,
  ordered by the model-specific score and then advertised start.
- `multi_win_percentage_blend_v1` is a multi-only model that scores favourites
  from historical win percentages using 65% favourite price-bucket win rate and
  35% starter-count win rate. It keeps the same Positive-first then
  Neutral-or-better minimum-two-leg rule as cash-score multis, but its stored
  `average_cash_score`/leg `cash_average_score` values represent win-rate
  percentages for display as an average win score.
- `multi_win_percentage_60_plus_v1` and
  `multi_win_percentage_65_plus_v1` are stricter multi-only models using the
  same 65% favourite price-bucket / 35% starter-count blended win score. They
  store only priced legs with scores of at least 60% and 65% respectively.
- `multi_win_percentage_50_50_65_plus_v1` is a separate 65%+ racing
  win-percentage multi model using a 50% favourite price-bucket / 50%
  starter-count blended win score.
- All racing threshold win-percentage multi models can store a multi with a
  minimum of two eligible legs and can store up to 10 legs.
- `multi_place_percentage_v1` is a percentage-based placing multi model. It
  scores favourites from historical place percentages using 65% favourite
  price-bucket place rate and 35% starter-count place rate, stores only races
  with an active place market, requires at least two eligible legs, and can
  store up to eight legs.
- Win-based multis settle as a cash win only when every leg wins; otherwise a
  fully resulted multi settles as a cash loss.
- `multi_place_percentage_v1` stores source-observed fixed-place odds on each
  leg and the combined fixed-place price on the parent recommendation. It
  settles as a place multi cash return only when every leg finishes inside the
  stored `placePayoutDepth`; the cash return is the product of the stored
  fixed-place leg prices.
- Do not store or display bonus-bet value for multi recommendations.
- Public RLS read access is allowed because rows contain app-facing prediction
  facts and outcomes only.

### `multi_bet_recommendation_legs`

Stores the leg snapshot and settled outcome for each tracked multi bet
recommendation.

Key fields:

- `id uuid primary key`
- `recommendation_id uuid references multi_bet_recommendations(id)`
- `leg_index int`
- `source_race_card_id text`
- `country text`
- `race_code text`
- `course_name text`
- `course_slug text`
- `race_number int`
- `race_name text`
- `advertised_start timestamptz`
- `predicted_runner_number int`
- `predicted_runner_name text`
- `predicted_fixed_win_price numeric`
- `prediction_rank int` - rank from the model-specific candidate list, used by
  rank-filtered percentage multi performance.
- `cash_average_score numeric`
- `signal_label text`
- `signal_tone text`
- `outcome_status text`
- `outcome_result_position int`
- `outcome_win_return numeric`
- `raw jsonb`

Rules:

- Refresh replaces the leg snapshot whenever the parent recommendation
  signature changes before the prediction finalisation cutoff.
- Reconcile outcomes by matching `source_race_card_id` to `races` and the
  predicted runner number to `runners` / `race_results`.
- Keep no-race matches pending during the same 24-hour grace window used by
  single-runner predictions.
- Prediction history should show leg-level Won/Lost/Pending/Missing labels so a
  multi loss can be inspected without recalculating from raw rows in the app.
- Dedicated percentage multi leg snapshots must preserve the original
  percentage candidate rank so historical performance can be re-aggregated as
  hypothetical top-N multis after settlement. The original win-percentage model
  supports top 2-5, the 60%+/65%+ win-percentage models support top 2-10,
  `multi_place_percentage_v1` supports top 2-8, and UFC percentage multi
  models support top 2-8 except
  `ufc_multi_other_fighter_price_win_percentage_top6_v1`, which supports top
  2-6.

### `ufc_multi_recommendations`

Stores one current UFC same-card percentage multi recommendation per model,
source date, and Betcha UFC card. These rows are separate from racing multis
because they use fight-card IDs, fighter entrants, and card-start lock cutoffs
instead of race cards and racing prediction-window locks.

Key fields:

- `prediction_model text` - one of
  `ufc_multi_favourite_price_win_percentage_v1`,
  `ufc_multi_other_fighter_price_win_percentage_v1`,
  `ufc_multi_other_fighter_price_win_percentage_top6_v1`, or
  `ufc_multi_price_difference_win_percentage_v1`.
- `source_date date`, `source_card_id text`, `source_card_name text`
- `prediction_signature text`
- `leg_count int`
- `first_fight_start timestamptz`
- `lock_cutoff_at timestamptz`
- `combined_fixed_win_price numeric`
- `average_win_score numeric`
- `scope_type text` - favourite price bucket, other fighter price bucket, or
  price-difference bucket.
- outcome fields for pending, settled, and missing-result states.

Rules:

- Only current Betcha competitions whose name/slug clearly identifies a UFC
  card can create UFC recommendations; non-UFC MMA competitions such as PFL are
  filtered out.
- `ufc_multi_other_fighter_price_win_percentage_top6_v1` uses the same
  other-fighter fixed-win price bucket signal as
  `ufc_multi_other_fighter_price_win_percentage_v1`, but stores at most six
  ranked legs so its calibration remains separate from the eight-leg baseline.
- PFL is exposed in Predictions and Prediction History as a UFC-shaped branch.
  Current PFL snapshot generation reads generic current MMA H2H odds only after
  matching the event date and unordered fighter pair to the reviewed PFL
  allow-list. PFL must not reuse UFC tables or RPCs until PFL-specific history
  storage exists.
- Current UFC prediction snapshots also expose per-model UFC Win % single
  candidates in the payload for Predictions display. The base single candidates
  use the same favourite-price, other-fighter-price, and price-difference
  historical bucket signals as UFC multis. Dedicated 65%+, 75%+, and 85%+ single
  threshold models keep each fight's strongest qualifying signal across those
  UFC bucket models. A separate price-difference-only 75%+ single model tracks
  candidates where the UFC price-difference bucket signal alone clears 75%.
  All UFC singles are persisted separately in `ufc_single_predictions` for $1
  unit-stake history.
- Every leg in a UFC multi must come from the same Betcha UFC card and an open
  Head to Head market with two priced fighters.
- Each model requires at least two eligible fights and can store up to eight
  legs, ordered by model-specific historical favourite win percentage and then
  advertised start.
- UFC locks close from the stored `lock_cutoff_at`, currently 15 minutes before
  the first fight on the card, not at the racing first-eligible-race cutoff.
- UFC reconciliation matches leg fighter pairs to stored `ufc_fight_entries`
  result rows within a small event-date window. Matching applies a small
  UFC-specific alias map for known Betcha/ESPN spelling or nickname differences.
  Matched settled fights store the winner and `$1` leg return; unmatched legs
  more than four hours after advertised start become `missing_result` open
  issues instead of remaining pending indefinitely.

### `ufc_multi_recommendation_legs`

Stores fight-level leg snapshots for each UFC multi recommendation.

Key fields:

- `recommendation_id uuid references ufc_multi_recommendations(id)`
- `leg_index int`
- `source_event_id text`, `source_market_id text`
- `advertised_start timestamptz`
- predicted fighter name, entrant ID, and fixed-win price.
- other fighter name, entrant ID, and fixed-win price.
- `price_difference numeric`
- `prediction_rank int`
- `win_score numeric`
- bucket label, bucket win percentage, and bucket sample size.
- pending/settled/missing result outcome fields.

Rules:

- Leg snapshots preserve original model ranks so Prediction History can
  re-aggregate all legs, top 2, top 3, or top 4 views for each UFC model.
- Public read access is allowed because rows contain app-facing market snapshots
  and derived outcomes only.

### `ufc_single_predictions`

Stores every current UFC Win % single candidate per model, source date, Betcha
UFC card, and fight. These rows answer the historical question "what happens if
we put $1 on every eligible UFC single candidate for this model?" without
recalculating from current snapshots.

Key fields:

- `prediction_model text` - one of the UFC percentage model keys, including the
  three UFC same-card bucket models or the `ufc_single_win_percentage_65_plus_v1`,
  `ufc_single_win_percentage_75_plus_v1`, and
  `ufc_single_win_percentage_85_plus_v1` threshold single models, plus
  `ufc_single_price_difference_win_percentage_75_plus_v1` for price-difference
  75%+ singles.
- `source_date date`, `source_card_id text`, `source_card_name text`
- `source_event_id text`, `source_market_id text`
- `advertised_start timestamptz`
- `prediction_signature text`
- fight name, predicted fighter entrant/name/fixed-win price, opposing fighter
  entrant/name/fixed-win price, and `price_difference`.
- `prediction_rank int`
- `win_score numeric`
- bucket label, bucket win percentage, bucket sample size, signal label, tone,
  and detail.
- outcome fields for pending, settled, and missing-result states.

Rules:

- Rows are upserted from `ufcWinPercentageMultis.models[].singleCandidates`
  during UFC current-prediction refresh and snapshot replay.
- Threshold single rows use the strongest qualifying UFC bucket-model signal per
  fight and are ranked within the model/source date/card by win score.
- Price-difference 75%+ single rows use only the UFC price-difference bucket
  signal and are ranked within the model/source date/card by win score.
- The unique key is `(prediction_model, source, source_date, source_card_id,
  source_event_id)`, so each model tracks one single candidate per fight.
- Stale rows for the same source date/model are deleted when a refreshed payload
  no longer contains the candidate.
- UFC single reconciliation uses the same fighter-pair and event-date matching
  as UFC multi legs, writes the stored winner, and records `$1` cash return from
  the predicted fighter's fixed-win price when the predicted fighter wins.
- `get_ufc_single_prediction_summary` and
  `get_ufc_single_prediction_entries` provide app-facing date-range performance
  and history without racing-only country, discipline, or racecourse filters.
- Public read access is allowed because rows contain app-facing market snapshots
  and derived outcomes only.

### `user_locked_ufc_multi_recommendations`

Stores a signed-in user's locked UFC multi snapshot for a source date, UFC card,
and UFC percentage model.

Rules:

- A user can lock one row per `(user_id, source, source_date, source_card_id,
  prediction_model)`.
- Owner-only RLS applies to reads/deletes; inserts require `auth.uid()` and
  `now() < lock_cutoff_at`.
- Locked UFC snapshots are informational only. They do not store stake size,
  bankroll state, or automated wagering instructions.

### NRL settlement tables

Implemented sport-specific NRL tables for official result settlement:

- `nrl_teams`: source-specific team identities.
- `nrl_players`: source-specific player identities and latest observed team.
- `nrl_matches`: official NRL match rows, final scores, winner, status, venue,
  season, and round.
- `nrl_try_scorers`: official NRL `type: "Try"` timeline rows with player,
  team, game seconds, display minute, and running score when provided.
- `nrl_player_match_appearances`: official NRL match roster rows used as the
  denominator for player/team anytime try-scorer percentages.
- `nrl_market_snapshots`: one canonical current fixed-win market row per source
  event, kept separate from official NRL result rows.
- `nrl_fixed_win_snapshot_results`: one outcome/status row per current-market
  fixed-win source event, including pending, unmatched, missing-result, settled,
  draw, and non-standard states.
- `nrl_insight_aggregates`: stored app-facing NRL aggregates for fixed-win
  singles, try-scorer percentages, and same-game multi percentages.
- `nrl_single_predictions`: persisted current NRL single prediction rows for
  fixed-win percentage and try-scorer percentage models.
- `nrl_try_scorer_market_snapshots`: current-market player try-scorer price
  rows, separated from fixed-win match snapshots.
- `nrl_same_game_multi_results`: tracked `$1` estimated same-game multi rows for
  the favourite team plus the two shortest-priced favourite-team try scorers.

Rules:

- Official NRL is stored with `source = 'official_nrl'`.
- TAB fixed-win market rows use a stable `source_snapshot_key` of
  `source:source_event_id`, so repeated pre-kickoff cron captures update one
  row per game instead of creating extra calibration selections.
- Current-market IDs must not be treated as interchangeable with official NRL
  IDs.
- NRL result and try-scorer rows can support percentage models once prediction
  selection rules exist.
- NRL cash models require source-backed current-market prices before a row can
  contribute to return metrics.
- Pending, unmatched, and missing-result fixed-win snapshots are retained for
  auditability but excluded from settled return denominators.
- Try-scorer percentages use player-match appearances as the denominator and
  official try events as the numerator. Try-scorer cash metrics remain blocked
  until enough source-backed player try-scorer prices have been captured.
- Current NRL single predictions must preserve whether a row came from a
  source-backed bookmaker market or from official historical roster context.
- Same-game multi percentage rows use a documented estimated return basis:
  fixed-win favourite price multiplied by the two selected try-scorer fixed-win
  prices. They must not be labelled as true bookmaker same-game cash unless a
  quoted same-game multi price is captured.

### `nrl_insight_aggregates`

Stored app-facing NRL aggregate read model. The app reads this table when the
Insights sport toggle is set to NRL.

Key fields:

- `scope_key text unique`
- `insight_type text` - `fixed_win_single`, `half_time_full_time_double`,
  `try_scorer_percentage`, or `same_game_multi_percentage`
- `scope_type text` - app-facing NRL rows use `overall`, `selection_type`,
  `favourite_venue`, `price_bucket`, `other_team_price_bucket`,
  `price_difference_bucket`, their cumulative `*_plus` variants, `team`,
  `season`, `season_round`, `player`, or `player_team`
- `source text`
- `selection_type text` - `home`, `away`, `favourite`, `underdog`,
  `favourite_home`, or `favourite_away`
- `season int`
- `round_number int`
- `team_source_id text`
- `team_name text`
- `player_source_id text`
- `player_name text`
- `price_bucket_label text`
- `price_bucket_start numeric`
- `price_bucket_end numeric`
- `bucket_size numeric` - `0.50` for the default breakdown and `0.25` for the
  finer breakdown
- `date_from date`
- `date_to date`
- `event_count int`
- `selection_count int`
- `win_count int`
- `win_percentage numeric`
- `total_tries int`
- `total_stake numeric`
- `total_return numeric`
- `net_return numeric`
- `average_return_per_dollar numeric`
- `roi_percentage numeric`
- `missing_price_count int`
- `pending_count int`
- `unmatched_count int`
- `missing_result_count int`

Rules:

- Fixed-win aggregates use current `Match Betting` prices reconciled through
  `nrl_fixed_win_snapshot_results`.
- The overall fixed-win row tracks favourites only. The source data can support
  team rows, but the app-facing rebuild now omits fixed-win team scopes in
  favour of price buckets.
- Provider-specific fixed-win rows are intentionally not generated for the
  app-facing Insights view.
- Fixed-win `price_bucket`, `other_team_price_bucket`, and
  `price_difference_bucket` rows are role-specific through `selection_type`.
  App-facing rows are generated for `favourite`, `underdog`, `home`, and
  `away` selections so Insights can toggle the same breakdown between
  favourite, non-favourite, home-team, and away-team calibration views.
- Price-bucket rows are generated at both `0.50` and `0.25` bucket sizes. The
  `scope_key` includes the bucket size so historical rows can coexist, and the
  app defaults to `0.50` while allowing a `0.25` view.
- Fixed-win cumulative price scopes use labels such as `$2.00+` and include all
  matching settled selections at or above the threshold. Cumulative
  price-difference scopes are emitted for non-negative comparison gaps:
  favourite rows use opponent-minus-favourite price, underdog rows use
  underdog-minus-favourite price, and venue rows use opponent-minus-selected
  price when that gap is non-negative.
- Fixed-win selection-type rows include raw venue roles (`home`, `away`) and
  the favourite regardless of venue (`favourite`). Fixed-win favourite-venue
  rows use the `favourite_venue` scope with `selection_type` values
  `favourite_home` and `favourite_away`, so older app builds that only fetch
  `selection_type` rows do not mislabel the new rows.
- Fixed-win price-difference buckets use a role-specific comparison gap.
  Favourite rows preserve the existing opponent-minus-favourite price gap,
  underdog rows use the underdog price premium over the favourite, and home/away
  rows use opponent-minus-selected price.
- Try-scorer percentage rows use one settled player appearance as one
  selection and count a win when that player scored at least one official try.
- Try-scorer overall/player/team rows store counts and percentages from official
  appearances. Try-scorer price-bucket rows use captured `Anytime Try Scorer`
  market prices and official scorer settlement, so return fields are populated
  when the priced player selection has settled.
- Same-game multi percentage rows read `nrl_same_game_multi_results`, count one
  `$1` selection per settled row, and record estimated returns only from the
  documented multiplied-leg basis.
- App-facing NRL Insights no longer need fixed-win team or same-game team
  sections; price buckets are the preferred non-team-specific breakdown for
  those models.
- Public RLS read access is allowed because rows contain app-facing aggregate
  facts only.

### `nrl_try_scorer_market_snapshots`

Current-market player try-scorer price rows. This table is intentionally
separate from `nrl_market_snapshots`, which stores match-level `Match Betting`
fixed-win markets.

Key fields:

- `source text` - currently constrained to `tab`
- `source_snapshot_key text`
- `source_event_id text`
- `source_market_id text`
- `source_selection_key text unique`
- `matched_nrl_match_id uuid`
- `market_name text`
- `snapshot_at timestamptz`
- `advertised_start_at timestamptz`
- player source ID/name
- team source ID/name
- `fixed_win_price numeric`
- `raw jsonb`

Rules:

- Rows must be source-backed player try-scorer prices. Do not populate this
  table from official try outcomes or historical percentages.
- Rows are populated by
  `refresh-nrl-try-scorer-market-snapshots`, which reads exact `Anytime Try
  Scorer` markets before kickoff.
- Player/team IDs are matched conservatively against official NRL
  `nrl_player_match_appearances` rows before same-game multi results rely on
  them. Unmatched rows are retained for audit but cannot settle scorer outcomes.
- Public RLS read access is allowed because rows contain market facts used for
  app-facing insights.

### `nrl_same_game_multi_results`

Stored app-facing tracking rows for the first NRL same-game multi percentage
model.

Model:

- `nrl_favourite_top2_try_scorers_same_game_percentage_v1`

Selection rule:

- For each fixed-win snapshot result, select the pre-game favourite team.
- Select the two shortest-priced player try-scorer rows from that favourite
  team for the same matched NRL match/source event.
- Treat the row as a `$1` estimated same-game multi.

Outcome rule:

- The row wins only when the favourite team wins and both selected players score
  at least one official try.
- `combined_estimated_price` is the product of favourite fixed-win price and the
  two selected try-scorer prices.
- `outcome_win_return` is `combined_estimated_price` for winners and `0` for
  losing settled rows.
- If the fixed-win result exists but fewer than two favourite-team try-scorer
  prices are available, store `outcome_status = 'missing_price'` so the price
  gap remains visible in Insights.

Rules:

- This is a percentage/estimated-return tracking model, not a true same-game
  cash model.
- True `Same Game cash` remains blocked until quoted same-game multi prices or a
  documented bookmaker payout basis are captured.
- Public RLS read access is allowed because rows contain app-facing derived
  results and source-backed market facts only.

### `nrl_single_predictions`

Stored app-facing current NRL single prediction rows. The Predictions tab reads
this table for NRL Singles -> Win %.

Key fields:

- `prediction_model text` -
  `nrl_fixed_win_percentage_single_v1` or
  `nrl_try_scorer_percentage_single_v1`
- `source text`
- `source_date date`
- `source_prediction_key text unique`
- `source_event_id text`
- `source_market_id text`
- `matched_nrl_match_id uuid`
- `source_match_id text`
- `advertised_start_at timestamptz`
- `predicted_at timestamptz`
- `match_label text`
- `home_team_name text`
- `away_team_name text`
- `predicted_team_source_id text`
- `predicted_team_name text`
- `predicted_player_source_id text`
- `predicted_player_name text`
- `predicted_fixed_win_price numeric`
- `other_team_name text`
- `other_team_fixed_win_price numeric`
- `prediction_rank int`
- `win_score numeric`
- `signal_label text`
- `signal_tone text`
- `signal_detail text`
- `bucket_sample_size int`
- `lineup_status text` - `not_applicable`, `official_lineup`, or
  `historical_team_roster`
- `outcome_status text`
- outcome fields for winner, team win, player scored, try count, and `$1`
  return

Rules:

- `nrl_fixed_win_percentage_single_v1` uses the latest current `Match Betting`
  favourite per event and scores it with official 2026 team win percentage.
- `nrl_try_scorer_percentage_single_v1` uses official 2026 player/team
  appearance-to-try percentages and writes `lineup_status =
  'historical_team_roster'` until current official lineups are validated.
- Try-scorer prediction rows do not include price or cash return until
  source-backed player try-scorer prices are captured.
- Public RLS read access is allowed because rows contain app-facing current
  predictions and derived outcomes only.

### NPC rugby tables

Implemented sport-specific NPC rugby tables for the first narrow NRL-style
fixed-win pipeline:

- `npc_teams`: source-specific team identities.
- `npc_players`: source-specific player identities from official Opta RU7
  match-detail payloads.
- `npc_matches`: official Provincial Rugby match shells/results from the Opta
  RU1 season feed.
- `npc_try_scorers`: official Opta RU7 try events with player/team IDs.
- `npc_player_match_appearances`: official Opta RU7 player/team appearance
  denominator rows.
- `npc_market_snapshots`: one canonical TAB `RUGBY_UNION` /
  `new-zealand-npc` `Match Betting` fixed-win market row per source event.
- `npc_fixed_win_snapshot_results`: one outcome/status row per fixed-win source
  event, including pending, unmatched, missing-result, settled, and
  non-standard states.
- `npc_try_scorer_market_snapshots`: source-backed TAB `Anytime Try Scorer`
  player price rows. TAB `Penalty Try` pseudo selections are excluded because
  they cannot settle to an official player.
- `npc_same_game_multi_results`: favourite-team plus top-two try-scorer
  tracking rows from fixed-win favourites and source-backed TAB try-scorer
  prices.
- `npc_insight_aggregates`: stored app-facing NPC aggregate rows mirroring the
  NRL fixed-win, try-scorer, and same-game insight shape.
- `npc_single_predictions`: persisted current NPC Singles -> Win % rows for
  fixed-win percentage and future try-scorer percentage models.

Rules:

- TAB market rows are stored with `source = 'tab'`.
- TAB fixed-win market rows use a stable `source_snapshot_key` of
  `source:source_event_id`, so repeated pre-kickoff cron captures update one
  row per game instead of creating extra calibration selections.
- Official match/player rows should use `source = 'official_provincial_rugby'`
  after the Provincial Rugby/Opta payload is validated.
- NPC fixed-win calibration treats a drawn final score as a settled non-paying
  loss for both team selections; `npc_fixed_win_snapshot_results` intentionally
  has no separate `draw` outcome status.
- NPC fixed-win price, other-team price, and price-difference aggregate rows
  mirror NRL by storing separate `selection_type` buckets for `favourite`,
  `underdog`, `home`, and `away`. Price difference uses the same role-specific
  comparison gap as NRL.
- NPC price-bucket aggregate rows use the same `bucket_size` contract as NRL:
  `0.50` rows are the default app view and `0.25` rows power the finer toggle.
- NPC fixed-win cumulative `*_plus` price scopes mirror NRL. Selected-team and
  other-team price thresholds start at `$1.00+`; price-difference thresholds
  start at `$0.00+` and include only non-negative gaps.
- Current NPC single predictions use `npc_fixed_win_percentage_single_v1` and
  `npc_try_scorer_percentage_single_v1`. Try-scorer predictions are backed by
  official Opta RU7 appearance/try rows and current TAB `Anytime Try Scorer`
  prices where entrant-to-player matching is safe.
- Public RLS read access is allowed because rows contain app-facing aggregate,
  current prediction, and source market facts only.

### Tennis fixed-win tables

Implemented sport-specific Tennis tables for favourite-only fixed-win
calibration:

- `tennis_matches`: Odds API tennis tournament rows with player names, start
  time, set scores, winner, and result status.
- `tennis_market_snapshots`: one canonical TAB `Match Betting` row per source
  event/market for supported ATP/WTA singles competitions.
- `tennis_fixed_win_snapshot_results`: matched TAB snapshot result rows with
  favourite/other-player prices, winner, favourite outcome, and return.
- `tennis_insight_aggregates`: stored app-facing Tennis fixed-win aggregate
  rows for overall, ATP/WTA tour, competition, favourite price bucket,
  other-player price bucket, and price-difference scopes.

Rules:

- Tennis Insights are grouped across supported ATP/WTA competitions. The tour
  and competition breakdowns provide the sub-sport detail.
- TAB HOME/AWAY entrant roles are stored only as source ordering; the app does
  not show home/away Tennis insight rows.
- Only pre-match TAB fixed-win prices are used for return calibration.
- Historical result rows are not backfilled into calibration unless a matching
  TAB snapshot exists.
- Price bucket rows use the same app contract as team sports: default `0.50`
  buckets, optional `0.25` buckets, exact bucket scopes, and cumulative
  `*_plus` threshold scopes. Selected-player and other-player thresholds start
  at `$1.00+`; price-difference thresholds start at `$0.00+` and include only
  non-negative favourite-vs-other gaps.

### `promotion_recommendations`

Derived current race-card facts and historical statistical signals for
race-specific promotions.

Suggested fields:

- `id uuid primary key`
- `promotion_id uuid references promotions(id)`
- `race_id uuid references races(id)`
- `source_race_card_id text`
- `starter_count int`
- `favourite_runner_id uuid references runners(id)`
- `favourite_price numeric`
- `price_bucket_label text`
- `price_bucket_win_percentage numeric`
- `starter_count_win_percentage numeric`
- `historical_delta_percentage numeric`
- `signal_label text`
- `signal_detail text`
- `missing_price boolean`
- `raw jsonb`

Rules:

- Use current race-card prices only when the source returns numeric fixed-win
  prices.
- Show missing-price states explicitly; do not invent favourites.
- Signals may compare historical bucket win rates with implied price
  probabilities, but must not include stake sizing or bankroll advice.

### `track_race_odds_requests`

Stores an audit record for on-demand track-race public odds requests from the
Insights screen.

Key fields:

- `id uuid primary key`
- `requested_at timestamptz`
- `source text`
- `source_date date`
- `source_time_zone text`
- `country text`
- `course_slug text`
- `race_code text`
- `race_numbers int[] not null default array[]::int[]`
- `status text`
- `fetched_at timestamptz`
- `payload jsonb`
- `error_message text`

Rules:

- The app may request these rows only through the `request-track-race-odds`
  Edge Function.
- The function fetches public Betcha race-card odds for all races at the
  selected track by default. It can still accept explicit race numbers for
  targeted diagnostics.
- Payloads may include runner number, runner name, fixed-win price, favourite
  flag, MarketMover flag, starter count, race status, and fetched timestamp.
- Payloads may also include the same source-backed favourite context shown for
  Betcha bet-back candidates: implied win percentage, favourite price bucket,
  historical price bucket, starter bucket, default `global_bucket_blend_v1`
  cash average score, blended cash-plus-bonus average, sample size, and signal
  text.
- Do not store TAB/Betcha account credentials or automate personalised promo
  access in this table or function.

## App-Facing Read Models

### `race_day_entries`

Stored read model for the Race Days default list and filter results. The app
should read this table instead of bundled race fixtures.

Key fields:

- `race_id uuid primary key`
- `meeting_id uuid`
- `meeting_date date`
- `country text`
- `race_code text`
- `course_name text`
- `course_slug text`
- `race_number int`
- `race_name text`
- `advertised_start timestamptz`
- `distance_m int`
- `track_condition text`
- `declared_runner_count int`
- `starter_count int`
- `favourite_runner_name text`
- `favourite_price numeric`
- `favourite_result_position int`
- `favourite_win_return numeric`
- `favourite_place_return numeric`
- `favourite_bonus_credit numeric`
- `favourite_total_value_with_bonus_credit numeric`
- `other_starters_average_fixed_win_price numeric`
- `other_starters_price_count int`
- `other_starters_price_outlier_count int`
- `market_mover_runner_name text`
- `winner_runner_name text`
- `winner_win_dividend numeric`
- `source_status text`
- `missing_favourite boolean`
- `missing_price boolean`
- `missing_result boolean`

Rules:

- Default Race Days reads should request the latest 20 races across all
  AUS/NZ/HK records, interpreted by the app using the `Pacific/Auckland`
  calendar timezone where date conversion is needed.
- Date, country, discipline, and course filters should query Supabase for the
  specific filtered rows instead of filtering a bundled all-data fixture.
- Missing favourite, price, and result states must be explicit.
- Public RLS read access is allowed because this table contains app-facing race
  facts only.

### `historical_multi_backtest_recommendations`

Generated read model for Historical Data model backtests. These rows answer what
the win-percentage multi models would have recommended on historical dates using
only rows before each `source_date`. They are intentionally separate from live
`multi_bet_recommendations` and `ufc_multi_recommendations`.

Key fields:

- `sport text` - `racing` or `ufc`.
- `prediction_model text`
- `source_date date`
- `group_key text`, `group_name text` - all eligible racing rows for racing,
  or one UFC card/event group for UFC.
- `model_data_cutoff_date date` - normally the day before `source_date`.
- `recommendation_type text` - positive or neutral.
- `leg_count int`
- `combined_fixed_win_price numeric`
- `average_win_score numeric`
- outcome fields for `$1` notional multi return and settled/missing-result leg
  counts.
- `raw jsonb`

Rules:

- Rebuilds must use prior-date-only training rows to avoid leaking future
  results into historical recommendations.
- Racing backtests currently cover
  `multi_win_percentage_blend_v1`, `multi_win_percentage_60_plus_v1`, and
  `multi_win_percentage_65_plus_v1`.
- UFC backtests currently cover the UFC favourite price, other fighter price,
  and price-difference win-percentage multi models.
- A winning backtest multi returns the multiplied fixed-win prices for a
  notional `$1`; if any leg loses, return is `$0`.
- Historical Data reads aggregate backtest performance through
  `get_historical_multi_backtest_summary(p_sport, p_prediction_model,
  p_max_leg_rank)`. The RPC rebuilds each multi from eligible legs for the
  selected rank filter before calculating settled count, hit rate, `$1` returns,
  cash average, net return, ROI, and missing-result counts.
- These rows are informational historical analysis only and must not be mixed
  into live Prediction History.

### `historical_multi_backtest_legs`

Generated leg snapshots for historical multi backtests.

Key fields:

- `recommendation_id uuid references historical_multi_backtest_recommendations(id)`
- `leg_index int`
- `source_entry_id text`
- `title text`
- `participant_name text`
- `fixed_win_price numeric`
- optional opponent/other participant price fields for UFC.
- `prediction_rank int`
- `win_score numeric`
- bucket label, bucket win percentage, and bucket sample size from the
  prior-date-only training set.
- settled/missing-result outcome fields.

Rules:

- Preserve `prediction_rank` so later Historical Data views can compare all
  legs, top 2, top 3, top 4, or other model-specific slices without regenerating the
  whole backtest.
- Public read access is allowed because rows are generated app-facing historical
  analysis.

### `insight_aggregate_runs`

Operational table recording each stored insight derivation run.

Key fields:

- `id uuid primary key`
- `source text`
- `triggered_by text`
- `started_at timestamptz`
- `finished_at timestamptz`
- `source_min_date date`
- `source_max_date date`
- `success boolean`
- `summary jsonb`
- `error_message text`

### `insight_aggregates`

Stored read model for Insights and promotion signal comparisons. The app should
read these stored aggregate rows rather than calculating historical insight
metrics from raw race rows at runtime.

Key fields:

- `scope_key text unique`
- `scope_type text` - `overall`, `country`, `course`, `race_code`,
  `country_race_code`, `course_race_code`, `starter_count`, `price_bucket`,
  `distance_band`, or `track_condition`
- `date_from date`
- `date_to date`
- `country text`
- `race_code text`
- `course_name text`
- `course_slug text`
- `starter_count int`
- `distance_band text`
- `track_condition_group text`
- `price_bucket_start numeric`
- `price_bucket_end numeric`
- `price_bucket_label text`
- `other_starters_average_price_bucket_start numeric`
- `other_starters_average_price_bucket_end numeric`
- `other_starters_average_price_bucket_label text`
- `race_count int`
- `favourite_selections int`
- `wins int`
- `seconds int`
- `thirds int`
- `win_percentage numeric`
- `second_percentage numeric`
- `third_percentage numeric`
- `place_eligible_selections int`
- `place_hits int`
- `place_percentage numeric`
- `total_place_stake numeric`
- `total_place_return numeric`
- `place_net_return numeric`
- `place_average_return_per_dollar numeric`
- `place_roi_percentage numeric`
- `missing_place_return_count int`
- `total_stake numeric`
- `total_return numeric`
- `net_return numeric`
- `average_return_per_dollar numeric`
- `roi_percentage numeric`
- `total_bonus_credit numeric`
- `total_value_with_bonus_credit numeric`
- `average_value_per_dollar_with_bonus_credit numeric`
- `bonus_credit_percentage numeric`
- `missing_favourite_count int`
- `missing_price_count int`
- `missing_result_count int`

Rules:

- Rebuild or upsert aggregates after new race-day data is inserted or
  reconciled.
- Store scoped rows separately so country/course filters use their own
  denominators.
- Keep favourite place-return cash metrics separate from bonus-credit metrics.
  Place-return aggregates stake `$1` only when the source field size pays a
  place dividend: AU/NZ count 5-7 starters for top 2 and 8+ for top 3, while HK
  counts 4-6 starters for top 2 and 7+ for top 3.
- Starter-count and price-bucket rows should include all-country/all-discipline,
  country-only, race-code-only, country+race-code, and course scopes. The
  country+race-code bucket rows support prediction-model comparisons that need
  discipline-specific history inside NZ or AUS.
- Distance-band and track-condition rows should include all-country, race-code,
  and country+race-code scopes. These rows support prediction variants and do
  not need to be displayed as standard Insights tables yet.
- Client metadata reads should use the small canonical scopes: `country` rows
  for countries, `course` rows for racecourses, and `race_code` rows for
  disciplines. Do not scan every aggregate row to build filters because the REST
  response can be capped before the full course list is returned.
- Public RLS read access is allowed because this table contains app-facing
  aggregate facts only.

### `ufc_fight_entries`

Stored app-facing UFC Historical Data read model. It stores one settled
two-fighter contest from the five-year Kaggle import or a forward result-only
refresh and carries the source confidence needed to keep price-based Insights
honest.

Key fields:

- `source_fight_key text unique`
- `event_date date`
- `location text`
- `fight_url text`
- `red_fighter_name text`
- `blue_fighter_name text`
- `winner_side text`
- `winner_name text`
- `result_status text`
- `finish_type text`
- `red_fixed_win_price numeric`
- `blue_fixed_win_price numeric`
- `price_source text`
- `price_match_status text` - `master_priced`, `daily_exact`,
  `review_candidate`, or `result_only`
- `price_source_count int`
- `price_sample_at timestamptz`
- `favourite_name text`
- `favourite_price numeric`
- `other_fighter_name text`
- `other_fighter_price numeric`
- `price_difference numeric`
- `favourite_won boolean`
- `favourite_win_return numeric`
- `missing_price boolean`
- `match_review_required boolean`
- `included_in_insights boolean`
- `raw jsonb`

Rules:

- `master_priced` rows use Vali Hameed `RedOdds` / `BlueOdds` converted from
  American moneyline to decimal fixed-win price.
- `daily_exact` rows fill missing master prices only when the daily odds file
  has an exact `event_date` plus unordered fighter-pair match.
- Duplicate daily odds rows are reduced deterministically by taking the latest
  row per `source + region`, then the median decimal price per fighter.
- Forward ESPN scoreboard rows are `result_only` settlement rows with
  `price_source = missing`, `missing_price = true`, and
  `included_in_insights = false`. They can settle UFC prediction history but do
  not feed UFC price buckets.
- `result_only` rows may appear in Historical Data but must not feed favourite
  price, other fighter price, price-difference, or `$1` return Insights.
- Equal-price fights and non-standard results are stored, but excluded from
  favourite-return denominators because there is no clear favourite or no
  standard winner.

### `ufc_insight_aggregates`

Stored app-facing UFC aggregate read model. The app reads this table when the
Insights sport toggle is set to UFC.

Key fields:

- `scope_key text unique`
- `scope_type text` - `overall`, `favourite_price_bucket`,
  `favourite_price_bucket_plus`, `other_fighter_price_bucket`,
  `other_fighter_price_bucket_plus`, `price_difference_bucket`,
  `price_difference_bucket_plus`, or `price_match_status`
- `date_from date`
- `date_to date`
- `bucket_size numeric` - `0.50` for the default breakdown and `0.25` for the
  finer breakdown
- `price_bucket_start numeric`
- `price_bucket_end numeric`
- `price_bucket_label text`
- `fight_count int`
- `priced_fight_count int`
- `result_only_count int`
- `review_candidate_count int`
- `favourite_selections int`
- `favourite_wins int`
- `favourite_win_percentage numeric`
- `total_stake numeric`
- `total_return numeric`
- `net_return numeric`
- `average_return_per_dollar numeric`
- `roi_percentage numeric`
- `missing_price_count int`

Rules:

- Aggregates use source-backed priced fights only.
- Bucket scopes cover favourite price, other fighter price, and the decimal
  difference between the two fixed-win prices.
- Exact bucket scopes are emitted at both `0.50` and `0.25` granularity. The
  existing 50c exact `scope_key` shape is retained so older rows update in
  place; 25c exact rows and all cumulative rows include the bucket size in the
  `scope_key`.
- Cumulative `*_plus` bucket scopes use labels such as `$2.00+` and include all
  matching priced favourite selections at or above the threshold.
- Current UFC/PFL prediction models must continue reading only 50c exact bucket
  rows so model baselines are not changed by exploratory Insights controls.
- Public RLS read access is allowed because these rows contain app-facing
  historical statistics only.

### `prediction_aggregates`

Stored read model for the Predictions tab. The app should read these stored rows
instead of calculating prediction performance from raw prediction rows at
runtime.

Key fields:

- `scope_key text unique`
- `prediction_model text`
- `scope_type text` - `overall` or `race_code`
- `date_from date`
- `date_to date`
- `race_code text`
- `prediction_count int`
- `settled_count int`
- `pending_count int`
- `wins int`
- `seconds int`
- `thirds int`
- `win_percentage numeric`
- `second_percentage numeric`
- `third_percentage numeric`
- `total_stake numeric`
- `total_return numeric`
- `net_return numeric`
- `average_return_per_dollar numeric`
- `roi_percentage numeric`
- `total_bonus_credit numeric`
- `total_value_with_bonus_credit numeric`
- `average_value_per_dollar_with_bonus_credit numeric`
- `bonus_credit_percentage numeric`
- `missing_result_count int`
- `missing_runner_count int`

Rules:

- Rebuild after prediction outcome reconciliation, grouped by
  `prediction_model`.
- Use settled predictions as the return denominator.
- Exclude pending, missing-result, missing-runner, and race-not-found rows from
  stake, cash, bonus, net, ROI, and average-return calculations.
- Keep pending and missing-outcome counts visible.
- Public RLS read access is allowed because this table contains app-facing
  aggregate facts only.
- This remains the source for the Predictions tab `$1` return by discipline
  section. The top `Stored model performance` cards use
  `get_prediction_performance_summary` when discipline/rank/signal filters are
  applied.

### `get_prediction_performance_summary(...)`

PostgREST RPC used by the Predictions tab `Stored model performance` cards when
the user filters by discipline, prediction rank, or recommendation signal.

Parameters:

- `p_prediction_model text`
- `p_race_code text default null` - `horse`, `harness`, `greyhound`, or null for
  all disciplines.
- `p_max_rank int default null` - `1`, `2`, `3`, or null for all ranks.
- `p_signal_filter text default 'all'` - `all`, `positive_only`, or
  `neutral_or_better`.

Rules:

- Aggregate directly from `promotion_predictions`, not `prediction_aggregates`,
  so rank and signal filters are available.
- `positive_only` includes only `Positive candidate`.
- `neutral_or_better` includes only `Positive candidate` and
  `Neutral candidate`; it excludes `Small sample` and `Limited history`.
- Use settled predictions as the return denominator.
- Exclude pending, missing-result, missing-runner, and race-not-found rows from
  stake, cash, bonus, net, ROI, and average-return calculations.
- Keep prediction, pending, missing-result, and missing-runner counts visible for
  the selected filter set.
- Include place-cash return fields for place-eligible settled predictions:
  `total_place_stake`, `total_place_return`, `place_net_return`,
  `place_average_return_per_dollar`, `place_roi_percentage`, and
  `missing_place_return_count`. These are derived from the matched
  `race_results` place dividend rather than bonus-bet credit, with a fallback
  to `race_day_entries.favourite_place_return` when the prediction runner is
  the stored favourite and runner-level place dividends are empty.

### `get_prediction_history_summary(...)`

PostgREST RPC used by the Predictions tab `Prediction history` date-range
breakdown.

Parameters:

- `p_prediction_model text`
- `p_from_date date default null`
- `p_to_date date default null`
- `p_country text default null`
- `p_race_code text default null`
- `p_course_slug text default null`

Rules:

- Aggregate directly from all matching `promotion_predictions` rows for the
  selected prediction model and history filters.
- Use the same output metric shape as `get_prediction_performance_summary` so
  the app can format the date-range breakdown consistently with the top summary
  cards.
- Use settled predictions as the return denominator.
- Exclude pending, missing-result, missing-runner, and race-not-found rows from
  stake, cash, bonus, net, ROI, and average-return calculations.
- Keep prediction, pending, missing-result, and missing-runner counts visible for
  the selected history date range.

### `get_prediction_history_entries(...)`

PostgREST RPC used by the Predictions tab itemised history list.

Parameters:

- `p_prediction_model text`
- `p_from_date date default null`
- `p_to_date date default null`
- `p_country text default null`
- `p_race_code text default null`
- `p_course_slug text default null`
- `p_limit int default 50`
- `p_offset int default 0`

Rules:

- Return filtered `promotion_predictions` rows plus a `total_count` value for
  the full matching filter set.
- Apply history ordering before pagination: wins first, then 2nd, then 3rd,
  then other settled losses, then pending rows, then missing/open issue rows.
- Within each outcome group, show the latest advertised starts first.
- Migration `202607310001_prediction_history_entries_rpc.sql` reasserts this
  RPC and triggers a PostgREST schema reload because the app can otherwise show
  fallback table-read history while logging `PGRST202` for a missing RPC
  signature.
- Keep the RPC model-scoped so prediction variation tabs do not mix rows.

### `get_multi_bet_recommendation_summary(...)`

PostgREST RPC used by the Predictions tab to summarise tracked multi bet
recommendations for the selected history filters.

Parameters:

- `p_prediction_model text`
- `p_from_date date default null`
- `p_to_date date default null`
- `p_country text default null`
- `p_race_code text default null`
- `p_course_slug text default null`
- `p_recommendation_type text default null` - `neutral`, `positive`, or null
  for all tracked multi types.
- `p_max_leg_rank int default null` - optional rank cap for models that persist
  ranked legs, used by dedicated percentage multi models.

Rules:

- Aggregate directly from `multi_bet_recommendations`.
- Use settled multi recommendations as the `$1` return denominator.
- A settled win-based multi wins only when every stored leg wins.
- `multi_place_percentage_v1` counts a hit only when every stored or simulated
  leg finishes inside that leg's stored place payout depth.
- Return cash-only metrics: count, settled, pending, win rate, cash average,
  cash net, ROI, and open issues. For `multi_place_percentage_v1`, the same RPC
  shape is reused but `wins`/`win_percentage` represent place-multi hits and
  cash return metrics use stored fixed-place odds where available.
- Do not include bonus-bet value in multi recommendation summaries.
- Country, discipline, and racecourse filters match recommendations that
  include at least one matching leg because a multi can contain mixed legs.
- When `p_max_leg_rank` is set, aggregate from each matching recommendation's
  ranked top-N leg subset rather than the stored parent outcome: include only
  recommendations with at least `p_max_leg_rank` ranked legs, settle the subset
  from leg outcomes, and calculate the hypothetical combined cash return from
  the subset's stored predicted fixed-win prices for win-based multis. For
  `multi_place_percentage_v1`, settle the subset from stored place payout depth
  and calculate the hypothetical combined cash return from the subset's stored
  predicted fixed-place prices.

### `get_multi_bet_recommendation_entries(...)`

PostgREST RPC used by the Predictions tab to show tracked multi bet
recommendation outcomes and their legs.

Parameters:

- `p_prediction_model text`
- `p_from_date date default null`
- `p_to_date date default null`
- `p_country text default null`
- `p_race_code text default null`
- `p_course_slug text default null`
- `p_recommendation_type text default null`
- `p_max_leg_rank int default null`
- `p_limit int default 50`
- `p_offset int default 0`

Rules:

- Return one row per tracked multi recommendation plus ordered leg JSON.
- Include leg-level outcome status and result position so the app can show
  which legs won or lost without recalculating from raw prediction rows.
- Apply ordering before pagination: cash-winning multis first, then settled
  losses, then pending rows, then missing/open issue rows.
- Keep the RPC model-scoped so prediction variation tabs do not mix rows.
- When `p_max_leg_rank` is set, return only the matching ranked leg subset and
  label the parent metrics as the hypothetical top-N outcome for display.
- Prediction History builds Racing percentage multi date/course/discipline
  metadata from `multi_bet_recommendations` and its legs for the selected
  multi-only model, so `multi_place_percentage_v1` does not depend on the
  currently selected single-runner prediction model having matching rows.

### `get_user_locked_multi_recommendation_summary(...)`

Authenticated PostgREST RPC used by Prediction History when a signed-in user
has locked racing percentage multis for the selected model.

Parameters match `get_multi_bet_recommendation_summary(...)`.

Rules:

- Read only `user_locked_multi_recommendations` rows owned by `auth.uid()`.
- Derive leg outcomes at read time by matching each locked JSON leg's
  `raceCardId` and favourite runner number against stored race, runner, and
  result rows.
- Use the same `$1` unit-stake summary shape as tracked multi recommendations.
- Support the same all-legs/top-N rank filters for racing percentage multi
  models.

### `get_user_locked_multi_recommendation_entries(...)`

Authenticated PostgREST RPC used by Prediction History to show the signed-in
user's locked racing percentage multis and derived leg outcomes.

Parameters match `get_multi_bet_recommendation_entries(...)`.

Rules:

- Return one row per user-owned locked multi plus ordered leg JSON in the same
  display shape as tracked multi recommendation history.
- Treat missing race/result data with the same pending/open-issue vocabulary as
  tracked multi recommendations.
- For `multi_place_percentage_v1`, count a leg as successful only when the
  stored finish position is inside the locked leg's place payout depth.

### Legacy Named Insight Views

Older planning notes refer to `race_favourite_results`,
`favourite_performance_summary`, `favourite_performance_by_starter_count`, and
`favourite_performance_by_price_bucket`. Those names describe useful conceptual
views, but the first Supabase implementation stores the minimal app contract in
`race_day_entries` and `insight_aggregates`. If the app later needs detailed
race drill-in or separate SQL views, create them as read models over the same
normalized tables rather than reintroducing local fixture calculations.

#### `favourite_performance_summary`

A view aggregating favourite finish-position outcomes for a filterable date
range.

Suggested fields:

- `race_code`
- `course_name`
- `date_bucket`
- `race_count`
- `known_favourite_count`
- `favourite_win_count`
- `favourite_second_count`
- `favourite_third_count`
- `favourite_win_percentage`
- `favourite_second_percentage`
- `favourite_third_percentage`
- `total_staked`
- `total_returned`
- `net_return`
- `average_return_per_1`
- `roi_percentage`
- `missing_price_count`
- `missing_favourite_count`
- `missing_result_count`

Rules:

- Count only races with known favourite and final result in percentage
  denominators.
- Show missing favourite/result counts separately.
- Use pre-race odds favourite as the default statistic source.
- Calculate `$1` unit-stake returns only when the favourite has a known win
  price or labelled final dividend source.
- Keep summaries separable by `race_code` for thoroughbred, harness, and
  greyhound views.

#### `favourite_performance_by_starter_count`

A view aggregating favourite finish-position outcomes by final starter count.

Suggested fields:

- `race_code`
- `starter_count`
- `race_count`
- `known_favourite_count`
- `favourite_win_count`
- `favourite_second_count`
- `favourite_third_count`
- `favourite_win_percentage`
- `favourite_second_percentage`
- `favourite_third_percentage`
- `total_staked`
- `total_returned`
- `net_return`
- `average_return_per_1`
- `roi_percentage`
- `missing_price_count`
- `missing_favourite_count`
- `missing_result_count`

Rules:

- Group by `races.starter_count`, not declared runner count.
- Exclude scratched runners from starter counts.
- Keep small-sample denominators visible beside percentages.
- Keep return denominators visible and exclude races missing favourite price.

#### `favourite_performance_by_price_bucket`

A view aggregating favourite win outcomes by fixed-win favourite price band.

Suggested fields:

- `race_code`
- `course_name`
- `price_bucket_start`
- `price_bucket_end`
- `price_bucket_label`
- `race_count`
- `known_favourite_count`
- `favourite_win_count`
- `favourite_win_percentage`
- `total_staked`
- `total_returned`
- `net_return`
- `average_return_per_1`
- `roi_percentage`
- `missing_price_count`
- `missing_favourite_count`
- `missing_result_count`

Rules:

- Use 50c buckets: `$1.00-$1.49`, `$1.50-$1.99`, `$2.00-$2.49`, and onward.
- Include only favourites with a numeric selected price and final result in
  bucket denominators.
- Sort buckets by numeric lower bound.
- Keep small-sample denominators visible beside percentages.

## Design Notes

- Store source IDs separately from internal UUIDs because TAB, Form Guide, HRNZ, NZTR, and GRNZ use different IDs.
- Keep `raw jsonb` on source-derived tables so parsers can be fixed without losing historical context.
- Prefer append-only odds snapshots over updating a single current odds field.
- Store both declared field size and final starter count; scratchings matter for favourite performance analysis.
- Treat final results as mutable until the source status is final and at least one successful post-race fetch has been recorded.
- Do not silently merge result-page favourite rank into pre-race favourite statistics; expose it separately if used.
- Do not silently mix pre-race fixed-win prices with final dividends in return
  calculations; label the price source used for each return metric.
- Keep normalized source/raw tables server-side. The public client read surface
  should be app-facing read models such as `race_day_entries`,
  `insight_aggregates`, and current promotion snapshots.

## Football price-gap prospective predictions (2026-09-25)

`202609250001_football_price_gap_trial.sql` adds
`football_price_gap_predictions`, unique on experiment/league/source event/cohort.
It freezes forecast time, kickoff, source capture time, names, selected home/away
role, all three prices, gap, three probabilities, historical sample sizes and
training audit metadata (sorted input SHA-256, league sample, fitted weights and
fixed hyperparameters). Missing learned probabilities explicitly mean insufficient
history. RLS permits public reads and service-role writes only.

An insert/update trigger rejects late/backdated forecasts and changes to frozen
fields. Only outcome status, won, unit return and settlement time can change.
Settlement uses the frozen selected team and price with existing football result
flags. Team changes, non-standard settlement, or a corrected kickoff before
forecast generation exclude the record; missing/ambiguous results stay pending.
Reruns use insert-ignore and revisit settled rows to reflect source corrections.

`get_football_price_gap_summary` computes filtered full-history counts, returns,
model availability, Brier/log loss, paired market scores and calibration bins on
the server. Its optional date bounds use Pacific/Auckland kickoff dates; the first
UI exposes all collected dates. History pages never supply summary denominators.
Forward evaluation starts after collection. The separate reconstruction below
uses historical priced results for both chronological training and evaluation.
Existing league single prediction tables are unchanged.

### Historical backtest reconstruction (2026-09-25 correction)

`202609250002_football_price_gap_backtest.sql` adds `football_price_gap_backtests`
with the same price/probability/outcome shape and unique event/cohort key, but
without the forward-only insert trigger. `predicted_at = snapshot_at` denotes a
reconstructed cutoff; `created_at`/`training.backtest.generatedAt` record the real
build time. Required metadata labels the 24-hour assumed result delay and
unverified historical availability. These rows are settled reconstructions only.

Public users can read this table and `get_football_price_gap_backtest_summary`.
`202609250003_football_backtest_scoped_replace.sql` scopes replacement to the
named experiment to satisfy hosted PostgREST safe-update rules. Only service-role
callers can use `replace_football_price_gap_backtests` to
atomically replace the derived dataset after a complete source read. Constraints
roll back invalid replacements; a transaction lock and build-time check prevent
older concurrent builds overwriting newer ones. Source corrections can rebuild
historical predictions, which remain separate from immutable forward forecasts.

## Current football combined read contract (2026-09-25)

Current football recommendations now read `football_price_gap_predictions` for
all ten leagues and individual league scopes, replacing the legacy current
`*_single_predictions` screen readers. The latter tables and adapters remain
available to legacy consumers; no schema or generation contract changes.

Each of the six variation keys maps to exactly one cohort and probability column:
`gap_*` to `bucket_probability`, `market_*` to `market_probability`, and
`context_*` to `rich_probability`; `_exact` selects `exact_2`, `_plus` selects
`plus_2`. Only pending, unstarted forward forecasts with a finite selected
probability in [0,1] become recommendations. A null learned probability remains
unavailable, never a baseline fallback. Exact and cumulative cohorts overlap.

Reads page fully in stable kickoff/ID order before 20-row UI pagination, preserve
league/forecast/variation identity, and fail visibly if any page fails. Forecast
and price capture timestamps remain visible. Eligibility is rechecked while the
screen is open; kickoff removes a card. Historic backtest rows are never current
recommendations. These variations use existing forward settlement/history and
have no account-lock or notification mapping.

## Opponent-price cohort (2026-10-15)

Migration `202610150001_football_opponent_price_model.sql` adds
`opponent_3_50_plus` to both football stores under the existing experiment key.
It replaces the universal minimum gap with cohort-specific constraints:
new-cohort rows require `other_price >= 3.50` and nonnegative gap; existing
`exact_2`/`plus_2` rows still require gap >= 2, and exact rows retain gap < 2.5.
The existing `other_price > favourite_price` constraint rejects tied teams.
No existing rows, immutable-input guards, permissions or RPC signatures change.
The seventh UI variation maps to `market_probability`; cohort-filtered summary
RPCs support it unchanged. History reads now also return captured `other_price`.
Overlapping cohorts remain separate and must never be summed as distinct matches.

## Home-only cohort and blend metrics (2026-10-15)

Migration `202610150002_football_home_and_blend_trials.sql` admits
`home_opponent_3_50_plus` in forward/backtest tables only when `favourite_home`
is true and `other_price >= 3.50`. All prior cohort constraints remain intact.
The new home cohort freezes its own first eligible forecast and settles using
existing source-backed home/away/draw outcomes. It never backfills forward rows.

No blend probability column is needed: immutable market/bucket/rich components
uniquely determine their equal average. Both invoker summary RPCs return model
`blend`; SQL null propagation makes any missing component unavailable. Per-model
wins/staked/returned/net/ROI include only settled rows with that model available.
The app uses these denominators for blend returns; group-level coverage remains
visible, with non-selections explicitly identified in match history. Scoring,
paired-market scores and calibration use the same available probabilities.
RLS, grants, immutable-input triggers and atomic backtest replacement are unchanged.

### `model_shadow_forecasts`

Service-role-only forward research records for `football_draw_v1` and
`thoroughbred_favourite_v1`. Unique by model, source group and source event ID.
The table freezes event, capture and forecast times, source identity and quoted
prices, market baseline, nullable model estimate and training metadata. The
racing training metadata includes the applicable 50c price band, wins and sample.

The INSERT trigger requires a current pre-event timestamp. Retries ignore
existing keys. Reconciliation can update only outcome status, outcome class
and settlement time. Odds, baseline and model probabilities are stored in
separate columns. Anonymous and signed-in app users have no table grants.

`get_model_forecasts` is an anonymous/authenticated read RPC with explicit
model, view and league scope validation and 20-row pages. It projects event
labels, source prices, probabilities, sample and settlement, without exposing
training parameters, digests or internal source identities. Racing course,
country and race-number labels come from the linked saved selection. History
reports full-scope outcome counts and same-sample scores separately from page
rows. The forecast table retains its service-role-only grants.
