// Small structured logger for the AI module: one JSON line per event, every field redacted.
// Log metadata (ids, model, status, counts, timings), never message text.

import { redactText, redactValue, type RedactOptions } from './redact.ts'

export type LogLevel = 'debug' | 'info' | 'warn' | 'error'
export type LogFields = Record<string, unknown>

export interface Logger {
  debug(event: string, fields?: LogFields): void
  info(event: string, fields?: LogFields): void
  warn(event: string, fields?: LogFields): void
  error(event: string, fields?: LogFields): void
  child(fields: LogFields): Logger
}

export type LogSink = (level: LogLevel, line: string) => void

const consoleSink: LogSink = (level, line) => {
  if (level === 'error') console.error(line)
  else if (level === 'warn') console.warn(line)
  else console.log(line)
}

export interface LoggerOptions extends RedactOptions {
  sink?: LogSink
  base?: LogFields
  now?: () => Date
}

export function createLogger(options: LoggerOptions = {}): Logger {
  const sink = options.sink ?? consoleSink
  const now = options.now ?? (() => new Date())
  const base = options.base ?? {}
  const write = (level: LogLevel, event: string, fields: LogFields = {}) => {
    const record = redactValue({ ...base, ...fields }, options)
    const line = JSON.stringify({
      ts: now().toISOString(),
      level,
      event: redactText(event, options),
      ...(record as LogFields),
    })
    sink(level, line)
  }
  return {
    debug: (event, fields) => write('debug', event, fields),
    info: (event, fields) => write('info', event, fields),
    warn: (event, fields) => write('warn', event, fields),
    error: (event, fields) => write('error', event, fields),
    child: (fields) => createLogger({ ...options, base: { ...base, ...fields } }),
  }
}

export const silentLogger: Logger = {
  debug: () => {},
  info: () => {},
  warn: () => {},
  error: () => {},
  child: () => silentLogger,
}
