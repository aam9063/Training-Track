-- T9: hybrid library search over kb_sessions / kb_chunks.
--
-- Two-stage vector retrieval (see the embedding note in 20261218110400_kb.sql):
--   1. candidate chunks filtered by sport / phase / max duration / language and ranked through the
--      HNSW index on binary_quantize(embedding)::bit(4096) with Hamming distance (<~>);
--   2. those candidates re-ranked by exact cosine distance (<=>) on halfvec(4096).
-- When no query embedding is given (or the caller passes p_text) the same function works as a
-- keyword search so sessions without embeddings are still findable (ingest before embedding, or
-- degraded AI).
--
-- SECURITY DEFINER with a pinned search_path and an auth.uid() guard: the library is shared and
-- read-only for signed-in athletes; anon can never execute it.

create or replace function public.search_kb_chunks(
  p_query extensions.halfvec(4096) default null,
  p_sport text default null,
  p_phase text default null,
  p_max_duration_min integer default null,
  p_lang text default 'es',
  p_limit integer default 8,
  p_text text default null
)
returns table (
  session_id uuid,
  slug text,
  name text,
  summary text,
  purpose text,
  sport text,
  phase text,
  duration_min smallint,
  intensity text,
  equipment text[],
  steps jsonb,
  cues jsonb,
  contraindications text[],
  chunk_id uuid,
  content text,
  score double precision
)
language sql
stable
security definer
set search_path = ''
as $$
  with me as (select auth.uid() as uid),
  q as (
    select
      p_query as query_vec,
      case
        when p_query is not null then extensions.binary_quantize(p_query)::bit(4096)
        else null
      end as query_bits,
      nullif(btrim(coalesce(p_text, '')), '') as text_q,
      least(greatest(coalesce(p_limit, 8), 1), 25) as lim
  ),
  filtered as (
    select
      c.id as chunk_id,
      c.session_id,
      c.content,
      c.embedding,
      s.slug,
      s.purpose,
      s.sport,
      s.phase,
      s.duration_min,
      s.intensity,
      s.equipment,
      s.steps,
      s.cues,
      s.contraindications,
      coalesce(
        case when p_lang = 'en' then s.name_en else s.name_es end,
        case when p_lang = 'en' then s.name_es else s.name_en end
      ) as name,
      coalesce(
        case when p_lang = 'en' then s.summary_en else s.summary_es end,
        case when p_lang = 'en' then s.summary_es else s.summary_en end
      ) as summary
    from public.kb_chunks c
    join public.kb_sessions s on s.id = c.session_id
    cross join me
    cross join q
    where me.uid is not null
      and c.lang = case when p_lang = 'en' then 'en' else 'es' end
      and (p_sport is null or s.sport = p_sport)
      and (p_phase is null or s.phase in (p_phase, 'any'))
      and (p_max_duration_min is null or coalesce(s.duration_min, 0) <= p_max_duration_min)
      and (
        (q.query_bits is null and q.text_q is null)
        or (q.query_bits is not null and c.embedding is not null)
        or (
          q.text_q is not null
          and (
            c.content ilike '%' || q.text_q || '%'
            or coalesce(s.name_es, '') ilike '%' || q.text_q || '%'
            or coalesce(s.name_en, '') ilike '%' || q.text_q || '%'
            or coalesce(s.summary_es, '') ilike '%' || q.text_q || '%'
            or coalesce(s.summary_en, '') ilike '%' || q.text_q || '%'
            or coalesce(s.purpose, '') ilike '%' || q.text_q || '%'
          )
        )
      )
  ),
  candidates as (
    select f.*
    from filtered f
    cross join q
    order by
      case
        when q.query_bits is not null and f.embedding is not null
          then (extensions.binary_quantize(f.embedding)::bit(4096) operator(extensions.<~>) q.query_bits)::double precision
        else 0
      end asc,
      f.slug asc,
      f.chunk_id asc
    limit 200
  )
  select
    c.session_id,
    c.slug,
    c.name,
    c.summary,
    c.purpose,
    c.sport,
    c.phase,
    c.duration_min,
    c.intensity,
    c.equipment,
    c.steps,
    c.cues,
    c.contraindications,
    c.chunk_id,
    c.content,
    case
      when q.query_vec is not null and c.embedding is not null
        then 1 - (c.embedding operator(extensions.<=>) q.query_vec)::double precision
      else 0::double precision
    end as score
  from candidates c
  cross join q
  order by
    case
      when q.query_vec is not null and c.embedding is not null
        then (c.embedding operator(extensions.<=>) q.query_vec)::double precision
      else 0
    end asc,
    c.slug asc,
    c.chunk_id asc
  limit (select lim from q);
$$;

comment on function public.search_kb_chunks is
  'Hybrid workout library search for signed-in athletes: filters + binary-quantized HNSW candidates + cosine re-rank, with keyword fallback. Writes stay service-role only.';

revoke all on function public.search_kb_chunks(
  extensions.halfvec(4096), text, text, integer, text, integer, text
) from public, anon;
grant execute on function public.search_kb_chunks(
  extensions.halfvec(4096), text, text, integer, text, integer, text
) to authenticated, service_role;
