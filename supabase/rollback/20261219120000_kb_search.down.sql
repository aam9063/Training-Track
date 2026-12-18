drop function if exists public.search_kb_chunks(
  extensions.halfvec(4096), text, text, integer, text, integer, text
);
