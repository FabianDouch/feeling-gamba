import { useEffect, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { DateRangeFilter } from "../components/DateRangeFilter";
import { fetchCricketPilot, type CricketEntry, type CricketPilotResult, type CricketView } from "../data/supabaseCricket";
import { getLeagueLabel, type LeagueScope } from "../navigation/sportLeagueScope";

const pageSize = 20;
const activeScopes: readonly LeagueScope[] = ["all_cricket", "all_cricket_t20", "cricket_bbl"];
const titles = {
  insights: "Cricket Insights", predictions: "Cricket Predictions", history: "Cricket Prediction History",
};
const emptyMessages = {
  insights: "No Big Bash matches have been imported yet.",
  predictions: "No upcoming Big Bash forecasts have been captured from TAB NZ.",
  history: "No Big Bash forecasts were saved in this date range.",
};
const nzDateTime = new Intl.DateTimeFormat("en-NZ", { dateStyle: "medium", timeStyle: "short", timeZone: "Pacific/Auckland" });

// Route only the verified Big Bash scopes, keeping later competitions visible as unavailable.
export function CricketPilotScreen({ league, view }: { league: LeagueScope; view: CricketView }) {
  if (!activeScopes.includes(league)) return <View style={styles.section}>
    <Text style={styles.title}>{getLeagueLabel(league)}</Text>
    <Text style={styles.note}>Available coverage starts with the men's Big Bash League pilot.</Text>
  </View>;
  return <CricketPilotData key={`${league}:${view}`} view={view} />;
}

// Keep date and page state local to each view and retire forecasts when first ball is due.
function CricketPilotData({ view }: { view: CricketView }) {
  const [range, setRange] = useState({ fromDate: "", toDate: "" });
  const [page, setPage] = useState(0);
  const [reload, setReload] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; result?: CricketPilotResult; error?: string }>();
  const { fromDate, toDate } = range;
  const requestKey = `${page}:${fromDate}:${toDate}:${reload}`;
  const data = loaded?.key === requestKey ? loaded.result : undefined;
  const error = loaded?.key === requestKey ? loaded.error : undefined;
  const dates = loaded?.result?.dates ?? [];

  useEffect(() => {
    let cancelled = false;
    fetchCricketPilot(view, page, fromDate || null, toDate || null).then((result) => {
      if (!cancelled) setLoaded({ key: requestKey, result });
    }).catch((reason: unknown) => {
      if (!cancelled) setLoaded({ key: requestKey, error: reason instanceof Error ? reason.message : "Unable to load cricket." });
    });
    return () => { cancelled = true; };
  }, [view, page, fromDate, toDate, requestKey]);

  useEffect(() => {
    if (view !== "predictions" || !data?.entries[0]) return;
    const firstBall = Date.parse(data.entries[0].starts_at);
    const timer = setTimeout(() => { setPage(0); setReload((value) => value + 1); }, Math.max(0, firstBall - Date.now()));
    return () => clearTimeout(timer);
  }, [view, data]);

  // Keep the date range in ascending order and restart paging after filter changes.
  function changeDate(key: "fromDate" | "toDate", value: string) {
    setPage(0);
    setRange((current) => {
      const next = { fromDate: current.fromDate || dates[0], toDate: current.toDate || dates[dates.length - 1], [key]: value };
      if (next.fromDate > next.toDate) next[key === "fromDate" ? "toDate" : "fromDate"] = value;
      return next;
    });
  }

  // Refresh from the first page so newer forecasts or corrections are immediately visible.
  function refresh() {
    setPage(0);
    setReload((value) => value + 1);
  }

  // Link the source attribution to Cricsheet's data licence on result views.
  function openResultLicence() {
    void Linking.openURL("https://cricsheet.org/licensing/");
  }

  const total = data?.summary.total ?? 0;
  return <View style={styles.section}>
    <View style={styles.row}>
      <View>
        <Text accessibilityRole="header" style={styles.title}>{titles[view]}</Text>
        <Text style={styles.note}>Big Bash League · Men's T20 · TAB NZ</Text>
      </View>
      <Pressable accessibilityRole="button" onPress={refresh} style={styles.button}>
        <Text style={styles.buttonText}>Refresh</Text>
      </Pressable>
    </View>
    {view !== "predictions" ? <Text style={styles.note}>Match results from{" "}
      <Text accessibilityRole="link" onPress={openResultLicence} style={styles.sourceLink}>Cricsheet</Text>.
    </Text> : null}
    {view !== "insights" ? <Text style={styles.label}>Singles · Win % · Market odds</Text> : null}
    {view === "predictions" ? <Text style={styles.note}>Market-implied win probability applies when the match has an official winner.</Text> : null}
    {view === "history" && dates.length > 0 ? <DateRangeFilter
      fromDate={fromDate || dates[0]} toDate={toDate || dates[dates.length - 1]}
      options={dates.map((date) => ({ value: date, label: date }))}
      windowLabel="Forecast match dates in New Zealand time"
      onChange={changeDate} onReset={() => { setRange({ fromDate: "", toDate: "" }); setPage(0); }}
    /> : null}
    {error ? <Text accessibilityRole="alert" style={styles.note}>{error}</Text> : !data
      ? <Text accessibilityLiveRegion="polite" style={styles.note}>Loading Big Bash…</Text> : <>
        {view !== "predictions" ? <CricketMetrics data={data} view={view} /> : null}
        {total === 0 ? <Text style={styles.note}>{emptyMessages[view]}</Text> : null}
        {data.entries.map((entry) => <CricketMatch key={entry.match_id} entry={entry} view={view} />)}
        {total > pageSize || page > 0 ? <View style={styles.row}>
          <Pressable accessibilityRole="button" disabled={page === 0} onPress={() => setPage((value) => value - 1)} style={styles.button}>
            <Text style={[styles.buttonText, page === 0 && styles.disabled]}>Previous</Text>
          </Pressable>
          <Text style={styles.note}>Page {page + 1} of {Math.max(1, Math.ceil(total / pageSize))}</Text>
          <Pressable accessibilityRole="button" disabled={(page + 1) * pageSize >= total} onPress={() => setPage((value) => value + 1)} style={styles.button}>
            <Text style={[styles.buttonText, (page + 1) * pageSize >= total && styles.disabled]}>Next</Text>
          </Pressable>
        </View> : null}
      </>}
  </View>;
}

// Present separate official outcome counts and price-backed forecast denominators.
function CricketMetrics({ data, view }: { data: CricketPilotResult; view: CricketView }) {
  const s = data.summary;
  const returnLabel = s.units_returned === null ? "—" : `$${s.units_returned.toFixed(2)}`;
  return <View style={styles.metrics}>
    {view === "insights" ? <>
      <Text style={styles.label}>{s.total} matches · {s.priced} priced · {s.total - s.priced} unpriced</Text>
      <Text style={styles.note}>{s.team_wins} official wins · {s.ties} ties · {s.no_results} no results · {s.pending} pending · {s.unresolved} unresolved</Text>
    </> : <Text style={styles.label}>{s.forecasts} saved {s.forecasts === 1 ? "forecast" : "forecasts"} · {s.scored} scored</Text>}
    {s.scored > 0 ? <Text style={styles.note}>
      Favourite wins {s.favourite_wins}/{s.scored} ({(100 * s.favourite_wins / s.scored).toFixed(1)}%) · {returnLabel} total return at $1 per scored forecast
    </Text> : <Text style={styles.note}>Win rate and returns appear once an eligible forecast has an official winner.</Text>}
    {view === "history" && s.brier !== null ? <Text style={styles.note}>Brier {s.brier.toFixed(4)} · Log loss {s.log_loss?.toFixed(4)}</Text> : null}
    {view === "history" && s.forecasts > s.scored ? <Text style={styles.note}>{s.forecasts - s.scored} pending or excluded from performance</Text> : null}
    {data.buckets.length > 0 ? <Text style={styles.label}>Favourite price buckets</Text> : null}
    {data.buckets.map((bucket) => <Text key={bucket.price_from} style={styles.note}>
      ${bucket.price_from.toFixed(2)}–${(bucket.price_from + 0.49).toFixed(2)} · {bucket.wins}/{bucket.sample} wins
    </Text>)}
  </View>;
}

// Keep official outcomes and the frozen selection visible together in history.
function CricketMatch({ entry, view }: { entry: CricketEntry; view: CricketView }) {
  const resultLabel = entry.schedule_conflict ? "Schedule needs review"
    : entry.result_kind === "team_win" ? `${entry.winner} won${entry.result_method ? ` (${entry.result_method})` : ""}`
    : { pending: "Result pending", tie: "Official tie", no_result: "No result", unresolved: "Outcome needs review" }[entry.result_kind];
  return <View style={styles.match}>
    <Text style={styles.label}>{entry.home_team} vs {entry.away_team}</Text>
    <Text style={styles.note}>Big Bash · Men's T20 · {nzDateTime.format(new Date(entry.starts_at))} NZ</Text>
    <Text style={styles.note}>{entry.venue}</Text>
    {entry.probability !== null && entry.favourite_price !== null ? <>
      <Text style={styles.label}>{entry.favourite} · {(100 * entry.probability).toFixed(1)}% · ${entry.favourite_price.toFixed(2)}</Text>
      {entry.captured_at ? <Text style={styles.note}>TAB NZ · {nzDateTime.format(new Date(entry.captured_at))} NZ capture</Text> : null}
    </> : view === "insights" ? <Text style={styles.note}>No frozen forecast</Text> : null}
    {view !== "predictions" ? <Text style={styles.note}>{resultLabel}{entry.won === true ? " · Forecast won" : entry.won === false ? " · Forecast lost" : ""}</Text> : null}
  </View>;
}

const styles = StyleSheet.create({
  section: { backgroundColor: "#fff", borderColor: "#d7dce7", borderWidth: 1, borderRadius: 8, padding: 16, gap: 14 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 },
  title: { color: "#18202f", fontSize: 20, fontWeight: "900" },
  label: { color: "#18202f", fontSize: 14, fontWeight: "800" },
  note: { color: "#475467", fontSize: 13, lineHeight: 19 },
  sourceLink: { textDecorationLine: "underline" },
  button: { borderColor: "#d7dce7", borderWidth: 1, borderRadius: 6, paddingVertical: 9, paddingHorizontal: 12 },
  buttonText: { color: "#344054", fontSize: 13, fontWeight: "800" },
  disabled: { color: "#98a2b3" },
  metrics: { backgroundColor: "#f8fafc", padding: 12, borderRadius: 6, gap: 5 },
  match: { borderTopColor: "#e4e7ec", borderTopWidth: 1, paddingTop: 12, gap: 4 },
});
