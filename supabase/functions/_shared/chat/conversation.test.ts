// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { autoTitle, historyToMessages } from './conversation.ts'
import { supabaseChatStore, type ChatDb, type ChatQueryBuilder, type StoredMessage } from './store.ts'

const msg = (partial: Partial<StoredMessage> & Pick<StoredMessage, 'role'>): StoredMessage => ({
  id: 'm',
  content: '',
  tool_calls: null,
  tool_results: null,
  created_at: '',
  ...partial,
})

const call = (id: string) => ({ id, type: 'function' as const, function: { name: 'get_wellness', arguments: '{}' } })

describe('autoTitle', () => {
  it('keeps short messages and collapses whitespace', () => {
    expect(autoTitle('  Plan   para\nmarzo ')).toBe('Plan para marzo')
  })

  it('cuts long messages at a word boundary with an ellipsis, at most 60 characters', () => {
    const title = autoTitle('a'.repeat(10) + ' ' + 'b'.repeat(30) + ' ' + 'c'.repeat(40))
    expect(title).toBe(`${'a'.repeat(10)} ${'b'.repeat(30)}…`)
    expect(autoTitle('x'.repeat(100))).toHaveLength(60)
  })
})

describe('historyToMessages', () => {
  it('starts at a user message and drops tool messages whose call is outside the window', () => {
    const history = [
      msg({ role: 'tool', tool_results: { tool_call_id: 'old', name: 'get_wellness', result: { ok: true, data: 1 } } }),
      msg({ role: 'assistant', content: 'previo' }),
      msg({ role: 'user', content: 'hola' }),
      msg({ role: 'assistant', content: '', tool_calls: [call('c1'), call('c2')] }),
      msg({ role: 'tool', tool_results: { tool_call_id: 'c1', name: 'get_wellness', result: { ok: true, data: 2 } } }),
      msg({ role: 'assistant', content: 'listo' }),
    ]
    expect(historyToMessages(history, 10_000)).toEqual([
      { role: 'user', content: 'hola' },
      // c2 never got a result, so it is removed from the call list.
      { role: 'assistant', content: null, tool_calls: [call('c1')] },
      { role: 'tool', tool_call_id: 'c1', content: JSON.stringify({ ok: true, data: 2 }) },
      { role: 'assistant', content: 'listo' },
    ])
  })

  it('drops the oldest turns to fit the token budget and keeps the latest turn', () => {
    const history = [
      msg({ role: 'user', content: 'x'.repeat(4000) }),
      msg({ role: 'assistant', content: 'y'.repeat(4000) }),
      msg({ role: 'user', content: 'último' }),
    ]
    expect(historyToMessages(history, 100)).toEqual([{ role: 'user', content: 'último' }])
  })
})

describe('supabaseChatStore', () => {
  /** Builder that records every call; resolves to the given data. */
  function recorder(data: unknown) {
    const calls: Array<[string, ...unknown[]]> = []
    const result = { data, error: null }
    const builder: ChatQueryBuilder = {
      select: (...a) => (calls.push(['select', ...a]), builder),
      insert: (...a) => (calls.push(['insert', ...a]), builder),
      update: (...a) => (calls.push(['update', ...a]), builder),
      delete: () => (calls.push(['delete']), builder),
      eq: (...a) => (calls.push(['eq', ...a]), builder),
      is: (...a) => (calls.push(['is', ...a]), builder),
      order: (...a) => (calls.push(['order', ...a]), builder),
      limit: (...a) => (calls.push(['limit', ...a]), builder),
      single: () => Promise.resolve(result),
      maybeSingle: () => Promise.resolve(result),
      then: (onfulfilled, onrejected) => Promise.resolve(result).then(onfulfilled, onrejected),
    }
    const tables: string[] = []
    const db: ChatDb = { from: (t) => (tables.push(t), builder) }
    return { db, calls, tables }
  }

  it('filters every thread and message query on the authenticated athlete', async () => {
    const a = recorder(null)
    const store = supabaseChatStore(a.db)
    await store.getThread('ath', 'th')
    await store.deleteThread('ath', 'th')
    await store.setThreadTitle('ath', 'th', 'T')
    await store.recentMessages('ath', 'th', 5)
    const ownerFilters = a.calls.filter((c) => c[0] === 'eq' && c[1] === 'athlete_id' && c[2] === 'ath')
    expect(ownerFilters).toHaveLength(4)
    expect(a.tables).toEqual(['chat_threads', 'chat_threads', 'chat_threads', 'chat_messages'])
  })

  it('writes the athlete id on inserted messages and returns rows oldest first', async () => {
    const a = recorder({ id: 'new' })
    expect(await supabaseChatStore(a.db).insertMessage('ath', { threadId: 'th', role: 'user', content: 'hola' })).toEqual({ id: 'new' })
    expect(a.calls[0]).toEqual([
      'insert',
      { thread_id: 'th', athlete_id: 'ath', role: 'user', content: 'hola', tool_calls: null, tool_results: null, tokens_in: null, tokens_out: null, model: null },
    ])
    const b = recorder([
      { id: '2', role: 'assistant', content: 'b', created_at: '2' },
      { id: '1', role: 'user', content: 'a', created_at: '1' },
    ])
    const rows = await supabaseChatStore(b.db).recentMessages('ath', 'th', 2)
    expect(rows.map((r) => r.id)).toEqual(['1', '2'])
  })
})
