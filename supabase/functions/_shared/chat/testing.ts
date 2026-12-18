// Test-only helpers (imported by *.test.ts; never by runtime code).

import type { ChatEvent } from './contract.ts'
import type { AthleteProfile, ChatStore, NewMessage, StoredMessage, ThreadRow } from './store.ts'

interface MemoryThread extends ThreadRow {
  athlete_id: string
}

interface MemoryMessage extends StoredMessage {
  athlete_id: string
  thread_id: string
  tokens_in: number | null
  tokens_out: number | null
  model: string | null
}

export interface MemoryChatStore extends ChatStore {
  threads: MemoryThread[]
  messages: MemoryMessage[]
  athletes: Map<string, AthleteProfile>
}

/** In-memory ChatStore with the same athlete scoping as the Supabase implementation. */
export function memoryChatStore(): MemoryChatStore {
  let seq = 0
  const id = () => {
    seq++
    return `00000000-0000-4000-8000-${String(seq).padStart(12, '0')}`
  }
  const clock = () => new Date(Date.UTC(2026, 11, 18, 9, 0, seq)).toISOString()
  const threads: MemoryThread[] = []
  const messages: MemoryMessage[] = []
  const athletes = new Map<string, AthleteProfile>()
  const strip = (t: MemoryThread): ThreadRow => ({
    id: t.id,
    title: t.title,
    last_message_at: t.last_message_at,
    created_at: t.created_at,
  })
  return {
    threads,
    messages,
    athletes,
    async loadAthlete(athleteId) {
      return athletes.get(athleteId) ?? null
    },
    async listThreads(athleteId, limit) {
      return threads
        .filter((t) => t.athlete_id === athleteId)
        .sort((a, b) => (b.last_message_at ?? '').localeCompare(a.last_message_at ?? ''))
        .slice(0, limit)
        .map(strip)
    },
    async getThread(athleteId, threadId) {
      const t = threads.find((x) => x.id === threadId && x.athlete_id === athleteId)
      return t ? strip(t) : null
    },
    async createThread(athleteId, title) {
      const t: MemoryThread = { id: id(), athlete_id: athleteId, title, last_message_at: null, created_at: clock() }
      threads.push(t)
      return strip(t)
    },
    async setThreadTitle(athleteId, threadId, title) {
      const t = threads.find((x) => x.id === threadId && x.athlete_id === athleteId)
      if (t) t.title = title
    },
    async deleteThread(athleteId, threadId) {
      const index = threads.findIndex((x) => x.id === threadId && x.athlete_id === athleteId)
      if (index === -1) return false
      threads.splice(index, 1)
      for (let i = messages.length - 1; i >= 0; i--) if (messages[i]?.thread_id === threadId) messages.splice(i, 1)
      return true
    },
    async insertMessage(athleteId, message: NewMessage) {
      const thread = threads.find((x) => x.id === message.threadId && x.athlete_id === athleteId)
      if (!thread) throw new Error('foreign key violation: thread of another athlete')
      const row: MemoryMessage = {
        id: id(),
        athlete_id: athleteId,
        thread_id: message.threadId,
        role: message.role,
        content: message.content,
        tool_calls: message.toolCalls ?? null,
        tool_results: message.toolResults ?? null,
        tokens_in: message.tokensIn ?? null,
        tokens_out: message.tokensOut ?? null,
        model: message.model ?? null,
        created_at: clock(),
      }
      messages.push(row)
      thread.last_message_at = row.created_at
      return { id: row.id }
    },
    async recentMessages(athleteId, threadId, limit) {
      return messages.filter((m) => m.thread_id === threadId && m.athlete_id === athleteId).slice(-limit)
    },
  }
}

/** Reads an SSE Response body into the parsed `data:` events. */
export async function readSseEvents(response: Response): Promise<ChatEvent[]> {
  const text = await response.text()
  return text
    .split('\n\n')
    .map((block) => block.trim())
    .filter((block) => block.startsWith('data: '))
    .map((block) => JSON.parse(block.slice('data: '.length)) as ChatEvent)
}
