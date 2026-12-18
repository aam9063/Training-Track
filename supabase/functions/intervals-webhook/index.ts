// intervals.icu webhook receiver (server to server, no user JWT: deploy with verify_jwt = false).
// Verifies the payload secret against INTERVALS_WEBHOOK_SECRET in constant time, answers 200 at once,
// then syncs the changed activities / wellness after the response.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { edgeWaitUntil, type IntervalsEnv, jsonResponse, readIntervalsEnv, runInBackground, toSupabaseLike } from "../_shared/intervals/http.ts";
import { parseWebhook, processWebhook } from "../_shared/intervals/webhook.ts";

let envPromise: Promise<IntervalsEnv> | null = null;

Deno.serve(async (req) => {
  if (req.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);
  envPromise ??= readIntervalsEnv((name) => Deno.env.get(name), { webhook: true });
  let env: IntervalsEnv;
  try {
    env = await envPromise;
  } catch (error) {
    envPromise = null;
    console.error(JSON.stringify({ fn: "intervals-webhook", error: error instanceof Error ? error.message : "env error" }));
    return jsonResponse({ error: "server_misconfigured" }, 500);
  }

  const payload: unknown = await req.json().catch(() => null);
  const parsed = parseWebhook(payload, env.webhookSecret);
  if (!parsed.ok) return jsonResponse({ error: parsed.reason }, parsed.reason === "bad_secret" ? 401 : 400);

  const admin = createClient(env.supabaseUrl, env.serviceRoleKey, { auth: { persistSession: false } });
  const deps = { db: toSupabaseLike(admin), fetch: (input: string, init?: RequestInit) => fetch(input, init), key: env.key, oauth: env.oauth };
  const work = processWebhook(deps, parsed.events, (message) => console.error(JSON.stringify({ fn: "intervals-webhook", message })))
    .then((result) => console.log(JSON.stringify({ fn: "intervals-webhook", ...result })))
    .catch((error) => console.error(JSON.stringify({ fn: "intervals-webhook", error: error instanceof Error ? error.message : String(error) })));
  await runInBackground(work, edgeWaitUntil());
  return jsonResponse({ received: parsed.events.length }, 200);
});
