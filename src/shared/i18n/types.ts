import type { es } from './es'

export type Locale = 'es' | 'en'

export const LOCALES: readonly Locale[] = ['es', 'en']
export const DEFAULT_LOCALE: Locale = 'es'

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> }
type DeepPartial<T> = { [K in keyof T]?: T[K] extends string ? string : DeepPartial<T[K]> }

/** Shape every catalogue must follow (same keys as `es`, any text). */
export type Catalog = Widen<typeof es>
export type PartialCatalog = DeepPartial<Catalog>

type Join<P extends string, K extends string> = P extends '' ? K : `${P}.${K}`

type Leaves<T, P extends string = ''> = {
  [K in keyof T & string]: T[K] extends string ? Join<P, K> : Leaves<T[K], Join<P, K>>
}[keyof T & string]

/** Dotted key of one message, e.g. `chat.composer.send`. */
export type MessageKey = Leaves<Catalog>

export type MessageVars = Record<string, string | number>

export type Translate = (key: MessageKey, vars?: MessageVars) => string

export function isLocale(value: unknown): value is Locale {
  return value === 'es' || value === 'en'
}
