// Wiring helpers for the Deno entry point (supabase/functions/chat/index.ts).

import { supabaseExecutor, type QueryExecutor, type SupabaseLike } from '../ai/db.ts'

type AiTable = ReturnType<SupabaseLike['from']>

function isAiTable(value: unknown): value is AiTable {
  if (typeof value !== 'object' || value === null) return false
  return ['select', 'update', 'upsert'].every((method) => typeof Reflect.get(value, method) === 'function')
}

/** Executor for quota and tools over a supabase-js client, narrowed at runtime. */
export function toQueryExecutor(client: { from(table: string): unknown }): QueryExecutor {
  const like: SupabaseLike = {
    from(table) {
      const builder = client.from(table)
      if (!isAiTable(builder)) throw new Error(`supabase client returned no query builder for ${table}`)
      return builder
    },
  }
  return supabaseExecutor(like)
}

export function bearerToken(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+(.+)$/i)
  return match?.[1]?.trim() || null
}

/** Verifies the caller's Supabase JWT with the service client and returns the user id, or null. */
export async function authenticateJwt(
  authorization: string | null,
  getUser: (jwt: string) => Promise<{ data: { user: { id: string } | null }; error: unknown }>,
): Promise<string | null> {
  const jwt = bearerToken(authorization)
  if (!jwt) return null
  const { data, error } = await getUser(jwt)
  return error || !data.user ? null : data.user.id
}
