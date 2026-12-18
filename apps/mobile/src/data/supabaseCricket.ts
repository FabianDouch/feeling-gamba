import { publicEnv } from "../config/env";

export type CricketView = "insights" | "predictions" | "history";

export type CricketEntry = {
  match_id: string;
  home_team: string;
  away_team: string;
  starts_at: string;
  venue: string;
  result_kind: "pending" | "team_win" | "tie" | "no_result" | "unresolved";
  result_method: string | null;
  schedule_conflict: boolean;
  winner: string | null;
  favourite: string | null;
  favourite_price: number | null;
  probability: number | null;
  captured_at: string | null;
  won: boolean | null;
};

export type CricketPilotResult = {
  entries: CricketEntry[];
  dates: string[];
  buckets: { price_from: number; sample: number; wins: number }[];
  summary: {
    total: number;
    priced: number;
    forecasts: number;
    pending: number;
    team_wins: number;
    ties: number;
    no_results: number;
    unresolved: number;
    scored: number;
    favourite_wins: number;
    units_returned: number | null;
    brier: number | null;
    log_loss: number | null;
  };
};

// Read full-scope metrics and a bounded page through the public cricket RPC.
export async function fetchCricketPilot(view: CricketView, page: number, from: string | null, to: string | null): Promise<CricketPilotResult> {
  if (!publicEnv.supabaseUrl || !publicEnv.supabaseKey) throw new Error("Supabase is not configured.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(new URL("/rest/v1/rpc/get_cricket_bbl_pilot", publicEnv.supabaseUrl).toString(), {
      method: "POST",
      headers: {
        apikey: publicEnv.supabaseKey,
        authorization: `Bearer ${publicEnv.supabaseKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ p_view: view, p_page: page, p_from: from, p_to: to }),
      signal: controller.signal,
    });
    if (response.status === 404) throw new Error("Cricket pilot storage is waiting for the Supabase migration.");
    if (!response.ok) throw new Error(`Unable to load cricket (HTTP ${response.status}).`);
    return await response.json() as CricketPilotResult;
  } finally {
    clearTimeout(timeout);
  }
}
