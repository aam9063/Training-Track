# Workout library seed

`sample-sessions.json` holds 12 example sessions (running, cycling, strength) used to exercise the ingest + retrieval pipeline. The full library (aiming for 120-200 sessions) comes from the project owner later (decision D4 in `odd/tasks/athlete-pivot.md`).

## JSON schema (enforced by `supabase/functions/_shared/library/schema.ts`)

```jsonc
{
  "sessions": [
    {
      "slug": "running-easy-40",            // kebab-case, stable key; re-ingesting updates it
      "sport": "running",                   // running | cycling | strength
      "phase": "base",                      // base | build | peak | taper | any
      "purpose": "Aerobic base",            // short label shown in cards and used by the plan generator
      "name": { "es": "...", "en": "..." },
      "summary": { "es": "...", "en": "..." },
      "duration_min": 40,
      "intensity": "easy",                  // easy | moderate | hard | very_hard
      "equipment": ["running-shoes"],
      "steps": [                            // at least one; each step needs duration_min or reps
        { "duration_min": 30, "target": "60-70% HR max", "rest": "optional", "note": "optional" }
      ],
      "cues": ["..."],                      // optional, max 8
      "contraindications": ["..."],          // optional, max 8
      "is_seed": true
    }
  ]
}
```

Targets are written as a percentage of the athlete's threshold (HR max, threshold pace, FTP) so the plan generator can personalize them.

## Ingestion

1. Deploy the function and set `LIBRARY_INGEST_SECRET`.
2. Validate first: `POST /functions/v1/library-ingest` with header `x-ingest-secret: <secret>` and body `{ "sessions": [...], "dryRun": true }`. Invalid sessions come back with `status: "error"` and the zod message.
3. Ingest for real (same body without `dryRun`). Sessions are upserted by `slug`, their chunks replaced, and each chunk embedded with `qwen3-embedding` (4096 dims). If the embedding call fails the chunks are stored without an embedding and keyword search still finds them; re-run the ingest later to embed them.
4. Search from the app through the chat tool `search_library` or `POST /functions/v1/library-search`.
