// Pushes the signed-in athlete's accepted planned sessions to the intervals.icu calendar.
//   POST { session_id?: string } -> one PushResult, or { status, results } for every accepted session
// Create stores the event id, reschedule updates the event, cancel deletes it.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { IntervalsAuthError } from "../_shared/intervals/api.ts";
import { authenticate, corsHeaders, type IntervalsEnv, jsonResponse, readIntervalsEnv, toSupabaseLike } from "../_shared/intervals/http.ts";
import { NotConnectedError, PlannedSessionNotFoundError, pushAcceptedSessions, pushPlannedSession } from "../_shared/intervals/planPush.ts";
import { isRecord } from "../_shared/intervals/types.ts";

let envPromise: Promise<IntervalsEnv> | null = null;

Deno.serve(async (req) => {
  envPromise ??= readIntervalsEnv((name) => Deno.env.get(name));
  let env: IntervalsEnv;
  try {
    env = await envPromise;
  } catch (error) {
    envPromise = null;
    console.error(JSON.stringify({ fn: "intervals-push-plan", error: error instanceof Error ? error.message : "env error" }));
    return jsonResponse({ error: "server_misconfigured" }, 500);
  }

  const cors = corsHeaders(req.headers.get("origin"), env.appOrigins);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405, cors);

  const admin = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false } });
  const athleteId = await authenticate(req.headers.get("authorization"), (jwt) => admin.auth.getUser(jwt));
  if (!athleteId) return jsonResponse({ error: "unauthorized" }, 401, cors);

  const body: unknown = await req.json().catch(() => ({}));
  const sessionId = isRecord(body) && typeof body.session_id === "string" ? body.session_id : null;
  const deps = { db: toSupabaseLike(admin), fetch: (input: string, init?: RequestInit) => fetch(input, init), key: env.key, oauth: env.oauth };

  try {
    if (sessionId) return jsonResponse(await pushPlannedSession(deps, athleteId, sessionId), 200, cors);
    const report = await pushAcceptedSessions(deps, athleteId);
    const status = report.status === "ok" ? 200 : report.status === "not_connected" ? 404 : 409;
    return jsonResponse(report, status, cors);
  } catch (error) {
    if (error instanceof IntervalsAuthError) return jsonResponse({ error: "reauth_required" }, 409, cors);
    if (error instanceof NotConnectedError) return jsonResponse({ error: "not_connected" }, 404, cors);
    if (error instanceof PlannedSessionNotFoundError) return jsonResponse({ error: "not_found" }, 404, cors);
    const message = error instanceof Error ? error.message : String(error);
    console.error(JSON.stringify({ fn: "intervals-push-plan", error: message }));
    return jsonResponse({ error: "push_failed" }, 502, cors);
  }
});
