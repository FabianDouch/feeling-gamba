# Cricket Insights, Predictions and Prediction History

## 🚀 Implementation Slices

| Slice | Status | Outcome / evidence |
| --- | --- | --- |
| [S1 Verify data and rules](#s1-verify-data-and-rules) | Complete | TAB NZ prices and the browser's discovery response are verified. An explicit event ID works in the read-only match-detail feed. A standalone replay of the competition list still returns an empty body. |
| [S2 Deliver a cricket pilot](#s2-deliver-a-cricket-pilot) | Awaiting approval | The bounded pilot passed live source dry runs, isolated settlement checks, and Chrome verification of all three views against local PostgreSQL and PostgREST. |
| [S3 Expand cricket coverage](#s3-expand-cricket-coverage) | Planned | International T20Is, ODIs and Tests, Big Bash and Super Smash, with format-wide filters and visible coverage. |
| [S4 Evaluate cricket models and backfill](#s4-evaluate-cricket-models-and-backfill) | Planned | Historical replay where verified odds exist, and evidence for any learned model. |

**Current:** The local Big Bash pilot is verified. **Next:** Decide where to activate the manual pilot. Reliable standalone listing discovery is the prerequisite for scheduled capture. **Updated:** 2026-12-18 NZ.

## 🎯 Scope and navigation

Add **Cricket** to the shared sport selector. For Cricket, label the second row **Scope** because it contains formats and competitions. Default to **All Cricket**, remember the selected scope across all three views, and keep each view's date and model controls local. Combined lists show match format, competition or series, and men's or women's category on each row.

| Cricket scope | Matches included |
| --- | --- |
| **All Cricket** | Every supported cricket match, once. |
| **All T20** | T20Is, Big Bash, Super Smash and any later supported T20 competitions. |
| **All One-Day** | Every supported 50-over match. Starts with ODIs. |
| **All Tests** | All supported Test internationals, including multi-day women's Tests. |
| **All Internationals** | T20Is, ODIs and Tests across supported bilateral series and ICC tournaments. |
| **T20 Internationals** and **One-Day Internationals** | Individual international format scopes. All Tests serves as the Test international scope. |
| **Big Bash** and **Women's Big Bash** | Australia's BBL and WBBL, with separate competition identities. |
| **Super Smash** | New Zealand's men's and women's competitions, with a clear category label and separate underlying identities. |

Launch targets include men's and women's matches wherever the fixture, result and market sources support them. Prioritise Black Caps and White Ferns coverage when validating internationals. Consider IPL next, then Women's Premier League or other domestic competitions based on comparable source coverage. Future domestic one-day competitions belong under All One-Day. The Hundred and domestic multi-day matches would need their own format classification.

Match predictions start with **Singles → Win %** for the shorter-priced team when there is a unique team favourite. Test draw odds are a separate outcome in the same three-way market.

| View | Proposed behaviour |
| --- | --- |
| **Insights** | Show match and sample counts, official outcome breakdowns, favourite win rate and odds buckets for matches with captured prices, and notional $1 results where settlement is verified. Show the number of unpriced matches and label partial coverage. |
| **Predictions** | Show upcoming pre-match Win % singles from frozen forecasts, ordered by start time. Start with **Market odds** and show the selection, market probability, captured price and capture time. Show Test draw probability where a verified three-way market exists. |
| **Prediction History** | Show saved forecasts and their settlement, with date and scope filters. Include full-scope sample sizes, win rate and available model scores. Add a separate **Historical backtest** source when qualifying pre-match price history is confirmed. Use the match's first-day start date in Pacific/Auckland for date filters. |

## 🛠️ Implementation plan

### S1 Verify data and rules

The [cricket integration evidence](../../../integrations/cricket-data-sources.md) records the coverage matrix, read-only probes and settlement sources. The user confirmed TAB NZ prices are required, which supersedes the proposed Sportsbet pilot. Chrome showed three upcoming matches on TAB NZ's **Big Bash League** page, and the public detail request for Melbourne Stars vs Adelaide Strikers returned the same two-way **Match Betting** Fixed Win prices. Four earlier official results agreed with Cricsheet.

Chrome's public competition request returns event IDs, advertised first-ball times and primary markets. Replaying the observed query as a standalone public request returned an empty HTTP 200 response, consistent with the earlier list probes. Use explicit TAB event IDs matched to Cricket Australia fixtures for S2. Verify repeatable standalone event discovery before scheduling capture. Recheck Super Smash markets around the 27 December opening fixtures, and verify Test first-day cutoffs and three-way prices before enabling Test predictions.

### S2 Deliver a cricket pilot

Pilot **Big Bash League** with TAB NZ **Match Betting** Fixed Win prices. Use Cricket Australia match IDs and first-ball times for fixtures and Cricsheet as the initial structured result source. Reuse `sportLeagueScope.ts`, `SportLeagueSelector` and football's frozen-forecast and server-side history patterns. Put cricket's outcome and forecast logic behind a cricket-specific read contract.

Start with an explicit TAB event ID paired with the verified Cricket Australia match ID. Validate the first-ball time and pre-match state, capture and freeze the forecast in a dry run, and exercise settlement against an official result. Use this path to verify all three screens before enabling any schedule. Preserve the source identities when automated discovery is added.

- **Match identity.** Store one canonical match with format, competition, season/series, category, teams, venue, first start time, actual start/end where available, official outcome and source references. Link market and result IDs with persistent mappings. When IDs cannot be linked directly, require a unique match on competition/category, teams, start window and series match number where available. Record ambiguous fixtures for review. This covers repeat touring fixtures at the same venue and overlapping sources for ICC tournaments.
- **Odds and forecasts.** Retain timestamped TAB NZ pre-match snapshots and freeze the first eligible forecast per match, market and model version. Validate the 24-hour start window and 60-minute freshness defaults against the capture cadence. Reject in-play, stale, incomplete and post-start markets. Use verified, same-market normalized implied probabilities across the complete selection set. Label two-way win probability as conditional on an official team winner. Retain TAB event, market and entrant IDs. Keep the original forecast inputs immutable through reruns and corrections.
- **Result and settlement.** Store the sporting outcome separately from market settlement. Support team wins, Test draws, ties, no results, abandoned/void, and pending or unresolved matches. Accept official DLS and Super Over winners when the captured market's rules use them. Handle dead heats only where the source rules and outcome confirm the payout. Unknown settlement stays visible and excluded from scoring and return denominators. A Test stays pending until an official final result and leaves Predictions at its first start.
- **Scheduled and app reads.** Chain generation to a successful market capture and reconcile through an independent result refresh. Start with dry runs and measure result lag before setting the schedule. Enable scheduled capture after competition discovery works reliably. Keep raw provider payloads private and expose the app's scoped rows and aggregates through read-only contracts. Use idempotent upserts and log unpriced, unmatched and unresolved counts. Read scoped aggregates before paging. Distinguish no fixtures, unavailable coverage, stale data and read failure in all three views.

The pilot migration stores men's BBL fixtures and TAB NZ price snapshots. An immutable first eligible snapshot supplies the Market odds forecast. The Expo app uses the same read RPC for All Cricket, All T20 and Big Bash. It shows the other cricket scopes as unavailable until their data is verified. Current forecasts leave Predictions at first ball, while History retains their original probabilities and prices.

On 18 December 2026 NZ, the live capture dry run matched TAB NZ's Melbourne Stars vs Adelaide Strikers market to `CA:40723` and calculated a 51.06% conditional win probability for the shorter-priced team at 1.85. A separate live result dry run matched Cricsheet `1545498` to `CA:40719` and confirmed Perth Scorchers won. The isolated database test verified a same-fixture capture-to-settlement cycle with a controlled fixture. [Operator instructions](../../../architecture/ingestion-plan.md#manual-cricket-big-bash-pilot)

Both verified source records were written to disposable local PostgreSQL through the CLI. Chrome showed two matches in Insights with one priced, the active TAB NZ forecast in Predictions, and the same forecast pending in Prediction History with NZ date filters. All T20 stayed selected when switching views, and All One-Day showed the pilot coverage message. The upcoming live fixture's actual settlement and hosted activation remain pending.

### S3 Expand cricket coverage

Add T20Is, ODIs, Tests, Super Smash and WBBL through the same match and market contracts. Enable priced insights and predictions per competition once the source pair and settlement rules pass S1 checks. Where only results are usable, show official-result insights and a clear odds or forecast unavailable state. Validate at least one real two-way and one real three-way market before making both available in the app.

All Cricket and the format-wide options are filters over the same matches. Compute combined metrics from distinct eligible records and summed counts or return amounts, with format breakdowns and separate metrics where market or scoring contracts differ. Keep home/away splits out of the first model until genuine home and neutral venue roles can be verified consistently. Update the canonical information architecture, architecture and ingestion docs as slices land, and regenerate affected diagrams or mark them for regeneration.

### S4 Evaluate cricket models and backfill

Once timestamped pre-match odds and compatible settled results exist, reconstruct historical forecasts separately from the saved forward forecasts. Use chronological holdouts and training results known before each forecast timestamp. Where a historical result has no reliable availability timestamp, use a documented conservative post-completion lag only when completion time is reliable. Test match day one cannot serve as the completion proxy. Preserve source, capture time, assumptions and exclusions for every reconstruction.

Compare the market baseline against a cricket-specific historical price or price-gap model and, if samples support it, a calibrated variant. Learn and report by format and compatible market type, keeping competition/category samples visible. Evaluate on the same fixtures using Brier score, log loss and calibration, with an explicit minimum sample rule before showing learned probabilities. Publish a learned variant only after an out-of-sample comparison supports it. Otherwise keep the market baseline and an insufficient-data state for the learned model. Fixture-only history can populate result insights immediately; priced insights and backtests require recorded pre-match odds.

## 🧪 Validation plan

- **Source evidence.** Report fixture, priced, matched and settled counts per competition, format and category. Cover a normal win, official DLS winner, Super Over, unresolved tie, rain abandonment, postponed match and a live multi-day Test that later draws.
- **Storage and reads.** Check repeat fixture matching, duplicate provider IDs, replayed capture jobs, corrected start and result records, late-forecast rejection, access policies and full-scope totals before pagination. Verify odds from different bookmakers and different market contracts stay distinguishable.
- **Model and history.** Check complete two-way and three-way normalization, missing prices, dead heat/void accounting, frozen forecasts, excluded denominators, and chronological training across start and completion times. Verify that only saved forward forecasts appear in Predictions.
- **App.** Check all scope memberships, unique rows, shared scope when switching views, date/pagination resets, honest empty and partial states, and regression coverage for existing football and other sports navigation on web and mobile. Run repository `npm test`, `npm run typecheck` and `npm run lint` with the app changes.
