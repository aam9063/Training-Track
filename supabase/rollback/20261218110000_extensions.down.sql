-- Reverses 20261218110000_extensions.
-- pgcrypto is intentionally NOT dropped: it is preinstalled by the Supabase platform (auth and other
-- platform schemas may rely on it) and the up migration only ensured it exists.
drop extension if exists vector;
