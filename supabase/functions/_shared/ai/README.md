# AI module (`supabase/functions/_shared/ai/`)

Server-side only. One client, one set of models, one quota implementation, used by the chat function (T8), the plan generator (T10) and the activity analysis (T12). The API key never leaves the Edge Function runtime.

## Environment

| Variable | Meaning |
|---|---|
| `NAN_API_KEY` | NaN Builders key (required, read through `loadAiConfig()`, never logged) |
| `NAN_API_BASE` | default `https://api.nan.builders/v1` |

## Models (`models.ts`)

- Chat, plans and analysis: `deepseek-v4-flash` (OpenAI-compatible; `reasoning_effort` defaults to `none` for chat and analysis).
- Embeddings: `qwen3-embedding`, 4096 dims (`EMBEDDING_BATCH_SIZE` 32). Stored in `kb_chunks.embedding` as `halfvec(4096)`.
- Rerank: `rerank` (`Qwen3-Reranker-8B`). STT: `whisper` (25 MB limit). TTS: `kokoro` (`ef_dora` es / `af_heart` en).

## What each file does

| File | Purpose |
|---|---|
| `client.ts` | OpenAI-compatible client: `chatCompletion` (tools, JSON response format, `reasoning_effort`, SSE streaming), `embed`, `transcribe`, `speak`. Injected `fetch`, per-request timeout (AbortController), bounded retry only on 429/5xx/network errors, typed `AiError` with status + provider code. |
| `sse.ts` | Parses the streaming response into async chunks. |
| `prompts/` | Versioned prompt text: `chat_system`, `plan_generator`, `activity_analysis`, tool descriptions, shared fragments, each exporting its `PROMPT_VERSION`. Locale `es`/`en`. |
| `tools.ts` | Tool schemas (zod) and `dispatchToolCall`. Read tools: `get_activities`, `get_activity`, `get_calendar`, `search_library`, `get_wellness` — they read `activities_for_ai` / `activity_streams_for_ai` only, scoped to the authenticated athlete. Proposal tools: `propose_plan`, `move_session` — they return a proposal for the client to confirm; nothing is written automatically. |
| `quota.ts` | Per-athlete daily/weekly limits in `ai_usage` (service role writes). Defaults: `CHAT_MESSAGES_PER_DAY = 50`, `ANALYSES_PER_DAY = 10`, `PLANS_PER_WEEK = 3`, `EMBEDDINGS_PER_DAY = 200`. `consumeQuota()` increments atomically and fails with a typed quota error. |
| `validate.ts` | zod validation of structured outputs (plan draft, analysis envelope) with one retry on a typed validation failure. |
| `redact.ts` / `logger.ts` | PII redaction (email, tokens, names) before anything is logged. |
| `db.ts` / `deps.ts` | Minimal Supabase client type and dependency injection used by the tools and quota code; `test-helpers.ts` provides an in-memory fake for tests. |

## How a caller uses it

```ts
const config = loadAiConfig() // fails fast when NAN_API_KEY is missing
const db = serviceClient(env) // service role, server-side only
await consumeQuota({ db, athleteId, feature: 'chat' }) // throws QuotaExceeded
const conversation = withChatPrompt({ locale: 'es', athlete })
const result = await chatCompletion(config, { model: CHAT_MODEL, messages, tools: toolDefinitions() })
// for each tool_call: const out = await dispatchToolCall(call, { db, athleteId, locale }); push toolResultMessage(...)
```

Streaming answers: call `chatCompletion(config, { ...request, stream: true })` and forward the SSE chunks to the client.

## Tests

`npx vitest run supabase/functions/_shared/ai` — every spec runs offline with an injected `fetch`; there is no live call to NaN.

## Not confirmed against the live API

- Surfaces for `rerank`, `transcribe`, `speak` follow the OpenAI-compatible shapes; NaN does not document them in detail.
- Whether NaN accepts the `dimensions` param on `/v1/embeddings` (not documented; the schema assumes 4096).
- Actual model id served (`deepseek-v4.1-flash` redirect was reported by third parties): log the `model` field returned by the API.
