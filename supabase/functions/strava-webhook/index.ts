// Strava push subscription receiver (server to server, no user JWT: deployed with verify_jwt = false).
//   GET  handshake: hub.verify_token must equal STRAVA_WEBHOOK_VERIFY_SECRET (no fallback: missing env -> 500).
//   POST event: subscription_id must equal STRAVA_WEBHOOK_SUBSCRIPTION_ID; answers 200 at once (Strava
//        expects a reply within 2 s) and processes the event after the response:
//        activity create/update -> re-fetch from Strava (display-only row), activity delete -> delete our copy,
//        athlete update authorized=false -> delete tokens + all of the athlete's Strava data (policy 7.4).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { edgeWaitUntil, jsonResponse, readStravaEnv, runInBackground, type StravaEnv, toStravaDb, toSupabaseLike } from "../_shared/strava/http.ts";
import { parseEvent, processEvent, verifyHandshake } from "../_shared/strava/webhook.ts";

let envPromise: Promise<StravaEnv> | null = null;

function log(payload: Record<string, unknown>) {
  console.log(JSON.stringify({ fn: "strava-webhook", ...payload }));
}

Deno.serve(async (req) => {
  if (req.method !== "GET" && req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);
  envPromise ??= readStravaEnv((name) => Deno.env.get(name), { webhook: true });
  let env: StravaEnv;
  try {
    env = await envPromise;
  } catch (error) {
    envPromise = null;
    log({ stage: "env", error: error instanceof Error ? error.message : "env error" });
    return jsonResponse({ error: "server_misconfigured" }, 500);
  }

  if (req.method === "GET") {
    const handshake = verifyHandshake(new URL(req.url).searchParams, env.webhookVerifySecret);
    if (!handshake.ok) return jsonResponse({ error: "forbidden" }, 403);
    return jsonResponse({ "hub.challenge": handshake.challenge }, 200);
  }

  if (!env.webhookSubscriptionId) {
    log({ stage: "env", error: "STRAVA_WEBHOOK_SUBSCRIPTION_ID is missing" });
    return jsonResponse({ error: "server_misconfigured" }, 500);
  }

  const payload: unknown = await req.json().catch(() => null);
  const parsed = parseEvent(payload, env.webhookSubscriptionId);
  if (!parsed.ok) return jsonResponse({ error: parsed.reason }, parsed.reason === "bad_subscription" ? 401 : 400);

  const admin = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false } });
  const deps = {
    db: toStravaDb(toSupabaseLike(admin), (fn: string, args?: Record<string, unknown>) => admin.rpc(fn, args)),
    fetch: (input: string, init?: RequestInit) => fetch(input, init),
    key: env.key,
    oauth: env.oauth,
  };
  const { objectType, aspectType } = parsed.event;
  const work = processEvent(deps, parsed.event)
    .then((outcome) => log({ object_type: objectType, aspect_type: aspectType, outcome }))
    .catch((error) => log({ object_type: objectType, aspect_type: aspectType, error: error instanceof Error ? error.message : String(error) }));
  await runInBackground(work, edgeWaitUntil());
  return jsonResponse({ received: true }, 200);
});
