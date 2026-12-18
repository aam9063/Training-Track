// Chat tab backend (T8). POST with the user's JWT:
//   { action: 'send', threadId?, message, locale, audioBase64?, audioMimeType?, retry? } -> SSE stream
//   { action: 'create_thread' | 'list_threads' } / { action: 'get_thread' | 'delete_thread', threadId }
//   { action: 'transcribe', locale, audioBase64, audioMimeType? } -> { text }
// Logic lives in ../_shared/chat (tested with Vitest); this file only wires Deno and Supabase.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { createAiClient, type AiClient } from "../_shared/ai/client.ts";
import { createLogger } from "../_shared/ai/logger.ts";
import { createChatHandler } from "../_shared/chat/handler.ts";
import { authenticateJwt, toQueryExecutor } from "../_shared/chat/runtime.ts";
import { supabaseChatStore, toChatDb } from "../_shared/chat/store.ts";
import { corsHeaders } from "../_shared/cors.ts";
import { makeLibrarySearch } from "../_shared/library/search.ts";
import { supabaseLibraryStore, toLibraryDb } from "../_shared/library/store.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
const logger = createLogger({ base: { fn: "chat" } });

let ai: AiClient | null = null;
const libraryStore = supabaseLibraryStore(toLibraryDb(admin));
let librarySearch: ReturnType<typeof makeLibrarySearch> | null = null;

const handler = createChatHandler({
  store: supabaseChatStore(toChatDb(admin)),
  db: toQueryExecutor(admin),
  ai: () => (ai ??= createAiClient({ logger })),
  searchLibrary: (args, ctx) =>
    (librarySearch ??= makeLibrarySearch({ store: libraryStore, ai: () => (ai ??= createAiClient({ logger })), logger }))(args, ctx),
  logger,
  corsHeaders,
  authenticate: (authorization) => authenticateJwt(authorization, (jwt) => admin.auth.getUser(jwt)),
});

Deno.serve(handler);
