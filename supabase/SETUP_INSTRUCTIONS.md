# Supabase setup

The athlete-only schema is reproducible from `supabase/migrations/`. Everything under `supabase/legacy/` belongs to the previous coach + athlete app and must never be applied.

## Local stack

Requirements: Docker running and Node 20+.

```bash
npx supabase start -x realtime,storage-api,imgproxy,mailpit,studio,edge-runtime,logflare,vector,supavisor
npx supabase db reset          # applies every migration in supabase/migrations/
npx supabase test db           # pgTAP RLS and schema tests (supabase/tests/database/)
bash supabase/tests/check-rollback.sh   # every down file reverses its up
npx supabase stop
```

`config.toml` uses the 553xx port range so it does not collide with other projects. Seed data is disabled for now.

## Migrations

- Up: `supabase/migrations/<UTC timestamp>_<name>.sql`
- Down: `supabase/rollback/<same timestamp>_<name>.down.sql` (must fully reverse the up)
- One concern per migration; RLS policies live in `..._rls_policies.sql` and every new table must enable RLS in the same PR plus a pgTAP test in `supabase/tests/database/`.

## Rules baked into the schema

- `activities.source` decides AI eligibility: only `intervals_icu` rows are exposed through the `activities_for_ai` and `activity_streams_for_ai` views. Strava rows (`strava_display`) can never be referenced by `analyses` (enforced by trigger).
- Connection tokens live in `connection_secrets`: RLS on, no policies for `anon`/`authenticated`, service role only.
- `ai_usage` is read-only for the owner; only the service role writes.
- `kb_sessions` / `kb_chunks` are readable by any signed-in user and writable only by the service role.

## Embeddings

`kb_chunks.embedding` is `halfvec(4096)` (NaN `qwen3-embedding`, 4096 dims) with an HNSW index on `binary_quantize(embedding)::bit(4096)`; search re-ranks the top candidates by exact cosine. See the comment in `20261218110400_kb.sql` to switch to `vector(2000)` if NaN confirms a `dimensions` parameter.

## TypeScript types

```bash
npx supabase gen types typescript --local > src/lib/db-types.ts
```

## Remote project

1. Create a new Supabase project (the pivot uses a fresh project, not the old one).
2. Link it: `npx supabase link --project-ref <ref>`.
3. Push the migrations: `npx supabase db push`.
4. Set the Edge Function secrets (`NAN_API_KEY`, intervals.icu client credentials, VAPID keys) with `npx supabase secrets set ...`.
