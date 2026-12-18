import { createContext, useContext } from 'react'
import { createTranslator } from './translate'
import { DEFAULT_LOCALE, type Locale, type Translate } from './types'

export interface I18nValue {
  locale: Locale
  /** Persists the choice in localStorage; it wins over the profile locale afterwards. */
  setLocale: (locale: Locale) => void
  t: Translate
  dir: 'ltr'
}

const fallback: I18nValue = {
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
  t: createTranslator(DEFAULT_LOCALE),
  dir: 'ltr',
}

export const I18nContext = createContext<I18nValue>(fallback)

/** Current locale and translator. Outside a LocaleProvider it renders Spanish. */
export function useI18n(): I18nValue {
  return useContext(I18nContext)
}
