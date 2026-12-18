const TAB_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY_MS = 24 * 60 * 60 * 1000;

// Strip Cricket Australia's men's category suffix when comparing the two source spellings.
function teamKey(name) {
  return typeof name === "string" ? name.trim().replace(/\s+Men$/i, "").replace(/\s+/g, " ").toLowerCase() : "";
}

// An explicit fixture binds the TAB event to an independently verified first-ball time.
export function readBblFixture(input) {
  if (!input || typeof input !== "object") throw new Error("Provide a Cricket Australia fixture object.");
  const { matchId, tabEventId = null, matchNumber, season, venue, startsAt, fixtureDate, timeZone } = input;
  const { homeTeam, awayTeam } = input;
  if (!/^CA:\d+$/.test(matchId) || (tabEventId !== null && (typeof tabEventId !== "string" || !TAB_ID.test(tabEventId))) ||
      !Number.isInteger(matchNumber) || matchNumber < 1 || !/^\d{4}\/\d{2}$/.test(season) ||
      !teamKey(homeTeam) || !teamKey(awayTeam) || teamKey(homeTeam) === teamKey(awayTeam) ||
      typeof venue !== "string" || !venue.trim() || typeof timeZone !== "string" || !timeZone.trim() ||
      typeof startsAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(startsAt) ||
      !Number.isFinite(Date.parse(startsAt))) {
    throw new Error("Invalid Big Bash fixture identity, teams or UTC first-ball time.");
  }
  const localDate = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })
    .format(new Date(startsAt));
  if (fixtureDate !== localDate) throw new Error("The fixture date must match first ball in the venue timezone.");
  return {
    matchId, tabEventId: tabEventId?.toLowerCase() ?? null, matchNumber, season, venue: venue.trim(), fixtureDate,
    startsAt: new Date(startsAt).toISOString(),
    homeTeam: homeTeam.trim().replace(/\s+Men$/i, ""), awayTeam: awayTeam.trim().replace(/\s+Men$/i, ""),
  };
}

// Decode only positive source fractional odds from an active TAB entrant.
function entrantPrice(entrant) {
  const { numerator, denominator } = entrant?.price?.odds ?? {};
  if (!entrant?.id || entrant.isSuspended || !Number.isSafeInteger(numerator) || numerator <= 0 ||
      !Number.isSafeInteger(denominator) || denominator <= 0) {
    throw new Error("TAB NZ Match Betting includes a suspended or unpriced selection.");
  }
  return (numerator + denominator) / denominator;
}

// Accept one full-match Fixed Win market with two complete selections before the official first ball.
export function readBblTabMarket(fixture, event, markets, capturedAt) {
  const timestamp = Date.parse(capturedAt);
  const start = Date.parse(fixture.startsAt);
  const sourceId = event?.id?.replace(/^SportingEvent:/, "");
  if (!fixture.tabEventId || sourceId?.toLowerCase() !== fixture.tabEventId ||
      event?.competition?.name !== "Big Bash League") throw new Error("TAB NZ event identity does not match the Big Bash fixture.");
  if (!Number.isFinite(timestamp) || timestamp >= start || event.status !== "OPEN" ||
      event.bettingStatus !== "OPEN" || event.isLive || event.isInPlay ||
      (event.advertisedStart && Date.parse(event.advertisedStart) !== start)) {
    throw new Error("TAB NZ event must be open and verified before first ball.");
  }

  const candidates = markets.filter((market) => market.name === "Match Betting" && market.productType?.name === "Fixed Win" &&
    market.status === "OPEN" && !market.isSuspended);
  const [market] = candidates;
  const entrants = market?.entrants?.nodes;
  if (candidates.length !== 1 || !market.id || market.entrantCount !== 2 || !Array.isArray(entrants) || entrants.length !== 2) {
    throw new Error("Expected one complete two-way TAB NZ Match Betting market.");
  }
  const home = entrants.find((row) => teamKey(row.name) === teamKey(fixture.homeTeam));
  const away = entrants.find((row) => teamKey(row.name) === teamKey(fixture.awayTeam));
  const homePrice = entrantPrice(home);
  const awayPrice = entrantPrice(away);
  if (home.id === away.id) throw new Error("TAB NZ selections must have distinct source IDs.");

  return {
    tabEventId: fixture.tabEventId, marketId: market.id, homeEntrantId: home.id, awayEntrantId: away.id,
    homePrice, awayPrice, capturedAt: new Date(timestamp).toISOString(),
  };
}

// Preview the baseline under the same 24-hour window and equal-price rule as the freeze function.
export function previewBblForecast(fixture, market) {
  if (Date.parse(fixture.startsAt) - Date.parse(market.capturedAt) > DAY_MS || market.homePrice === market.awayPrice) return null;
  const favouriteIsHome = market.homePrice < market.awayPrice;
  return {
    favourite: favouriteIsHome ? fixture.homeTeam : fixture.awayTeam,
    price: Math.min(market.homePrice, market.awayPrice),
    probability: Math.max(market.homePrice, market.awayPrice) / (market.homePrice + market.awayPrice),
  };
}

// Match a Cricsheet revision using competition, season, fixture number, date and both team identities.
export function readBblResult(fixture, id, document) {
  const { info, meta } = document;
  const fixtureTeams = [fixture.homeTeam, fixture.awayTeam];
  const teams = info?.teams?.map(teamKey);
  if (!/^\d+$/.test(id) || !Number.isInteger(meta?.revision) || meta.revision < 1 ||
      info?.match_type !== "T20" || info.gender !== "male" || info.event?.name !== "Big Bash League" ||
      info.event.match_number !== fixture.matchNumber || String(info.season) !== fixture.season ||
      info.dates?.length !== 1 || info.dates[0] !== fixture.fixtureDate ||
      teams?.length !== 2 || !fixtureTeams.every((team) => teams.includes(teamKey(team)))) {
    throw new Error("Cricsheet result does not uniquely match the Cricket Australia fixture.");
  }

  const { winner, eliminator, result, method } = info.outcome ?? {};
  const sourceWinner = winner ?? (result === "tie" ? eliminator : undefined);
  const outcomeTeam = fixtureTeams.find((team) => sourceWinner && teamKey(team) === teamKey(sourceWinner));
  if ((sourceWinner && !outcomeTeam) || (winner && result && result !== "tie") ||
      (winner && eliminator && teamKey(winner) !== teamKey(eliminator))) {
    throw new Error("Cricsheet result contains a conflicting winner for the fixture.");
  }
  return {
    id, revision: meta.revision,
    kind: outcomeTeam ? "team_win" : result === "tie" ? "tie" : result === "no result" ? "no_result" : "unresolved",
    method: eliminator && outcomeTeam ? "Super Over" : method ?? null,
    winner: outcomeTeam ?? null,
  };
}
