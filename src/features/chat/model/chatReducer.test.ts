import { chatReducer, foldThreadMessages, initialChatState, type ChatAction, type ChatState } from './chatReducer'
import type { Proposal } from './types'

const run = (actions: ChatAction[], from: ChatState = initialChatState) => actions.reduce(chatReducer, from)
const start = (text: string, retry = false): ChatAction => ({ type: 'send_started', userId: `u-${text}`, assistantId: `a-${text}`, text, retry })

const move: Proposal = {
  type: 'proposal',
  kind: 'move_session',
  applied: false,
  session_id: 's1',
  title: 'Series',
  from_date: '2026-12-19',
  to_date: '2026-12-20',
  reason: null,
}

describe('chatReducer', () => {
  it('streams an answer: send -> thread -> deltas -> tool -> done', () => {
    const state = run([
      start('Hola'),
      { type: 'event', event: { type: 'thread', threadId: 't1', title: 'Hola' } },
      { type: 'event', event: { type: 'delta', text: 'Mira' } },
      { type: 'event', event: { type: 'tool_result', toolCallId: 'c1', name: 'get_activities', result: { ok: true, data: { activities: [] } } } },
      { type: 'event', event: { type: 'delta', text: 'Nada ' } },
      { type: 'event', event: { type: 'delta', text: 'aún.' } },
    ])
    expect(state.status).toBe('streaming')
    expect(state.activeThreadId).toBe('t1')
    expect(state.threads.map((t) => [t.id, t.title])).toEqual([['t1', 'Hola']])
    expect(state.messages[1]?.parts).toEqual([
      { kind: 'text', text: 'Mira' },
      { kind: 'tool', toolCallId: 'c1', name: 'get_activities', result: { ok: true, data: { activities: [] } } },
      { kind: 'text', text: 'Nada aún.' },
    ])
    const done = chatReducer(state, { type: 'event', event: { type: 'done', messageId: 'm9', threadId: 't1' } })
    expect(done.status).toBe('idle')
    expect(done.messages[1]).toMatchObject({ id: 'm9', status: 'done' })
  })

  it('drops an empty answer on error, keeps the user message and offers the text for retry', () => {
    const state = run([start('Hola'), { type: 'event', event: { type: 'error', code: 'ai_unavailable', message: 'down' } }])
    expect(state.status).toBe('idle')
    expect(state.error).toEqual({ code: 'ai_unavailable', message: 'down' })
    expect(state.messages.map((m) => m.role)).toEqual(['user'])
    expect(state.lastSent).toBe('Hola')

    const retried = chatReducer(state, start('Hola', true))
    expect(retried.error).toBeNull()
    expect(retried.messages.map((m) => [m.role, m.status])).toEqual([
      ['user', 'done'],
      ['assistant', 'streaming'],
    ])
  })

  it('keeps partial text marked as error or stopped', () => {
    const partial = run([start('Hola'), { type: 'event', event: { type: 'delta', text: 'Empie' } }])
    expect(chatReducer(partial, { type: 'event', event: { type: 'error', code: 'network', message: '' } }).messages[1]?.status).toBe('error')
    const stopped = chatReducer(partial, { type: 'stopped' })
    expect(stopped.status).toBe('idle')
    expect(stopped.messages[1]).toMatchObject({ status: 'stopped', parts: [{ kind: 'text', text: 'Empie' }] })
  })

  it('replaces the user text with the server transcript', () => {
    const state = run([start('(audio)'), { type: 'event', event: { type: 'transcript', text: 'Rodaje suave' } }])
    expect(state.messages[0]?.parts).toEqual([{ kind: 'text', text: 'Rodaje suave' }])
    expect(state.lastSent).toBe('Rodaje suave')
  })

  it('records a proposal decision only on that proposal', () => {
    const state = run([
      start('Mueve'),
      { type: 'event', event: { type: 'proposal', toolCallId: 'c1', name: 'move_session', proposal: move } },
      { type: 'proposal_decided', messageId: 'a-Mueve', toolCallId: 'c1', decision: 'accepted' },
    ])
    expect(state.messages[1]?.parts[0]).toMatchObject({ kind: 'proposal', decision: 'accepted' })
  })

  it('opens, resets and deletes threads', () => {
    const opened = run([
      { type: 'threads_loaded', threads: [{ id: 't1', title: 'A', lastMessageAt: null, createdAt: '' }] },
      { type: 'thread_opening', threadId: 't1' },
    ])
    expect(opened.threadStatus).toBe('loading')
    // A late answer for another thread is ignored.
    expect(chatReducer(opened, { type: 'thread_opened', threadId: 'other', messages: [] }).threadStatus).toBe('loading')
    const deleted = chatReducer(opened, { type: 'thread_deleted', threadId: 't1' })
    expect(deleted).toMatchObject({ threads: [], activeThreadId: null, messages: [] })
  })
})

describe('foldThreadMessages', () => {
  it('groups assistant and tool rows after each user row into one answer', () => {
    const messages = foldThreadMessages([
      { id: 'u1', role: 'user', content: 'Mueve', createdAt: '1' },
      { id: 'a1', role: 'assistant', content: '', createdAt: '2' },
      {
        id: 't1',
        role: 'tool',
        content: '',
        createdAt: '3',
        tool: { toolCallId: 'c1', name: 'move_session', result: { ok: true, data: {} }, proposal: move },
      },
      { id: 'a2', role: 'assistant', content: 'Te lo propongo.', createdAt: '4' },
    ])
    expect(messages.map((m) => [m.id, m.role])).toEqual([
      ['u1', 'user'],
      ['a2', 'assistant'],
    ])
    expect(messages[1]?.parts.map((p) => p.kind)).toEqual(['tool', 'proposal', 'text'])
  })
})
