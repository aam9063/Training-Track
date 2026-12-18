// intervals.icu account linking for the signed-in athlete.
//   POST { action: "start" }                       -> { url }  (authorize URL with sealed state + PKCE)
//   POST { action: "callback", code, state }       -> { connected: true, intervals_athlete_id }
// The app's redirect page (INTERVALS_REDIRECT_URI) receives ?code&state from intervals.icu and posts them
// here with the user's JWT; the code is exchanged server-side, tokens are encrypted into
// connection_secrets, and the initial backfill runs after the response.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { completeLink, LinkError, startLink } from "../_shared/intervals/connect.ts";
import { authenticate, corsHeaders, edgeWaitUntil, type IntervalsEnv, jsonResponse, readIntervalsEnv, runInBackground, toSupabaseLike } from "../_shared/intervals/http.ts";
import { runSync, type SyncDeps } from "../_shared/intervals/sync.ts";
import { isRecord } from "../_shared/intervals/types.ts";

let envPromise: Promise<IntervalsEnv> | null = null;

Deno.serve(async (req) => {
  envPromise ??= readIntervalsEnv((name) => Deno.env.get(name));
  let env: IntervalsEnv;
  try {
    env = await envPromise;
  } catch (error) {
    envPromise = null;
    console.error(JSON.stringify({ fn: "intervals-oauth", error: error instanceof Error ? error.message : "env error" }));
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
  const deps: SyncDeps = { db: toSupabaseLike(admin), fetch: (input: string, init?: RequestInit) => fetch(input, init), key: env.key, oauth: env.oauth };

  if (body.action === "start") {
    const { url } = await startLink(deps, athleteId);
    return jsonResponse({ url }, 200, cors);
  }

  if (body.action === "callback") {
    if (typeof body.code !== "string" || typeof body.state !== "string") return jsonResponse({ error: "bad_request" }, 400, cors);
    try {
      const linked = await completeLink(deps, athleteId, { code: body.code, state: body.state });
      const backfill = runSync(deps, athleteId, { mode: "backfill" }).catch((error) =>
        console.error(JSON.stringify({ fn: "intervals-oauth", stage: "backfill", error: error instanceof Error ? error.message : String(error) }))
      );
      await runInBackground(backfill, edgeWaitUntil());
      return jsonResponse({ connected: true, intervals_athlete_id: linked.intervalsAthleteId }, 200, cors);
    } catch (error) {
      if (error instanceof LinkError) {
        return jsonResponse({ error: error.code }, error.code === "already_linked" ? 409 : 400, cors);
      }
      console.error(JSON.stringify({ fn: "intervals-oauth", stage: "callback", error: error instanceof Error ? error.message : String(error) }));
      return jsonResponse({ error: "link_failed" }, 500, cors);
    }
  }

  return jsonResponse({ error: "unknown_action" }, 400, cors);
});
