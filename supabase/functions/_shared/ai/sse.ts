// Server-Sent Events parsing for OpenAI-compatible streams (`data: {...}` frames, `data: [DONE]`).

export interface SseEvent {
  event: string | null
  data: string
}

/**
 * Parses a byte stream into SSE events. Handles frames split across chunks, CRLF line endings,
 * multi-line `data:` fields and `:` comment lines (keep-alives).
 */
export async function* parseSse(chunks: AsyncIterable<Uint8Array>): AsyncGenerator<SseEvent> {
  const decoder = new TextDecoder()
  let buffer = ''
  let dataLines: string[] = []
  let eventName: string | null = null

  const flush = (): SseEvent | null => {
    if (dataLines.length === 0) {
      eventName = null
      return null
    }
    const event = { event: eventName, data: dataLines.join('\n') }
    dataLines = []
    eventName = null
    return event
  }

  const handleLine = (line: string): SseEvent | null => {
    if (line === '') return flush()
    if (line.startsWith(':')) return null
    const colon = line.indexOf(':')
    const field = colon === -1 ? line : line.slice(0, colon)
    let value = colon === -1 ? '' : line.slice(colon + 1)
    if (value.startsWith(' ')) value = value.slice(1)
    if (field === 'data') dataLines.push(value)
    else if (field === 'event') eventName = value
    return null
  }

  for await (const chunk of chunks) {
    buffer += decoder.decode(chunk, { stream: true })
    let newline = buffer.search(/\r\n|\r|\n/)
    while (newline !== -1) {
      const line = buffer.slice(0, newline)
      const sepLength = buffer.startsWith('\r\n', newline) ? 2 : 1
      // A lone trailing \r may be the first half of \r\n split across chunks: wait for more.
      if (buffer[newline] === '\r' && sepLength === 1 && newline === buffer.length - 1) break
      buffer = buffer.slice(newline + sepLength)
      const event = handleLine(line)
      if (event) yield event
      newline = buffer.search(/\r\n|\r|\n/)
    }
  }
  buffer += decoder.decode()
  if (buffer.length > 0) {
    const event = handleLine(buffer.replace(/\r$/, ''))
    if (event) yield event
  }
  const last = flush()
  if (last) yield last
}

/** Turns a ReadableStream reader into an async iterable with an idle timeout per read. */
export async function* readWithIdleTimeout(
  body: ReadableStream<Uint8Array>,
  idleMs: number,
  onIdle: () => Error,
): AsyncGenerator<Uint8Array> {
  const reader = body.getReader()
  try {
    while (true) {
      let timer: ReturnType<typeof setTimeout> | undefined
      const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(onIdle()), idleMs)
      })
      let result: ReadableStreamReadResult<Uint8Array>
      try {
        result = await Promise.race([reader.read(), timeout])
      } finally {
        clearTimeout(timer)
      }
      if (result.done) return
      yield result.value
    }
  } finally {
    // Fire and forget: awaiting cancel() can block on tee'd or misbehaving bodies.
    reader.cancel().catch(() => {
      // The stream is already closed or errored; nothing to release.
    })
  }
}
