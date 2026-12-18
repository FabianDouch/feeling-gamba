import { readFile } from "node:fs/promises";
import { basename } from "node:path";
import { createClient, loadEnv } from "./refresh-football-price-gap-trial.mjs";
import { fetchTabGraphql } from "./lib/tab-graphql.mjs";
import { marketsFromGroups, TAB_SPORTS_OPERATIONS } from "./lib/tab-sports-markets.mjs";
import { previewBblForecast, readBblFixture, readBblResult, readBblTabMarket } from "./lib/cricket-bbl.mjs";

// Read the public TAB event's top markets directly while competition discovery remains unverified.
async function captureBbl(fixture) {
  if (!fixture.tabEventId || Date.parse(fixture.startsAt) <= Date.now()) {
    throw new Error("Capture requires a verified TAB NZ event ID and a future first-ball time.");
  }
  const result = await fetchTabGraphql(
    { source: "TAB NZ Big Bash", endpoint: "https://api.tab.co.nz/gql/router" },
    "SportingEventScreenV2", "", { eventId: fixture.tabEventId },
    { accept: "application/json", origin: "https://www.tab.co.nz", referer: "https://www.tab.co.nz/", "graphql-client-name": "sportsbook" },
    { persistedHash: TAB_SPORTS_OPERATIONS.SportingEventScreenV2, failureFile: "" },
  );
  const screen = result.data?.sportingEventScreen;
  const topGroups = screen?.marketTypeGroupsContainers?.filter(({ name }) => name === "Top Markets");
  if (topGroups?.length !== 1 || !Array.isArray(topGroups[0].marketTypeGroups)) {
    throw new Error("TAB NZ event detail has no verified Top Markets group.");
  }
  return readBblTabMarket(fixture, screen.event, marketsFromGroups(topGroups[0].marketTypeGroups), new Date().toISOString());
}

// Default to a read-only preview. Explicit writes call the service-role-only database functions.
async function main() {
  const [operation, ...args] = process.argv.slice(2);
  const flags = new Map(args.map((arg) => arg.split(/=(.*)/s).slice(0, 2)));
  const fixtureFile = flags.get("--fixture");
  const resultFile = flags.get("--result");
  const write = flags.has("--write");
  const validFlags = new Set(["--fixture", "--result", "--write", "--dry-run"]);
  if (!["capture", "settle"].includes(operation) || !fixtureFile || [...flags.keys()].some((flag) => !validFlags.has(flag)) ||
      flags.size !== args.length || (write && flags.has("--dry-run")) ||
      (operation === "settle" ? !resultFile || !/^\d+\.json$/.test(basename(resultFile)) : flags.has("--result"))) {
    throw new Error("Usage: cricket:bbl -- capture|settle --fixture=<file> [--result=<Cricsheet match ID.json>] [--dry-run|--write]");
  }
  const fixture = readBblFixture(JSON.parse(await readFile(fixtureFile, "utf8")));
  const market = operation === "capture" ? await captureBbl(fixture) : null;
  const outcome = operation === "settle"
    ? readBblResult(fixture, basename(resultFile, ".json"), JSON.parse(await readFile(resultFile, "utf8"))) : null;
  if (outcome && Date.parse(fixture.startsAt) >= Date.now()) throw new Error("Settlement requires a past fixture.");

  if (!write) {
    console.log(JSON.stringify({ dryRun: true, fixture, market, forecast: market && previewBblForecast(fixture, market), outcome }, null, 2));
    return;
  }
  await loadEnv();
  const url = process.env.SUPABASE_URL ?? process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.FEELING_GAMBA_SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase URL and service-role key are required for writes.");
  const client = createClient(url, key);
  const response = market
    ? await client.request("rpc/capture_cricket_bbl", {}, "POST", { p_fixture: fixture, p_market: market })
    : await client.request("rpc/settle_cricket_bbl", {}, "POST", { p_fixture: fixture, p_result: outcome });
  if (response?.status === "schedule_conflict") throw new Error("Fixture schedule changed. The stored match is marked for review.");
  console.log(JSON.stringify(response, null, 2));
}

main().catch((error) => { console.error(error.message); process.exitCode = 1; });
