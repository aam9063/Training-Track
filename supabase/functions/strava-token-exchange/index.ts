// Strava account linking for the signed-in athlete (display-only import, decision D1).
//   POST { action: "start" }                         -> { url }  (authorize URL with sealed state)
//   POST { action: "callback", code, state, scope }  -> { connected: true, strava_athlete_id, scopes }
//   POST { action: "disconnect" }                    -> { disconnected: true, deauthorized, deleted }
// The app's redirect page (STRAVA_REDIRECT_URI) receives ?code&state&scope from Strava and posts them here
// with the user's JWT. The code is exchanged server-side, tokens are encrypted into connection_secrets and
// never returned; the first import runs after the response.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { authenticate, corsHeaders, edgeWaitUntil, jsonResponse, readStravaEnv, runInBackground, type StravaEnv, toStravaDb, toSupabaseLike } from "../_shared/strava/http.ts";
import { completeLink, disconnect, LinkError, startLink } from "../_shared/strava/link.ts";
import { importRecent } from "../_shared/strava/sync.ts";
import { isRecord, type StravaDeps } from "../_shared/strava/types.ts";

let envPromise: Promise<StravaEnv> | null = null;

function log(stage: string, error: unknown) {
  console.error(JSON.stringify({ fn: "strava-token-exchange", stage, error: error instanceof Error ? error.message : String(error) }));
}

Deno.serve(async (req) => {
  envPromise ??= readStravaEnv((name) => Deno.env.get(name));
  let env: StravaEnv;
  try {
    env = await envPromise;
  } catch (error) {
    envPromise = null;
    log("env", error);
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

  if (body.action === "start") {
    return jsonResponse(await startLink(deps, athleteId), 200, cors);
  }

  if (body.action === "callback") {
    if (typeof body.code !== "string" || typeof body.state !== "string") return jsonResponse({ error: "bad_request" }, 400, cors);
    const scope = typeof body.scope === "string" ? body.scope : null;
    try {
      const linked = await completeLink(deps, athleteId, { code: body.code, state: body.state, scope });
      const initialImport = importRecent(deps, athleteId).catch((error) => log("initial_import", error));
      await runInBackground(initialImport, edgeWaitUntil());
      return jsonResponse({ connected: true, strava_athlete_id: linked.stravaAthleteId, scopes: linked.scopes }, 200, cors);
    } catch (error) {
      if (error instanceof LinkError) {
        const status = error.code === "already_linked" ? 409 : error.code === "athlete_limit" ? 403 : 400;
        return jsonResponse({ error: error.code }, status, cors);
      }
      log("callback", error);
      return jsonResponse({ error: "link_failed" }, 500, cors);
    }
  }

  if (body.action === "disconnect") {
    try {
      const result = await disconnect(deps, athleteId, (message) => log("deauthorize", message));
      return jsonResponse({
        disconnected: true,
        deauthorized: result.deauthorized,
        deleted: { activities: result.activities, streams: result.streams },
      }, 200, cors);
    } catch (error) {
      log("disconnect", error);
      return jsonResponse({ error: "disconnect_failed" }, 500, cors);
    }
  }

  return jsonResponse({ error: "unknown_action" }, 400, cors);
});
