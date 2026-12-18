// Backfill / incremental intervals.icu sync for the signed-in athlete only.
//   POST { mode?: "incremental" | "backfill", days?: number } -> SyncReport
// The athlete id comes from the verified JWT; the request body cannot target another athlete.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { authenticate, corsHeaders, type IntervalsEnv, jsonResponse, readIntervalsEnv, toSupabaseLike } from "../_shared/intervals/http.ts";
import { runSync } from "../_shared/intervals/sync.ts";
import { isRecord } from "../_shared/intervals/types.ts";

const MAX_BACKFILL_DAYS = 365;
let envPromise: Promise<IntervalsEnv> | null = null;

Deno.serve(async (req) => {
  envPromise ??= readIntervalsEnv((name) => Deno.env.get(name));
  let env: IntervalsEnv;
  try {
    env = await envPromise;
  } catch (error) {
    envPromise = null;
    console.error(JSON.stringify({ fn: "intervals-sync", error: error instanceof Error ? error.message : "env error" }));
    return jsonResponse({ error: "server_misconfigured" }, 500);
  }

  const cors = corsHeaders(req.headers.get("origin"), env.appOrigins);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405, cors);

  const admin = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false } });
  const athleteId = await authenticate(req.headers.get("authorization"), (jwt) => admin.auth.getUser(jwt));
  if (!athleteId) return jsonResponse({ error: "unauthorized" }, 401, cors);

  const body: unknown = await req.json().catch(() => ({}));
  const options = isRecord(body) ? body : {};
  const mode = options.mode === "backfill" ? "backfill" : "incremental";
  const days = typeof options.days === "number" && options.days > 0 ? Math.min(Math.floor(options.days), MAX_BACKFILL_DAYS) : undefined;

  try {
    const report = await runSync(
      { db: toSupabaseLike(admin), fetch: (input: string, init?: RequestInit) => fetch(input, init), key: env.key, oauth: env.oauth },
      athleteId,
      { mode, backfillDays: days },
    );
    const status = report.status === "ok" ? 200 : report.status === "not_connected" ? 404 : 409;
    return jsonResponse(report, status, cors);
  } catch (error) {
    console.error(JSON.stringify({ fn: "intervals-sync", error: error instanceof Error ? error.message : String(error) }));
    return jsonResponse({ error: "sync_failed" }, 502, cors);
  }
});
