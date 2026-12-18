// Display-only Strava import for the signed-in athlete (decision D1). The athlete id always comes from the
// verified JWT; the body cannot target another athlete.
//   POST { action: "import", days?: number }     -> ImportReport (activity summaries, 30 days by default)
//   POST { action: "activity", activity_id }     -> { result }   (detail polyline + streams for one row)
// Every call purges the athlete's Strava rows older than 7 days (Strava API Policy 6.2).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { StravaHttpError } from "../_shared/strava/api.ts";
import { authenticate, corsHeaders, jsonResponse, readStravaEnv, type StravaEnv, toStravaDb, toSupabaseLike } from "../_shared/strava/http.ts";
import { importActivityDetail, importRecent } from "../_shared/strava/sync.ts";
import { isRecord, type StravaDeps } from "../_shared/strava/types.ts";

let envPromise: Promise<StravaEnv> | null = null;

const STATUS_BY_RESULT: Record<string, number> = {
  ok: 200,
  upserted: 200,
  gone: 200,
  not_connected: 404,
  not_found: 404,
  reauth_required: 409,
};

Deno.serve(async (req) => {
  envPromise ??= readStravaEnv((name) => Deno.env.get(name));
  let env: StravaEnv;
  try {
    env = await envPromise;
  } catch (error) {
    envPromise = null;
    console.error(JSON.stringify({ fn: "strava-fetch-streams", error: error instanceof Error ? error.message : "env error" }));
    return jsonResponse({ error: "server_misconfigured" }, 500);
  }

  const cors = corsHeaders(req.headers.get("origin"), env.appOrigins);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405, cors);

  const admin = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false } });
  const athleteId = await authenticate(req.headers.get("authorization"), (jwt) => admin.auth.getUser(jwt));
  if (!athleteId) return jsonResponse({ error: "unauthorized" }, 401, cors);

  const body: unknown = await req.json().catch(() => null);
  if (!isRecord(body)) return jsonResponse({ error: "bad_request" }, 400, cors);
  const deps: StravaDeps = {
    db: toStravaDb(toSupabaseLike(admin), (fn, args) => admin.rpc(fn, args)),
    fetch: (input: string, init?: RequestInit) => fetch(input, init),
    key: env.key,
    oauth: env.oauth,
  };

  try {
    if (body.action === "import") {
      const days = typeof body.days === "number" && body.days > 0 ? body.days : undefined;
      const report = await importRecent(deps, athleteId, { days });
      return jsonResponse(report, STATUS_BY_RESULT[report.status] ?? 200, cors);
    }
    if (body.action === "activity") {
      if (typeof body.activity_id !== "string") return jsonResponse({ error: "bad_request" }, 400, cors);
      const result = await importActivityDetail(deps, athleteId, body.activity_id);
      return jsonResponse({ result }, STATUS_BY_RESULT[result] ?? 200, cors);
    }
    return jsonResponse({ error: "unknown_action" }, 400, cors);
  } catch (error) {
    if (error instanceof StravaHttpError && error.status === 429) {
      return jsonResponse({ error: "rate_limited", retry_after: error.retryAfterSeconds }, 429, {
        ...cors,
        "retry-after": String(error.retryAfterSeconds ?? 900),
      });
    }
    console.error(JSON.stringify({ fn: "strava-fetch-streams", error: error instanceof Error ? error.message : String(error) }));
    return jsonResponse({ error: "strava_failed" }, 502, cors);
  }
});
