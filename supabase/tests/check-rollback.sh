#!/usr/bin/env bash
# Verifies every rollback file against the local stack.
#
# Precondition: `npx supabase start` (or `npx supabase db reset`) has applied supabase/migrations.
# Steps:
#   1. Dump the public schema (baseline after ups).
#   2. Walking migrations newest -> oldest: run the down, re-run the up, run the down again
#      (each pair must be reversible on its own).
#   3. Assert nothing from the baseline is left: no relations/functions/policies in public,
#      no auth.users trigger, no vector extension.
#   4. Re-apply every up in order and assert the public schema dump equals step 1.
# Then run `npx supabase test db` to re-check RLS on the re-applied schema.
#
# Usage: bash supabase/tests/check-rollback.sh [db-container]
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
container="${1:-supabase_db_training-track}"

psql_file() { docker exec -i "$container" psql -U postgres -d postgres -q -v ON_ERROR_STOP=1 -f - < "$1" > /dev/null; }
psql_cmd() { docker exec -i "$container" psql -U postgres -d postgres -At -v ON_ERROR_STOP=1 -c "$1"; }
dump_public() { docker exec -i "$container" pg_dump -U postgres -d postgres --schema-only --schema=public --no-owner | grep -v -E '^(--|SET |SELECT pg_catalog.set_config|\\restrict|\\unrestrict)' ; }

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

dump_public > "$tmp/before.sql"

mapfile -t ups < <(ls "$here/migrations"/*.sql | sort)
for ((i=${#ups[@]}-1; i>=0; i--)); do
  up="${ups[$i]}"
  name="$(basename "$up" .sql)"
  down="$here/rollback/$name.down.sql"
  [[ -f "$down" ]] || { echo "MISSING down file for $name"; exit 1; }
  psql_file "$down"
  psql_file "$up"
  psql_file "$down"
  echo "down/up/down ok: $name"
done

leftovers="$(psql_cmd "
  select 'relation ' || c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
  union all
  select 'function ' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
  union all
  select 'policy ' || policyname from pg_policies where schemaname = 'public'
  union all
  select 'auth trigger ' || tgname from pg_trigger where tgrelid = 'auth.users'::regclass and tgname = 'on_auth_user_created'
  union all
  select 'extension ' || extname from pg_extension where extname = 'vector';")"
if [[ -n "$leftovers" ]]; then
  echo "LEFTOVERS after all downs:"; echo "$leftovers"; exit 1
fi
echo "all downs: schema fully reversed (no public objects, no auth trigger, no vector)"

for up in "${ups[@]}"; do psql_file "$up"; done
dump_public > "$tmp/after.sql"
if ! diff -u "$tmp/before.sql" "$tmp/after.sql"; then
  echo "SCHEMA DIFFERS after re-applying ups"; exit 1
fi
echo "re-applied ${#ups[@]} ups: public schema identical to the original apply"
