# Legacy SQL (coach + athlete era) — archive only

Everything here is the pre-pivot schema history: `schema.sql`, the ad-hoc fix/debug scripts,
the old `migrations/` (incl. their `_rollback`/`_verify` files) and the old `seeds/`.

It is **not reproducible** (DDL for several tables was never committed) and it **must not be
applied** to the new Supabase project (decisions D2 clean cut-over, D3 new project).
Kept only as reference while features are rebuilt.

The live schema is `supabase/migrations/` (athlete-only baseline, T4), with rollbacks in
`supabase/rollback/` and pgTAP tests in `supabase/tests/`.
