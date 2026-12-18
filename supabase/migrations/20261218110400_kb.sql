-- T4 baseline 5/12: workout library (RAG) sessions and embedded chunks.
--
-- Embedding decision (evidence, 2026-12-18):
--   * Model: qwen3-embedding on NaN Builders, POST https://api.nan.builders/v1/embeddings with
--     {"model":"qwen3-embedding","input":[...],"encoding_format":"float"} returns 4096-dim vectors
--     (https://nan.builders/docs/examples; https://nan.builders/docs/models: "Dimension 4096").
--   * The NaN docs document no "dimensions" parameter, and it could not be probed (no API key in this
--     environment, the endpoint answers 401 before validating the body). So option (a) (request 2000
--     dims, store vector(2000) with HNSW) is NOT taken.
--   * pgvector HNSW indexes vector up to 2000 dims and halfvec up to 4000, so 4096 cannot be indexed
--     directly. We store halfvec(4096) (half the size of vector, negligible recall loss) and index
--     binary_quantize(embedding)::bit(4096) with HNSW + Hamming distance (bit supports up to 64000 dims).
--     Query pattern (T9): take top-K (e.g. 50) by the bit index, then re-rank those by exact cosine
--     distance on embedding (<=>), then optionally the NaN reranker.
--   * If a later probe with a key proves NaN honours "dimensions", a new migration can switch to
--     vector(2000) + HNSW cosine (Qwen3-Embedding supports Matryoshka truncation).

create table public.kb_sessions (
  id uuid primary key default gen_random_uuid(),
  -- Stable key so the seed library (T9, D4) can be upserted idempotently.
  slug text not null unique,
  sport text not null check (sport in ('running', 'cycling', 'strength', 'swimming', 'mobility')),
  phase text not null default 'any' check (phase in ('base', 'build', 'peak', 'taper', 'any')),
  purpose text not null,
  name_es text,
  name_en text,
  summary_es text,
  summary_en text,
  duration_min smallint check (duration_min > 0 and duration_min <= 1440),
  intensity text,
  equipment text[] not null default '{}',
  steps jsonb not null default '[]',
  cues jsonb not null default '[]',
  contraindications text[] not null default '{}',
  -- Languages the session content is available in.
  langs text[] not null default '{es,en}'
    check (cardinality(langs) > 0 and langs <@ array['es', 'en']::text[]),
  is_seed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint kb_sessions_has_name check (name_es is not null or name_en is not null)
);

create index kb_sessions_filter_idx on public.kb_sessions (sport, phase);

create table public.kb_chunks (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.kb_sessions (id) on delete cascade,
  lang text not null check (lang in ('es', 'en')),
  chunk_index smallint not null default 0,
  content text not null,
  tokens integer check (tokens >= 0),
  embedding extensions.halfvec(4096),
  embedding_model text not null default 'qwen3-embedding',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (session_id, lang, chunk_index)
);

create index kb_chunks_session_idx on public.kb_chunks (session_id);

create index kb_chunks_embedding_bq_hnsw_idx on public.kb_chunks
  using hnsw ((extensions.binary_quantize(embedding)::bit(4096)) extensions.bit_hamming_ops);

alter table public.kb_sessions enable row level security;
alter table public.kb_chunks enable row level security;

-- Library is read-only for signed-in athletes; only service_role writes it.
revoke all on table public.kb_sessions, public.kb_chunks from anon, authenticated;
grant select on table public.kb_sessions, public.kb_chunks to authenticated;
grant all on table public.kb_sessions, public.kb_chunks to service_role;
