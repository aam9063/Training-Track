// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { parseSse, type SseEvent } from './sse.ts'

async function collect(chunks: string[]): Promise<SseEvent[]> {
  const encoder = new TextEncoder()
  async function* source() {
    for (const chunk of chunks) yield encoder.encode(chunk)
  }
  const events: SseEvent[] = []
  for await (const event of parseSse(source())) events.push(event)
  return events
}

describe('parseSse', () => {
  it('joins multi-line data, skips comments and reads event names', async () => {
    expect(await collect([': ping\n', 'event: message\ndata: a\ndata: b\n\n', 'data: c\n\n'])).toEqual([
      { event: 'message', data: 'a\nb' },
      { event: null, data: 'c' },
    ])
  })

  it('handles CRLF split between chunks and frames split mid-field', async () => {
    expect(await collect(['da', 'ta: {"x":1}\r', '\n\r\n', 'data: [DO', 'NE]\r\n\r\n'])).toEqual([
      { event: null, data: '{"x":1}' },
      { event: null, data: '[DONE]' },
    ])
  })

  it('handles multi-byte UTF-8 split across chunks', async () => {
    const bytes = new TextEncoder().encode('data: ñandú\n\n')
    async function* source() {
      yield bytes.slice(0, 8) // splits the two-byte ñ
      yield bytes.slice(8)
    }
    const events: SseEvent[] = []
    for await (const event of parseSse(source())) events.push(event)
    expect(events).toEqual([{ event: null, data: 'ñandú' }])
  })

  it('flushes a final event without a trailing blank line', async () => {
    expect(await collect(['data: last'])).toEqual([{ event: null, data: 'last' }])
  })
})
