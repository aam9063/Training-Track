import { en } from './en'
import { es } from './es'
import { DEFAULT_LOCALE, type Catalog, type Locale, type MessageKey, type MessageVars, type PartialCatalog, type Translate } from './types'

export const CATALOGS: Readonly<Record<Locale, Catalog>> = { es, en }

function lookup(catalog: PartialCatalog | undefined, key: string): string | undefined {
  let node: unknown = catalog
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null) return undefined
    node = Reflect.get(node, part)
  }
  return typeof node === 'string' ? node : undefined
}

/** Replaces `{name}` placeholders; unknown placeholders are left as written. */
export function interpolate(template: string, vars?: MessageVars): string {
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name]
    return value === undefined ? match : String(value)
  })
}

/**
 * Translator for `locale`. A key missing from that catalogue falls back to the default
 * locale (Spanish), then to the key itself, so a gap never renders as an empty string.
 */
export function createTranslator(
  locale: Locale,
  catalogs: Partial<Record<Locale, PartialCatalog>> = CATALOGS,
): Translate {
  return (key: MessageKey, vars?: MessageVars) => {
    const text = lookup(catalogs[locale], key) ?? lookup(catalogs[DEFAULT_LOCALE], key) ?? key
    return interpolate(text, vars)
  }
}
