-- T4 baseline 1/12: extensions.
-- vector  : pgvector, used by kb_chunks.embedding (halfvec + binary_quantize, see the kb migration).
-- pgcrypto: gen_random_bytes / digest helpers for the server side. gen_random_uuid() itself is core
--           since Postgres 13. Supabase images ship pgcrypto preinstalled in schema "extensions",
--           so on Supabase this statement is a no-op.
-- pgTAP is NOT installed here: it is test-only and the test files create it inside their own
-- rolled-back transaction (supabase/tests/database/*.test.sql).

create extension if not exists vector with schema extensions;
create extension if not exists pgcrypto with schema extensions;
