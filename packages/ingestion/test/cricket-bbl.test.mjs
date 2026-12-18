import assert from "node:assert/strict";
import { test } from "node:test";
import { previewBblForecast, readBblFixture, readBblResult, readBblTabMarket } from "../scripts/lib/cricket-bbl.mjs";

const fixtureInput = {
  matchId: "CA:40723", tabEventId: "9e5cca67-3774-4b4d-9eeb-6d14c9729b37", season: "2026/27", matchNumber: 5,
  homeTeam: "Melbourne Stars Men", awayTeam: "Adelaide Strikers Men", venue: "MCG", fixtureDate: "2026-12-18",
  timeZone: "Australia/Melbourne", startsAt: "2026-12-18T08:15:00Z",
};
const fixture = readBblFixture(fixtureInput);
const event = { id: `SportingEvent:${fixture.tabEventId}`, competition: { name: "Big Bash League" }, status: "OPEN", bettingStatus: "OPEN" };
const captureTime = "2026-12-18T04:00:00.000Z";
const market = {
  id: "market", name: "Match Betting", productType: { name: "Fixed Win" }, status: "OPEN", entrantCount: 2,
  entrants: { nodes: [
    { id: "stars", name: "Melbourne Stars", price: { odds: { numerator: 93, denominator: 100 } } },
    { id: "strikers", name: "Adelaide Strikers", price: { odds: { numerator: 17, denominator: 20 } } },
  ] },
};

test("TAB NZ pilot matches both sides and normalizes decimal odds across one complete market", () => {
  const capture = readBblTabMarket(fixture, event, [market], captureTime);
  assert.equal(capture.homePrice, 1.93);
  assert.equal(capture.awayPrice, 1.85);
  assert.deepEqual(previewBblForecast(fixture, capture), {
    favourite: "Adelaide Strikers", price: 1.85, probability: 1.93 / (1.93 + 1.85),
  });
  assert.equal(previewBblForecast(fixture, { ...capture, homePrice: 1.85 }), null);
  assert.equal(previewBblForecast(fixture, { ...capture, capturedAt: "2026-12-16T08:00:00.000Z" }), null);
});

test("cutoff, source identity, venue date and incomplete markets fail before capture", () => {
  assert.throws(() => readBblFixture({ ...fixtureInput, fixtureDate: "2026-12-17" }), /fixture date/);
  assert.throws(() => readBblTabMarket(fixture, event, [market], fixture.startsAt), /before first ball/);
  assert.throws(() => readBblTabMarket(fixture, { ...event, status: "LIVE" }, [market], captureTime), /before first ball/);
  assert.throws(() => readBblTabMarket(fixture, { ...event, advertisedStart: "2026-12-19T08:15:00Z" }, [market], captureTime), /before first ball/);
  assert.throws(() => readBblTabMarket(fixture, { ...event, competition: { name: "Super Smash" } }, [market], captureTime), /identity/);
  assert.throws(() => readBblTabMarket(fixture, event, [market, market], captureTime), /two-way/);
  const incomplete = structuredClone(market);
  incomplete.entrants.nodes[0].isSuspended = true;
  assert.throws(() => readBblTabMarket(fixture, event, [incomplete], captureTime), /suspended/);
});

test("Cricsheet retains official win, DLS, Super Over, tie and no-result outcomes separately", () => {
  const document = {
    meta: { revision: 1 },
    info: {
      match_type: "T20", gender: "male", season: "2026/27", dates: [fixture.fixtureDate], event: { name: "Big Bash League", match_number: 5 },
      teams: ["Adelaide Strikers", "Melbourne Stars"], outcome: { winner: "Adelaide Strikers" },
    },
  };
  assert.deepEqual(readBblResult(fixture, "1545502", document), {
    id: "1545502", revision: 1, kind: "team_win", method: null, winner: "Adelaide Strikers",
  });
  document.info.outcome = { winner: "Adelaide Strikers", method: "D/L" };
  assert.equal(readBblResult(fixture, "1545502", document).method, "D/L");
  document.info.outcome = { result: "tie", eliminator: "Melbourne Stars" };
  assert.equal(readBblResult(fixture, "1545502", document).winner, "Melbourne Stars");
  assert.equal(readBblResult(fixture, "1545502", document).method, "Super Over");
  document.info.outcome = { result: "tie" };
  assert.equal(readBblResult(fixture, "1545502", document).kind, "tie");
  document.info.outcome = { result: "no result" };
  assert.equal(readBblResult(fixture, "1545502", document).kind, "no_result");
  document.info.outcome = { result: "no result", winner: "Melbourne Stars" };
  assert.throws(() => readBblResult(fixture, "1545502", document), /conflicting winner/);
  assert.throws(() => readBblResult({ ...fixture, matchNumber: 6 }, "1545502", document), /uniquely match/);
});
