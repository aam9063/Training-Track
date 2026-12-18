import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { I18nContext, type I18nValue } from './context'
import { createTranslator } from './translate'
import { DEFAULT_LOCALE, isLocale, type Locale } from './types'

export const LOCALE_STORAGE_KEY = 'tt.locale'

interface LocaleStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}

function browserStorage(): LocaleStorage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export interface LocaleProviderProps {
  children: ReactNode
  /** `athletes.locale` of the signed-in athlete; used until the user picks a locale here. */
  profileLocale?: string | null
  /** Defaults to `window.localStorage`. */
  storage?: LocaleStorage | null
}

/**
 * Locale for the app. Order: the locale saved with `setLocale`, then the athlete profile, then
 * Spanish. Keeps `<html lang>` in sync; both locales are left-to-right.
 */
export function LocaleProvider({ children, profileLocale, storage }: LocaleProviderProps) {
  const store = storage === undefined ? browserStorage() : storage
  const [saved, setSaved] = useState<Locale | null>(() => {
    try {
      const value = store?.getItem(LOCALE_STORAGE_KEY)
      return isLocale(value) ? value : null
    } catch {
      return null
    }
  })
  const locale: Locale = saved ?? (isLocale(profileLocale) ? profileLocale : DEFAULT_LOCALE)

  const setLocale = useCallback(
    (next: Locale) => {
      try {
        store?.setItem(LOCALE_STORAGE_KEY, next)
      } catch {
        // Private mode or quota: keep the choice for this session only.
      }
      setSaved(next)
    },
    [store],
  )

  useEffect(() => {
    document.documentElement.lang = locale
    document.documentElement.dir = 'ltr'
  }, [locale])

  const value = useMemo<I18nValue>(() => ({ locale, setLocale, t: createTranslator(locale), dir: 'ltr' }), [locale, setLocale])
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>
}
