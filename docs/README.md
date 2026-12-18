# Feeling Gamba Docs

Feeling Gamba is an Expo + Supabase app for tracking racing favourites and outcomes across thoroughbred, harness, and greyhound races, starting with New Zealand domestic tracks and expanding into Australian and Hong Kong domestic-region coverage for promotion analysis.

## Documents

- [MVP plan](./mvp-plan.md)
- [Plan of attack](./plan-of-attack.md)
- [Statistics plan](./architecture/statistics-plan.md)
- [Application architecture](./architecture/application-architecture.md)
- [Application architecture source](./architecture/application-architecture.yaml)
- [Rendered architecture diagram](./architecture/application-architecture.html)
- [Information architecture](./architecture/information-architecture.md)
- [Information architecture source](./architecture/information-architecture.yaml)
- [Rendered information architecture diagram](./architecture/information-architecture.html)
- [Information architecture diagram PNG](./architecture/information-architecture.png)
- [Information architecture diagram JPEG](./architecture/information-architecture.jpg)
- [Architecture diagram PDF](./architecture/application-architecture.pdf)
- [Architecture diagram PNG](./architecture/application-architecture.png)
- [Architecture diagram JPEG](./architecture/application-architecture.jpg)
- [Supabase data model](./architecture/data-model.md)
- [Scheduled ingestion plan](./architecture/ingestion-plan.md)
- [Standalone iOS delivery plan](./architecture/mobile-delivery-plan.md)
- [Pilot tracks](./architecture/pilot-tracks.md)
- [TAB API notes](./integrations/tab-api.md)
- [Betcha API notes](./integrations/betcha-api.md)
- [UFC data source validation](./integrations/ufc-data-sources.md)
- [PFL data source validation](./integrations/pfl-data-sources.md)
- [NRL data source validation](./integrations/nrl-data-sources.md)
- [NPC rugby data source validation](./integrations/npc-data-sources.md)
- [UEFA Champions League data source validation](./integrations/ucl-data-sources.md)
- [English Premier League data source validation](./integrations/epl-data-sources.md)
- [Spanish La Liga data source validation](./integrations/laliga-data-sources.md)
- [Additional football league data source validation](./integrations/additional-football-leagues-data-sources.md)
- [Tennis data source validation](./integrations/tennis-data-sources.md)
- [NFL data source validation](./integrations/nfl-data-sources.md)
- [Cricket data source validation](./integrations/cricket-data-sources.md)
- [TAB Form Guide notes](./integrations/tab-form-guide.md)
- [HRNZ notes](./integrations/hrnz.md)
- [Race ID discovery notes](./integrations/race-id-discovery.md)
- [NPC rugby feature plan](./branches/features/npc-rugby/npc-rugby_plan.md)
- [UEFA Champions League feature plan](./branches/features/uefa-champions-league/uefa-champions-league_plan.md)
- [English Premier League feature plan](./branches/features/english-premier-league/english-premier-league_plan.md)
- [Spanish La Liga feature plan](./branches/features/spanish-la-liga/spanish-la-liga_plan.md)
- [Additional football leagues feature plan](./branches/features/additional-football-leagues/additional-football-leagues_plan.md)
- [Tennis insights feature plan](./branches/features/tennis-insights/tennis-insights_plan.md)
- [Football draw insights feature plan](./branches/features/football-draw-insights/football-draw-insights_plan.md)
- [Shared Sport → League navigation plan](./branches/features/shared-sport-league-navigation/shared-sport-league-navigation_plan.md)
- [Football price-gap trial plan](./branches/features/football-price-gap-trial/football-price-gap-trial_plan.md)
- [Cricket insights and predictions feature plan](./branches/features/cricket-insights/cricket-insights_plan.md)

## Current MVP Goal

Build a daily process that records each configured NZ, Australian comparison, and Hong Kong domestic-region race, the favourite runner, the runner marked as TAB/Betcha market mover where available, the final result, and available payout/dividend data.

The app should start as a reliable data log before adding advanced betting analysis. A promotions/recommendations view is now in scope for source-backed TAB/Betcha racing promotions, current race-card facts, and historical statistical signals only.

The first statistics target uses all collected historical data starting from the initial collection start date, which was chosen at roughly six months before project start. The dataset should keep expanding as new race days are collected rather than being capped to a rolling six-month window. It should show favourite win, 2nd, and 3rd percentages overall, by final starter count, by country, by track, and by 50c favourite price bucket, plus `$1` unit-stake return metrics split by racing discipline.

Signed-in account features include saved favourite tracks, manual promo-bet
tracking, locking the user's current win-percentage multi recommendation before
the prediction finalisation cutoff, generic current prediction view locks before
the selected sport's cutoff, and a manual balance ledger
for initial balance, deposits, withdrawals, balance updates, and balance
history. Signed-in users can also favourite prediction models for a mobile
notification after that model finalises with active current predictions. These
account features must not provide stake sizing, bankroll
guidance, account scraping, or automated wagering.
