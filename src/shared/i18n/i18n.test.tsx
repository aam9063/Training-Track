import { act, fireEvent, render, screen } from '@testing-library/react'
import { LocaleProvider, LOCALE_STORAGE_KEY, createTranslator, interpolate, useI18n } from './index'
import { en } from './en'
import { es } from './es'

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  }
}

function Probe() {
  const { locale, setLocale, t } = useI18n()
  return (
    <div>
      <p data-testid="locale">{locale}</p>
      <p data-testid="send">{t('chat.composer.send')}</p>
      <button type="button" onClick={() => setLocale(locale === 'es' ? 'en' : 'es')}>
        switch
      </button>
    </div>
  )
}

/** Every leaf key of a catalogue, dotted. */
function keysOf(node: unknown, prefix = ''): string[] {
  if (typeof node === 'string') return [prefix]
  if (typeof node !== 'object' || node === null) return []
  return Object.entries(node).flatMap(([k, v]) => keysOf(v, prefix ? `${prefix}.${k}` : k))
}

describe('createTranslator', () => {
  it('interpolates {vars} and leaves unknown placeholders untouched', () => {
    const t = createTranslator('es')
    expect(t('chat.tool.planRange', { from: '1 dic', to: '31 dic' })).toBe('Del 1 dic al 31 dic')
    expect(t('chat.tool.sessionsCount', { count: 12 })).toBe('12 sesiones')
    expect(interpolate('Hola {name}, {missing}', { name: 'Ana' })).toBe('Hola Ana, {missing}')
  })

  it('falls back to Spanish, then to the key, when a catalogue misses a key', () => {
    const t = createTranslator('en', { es, en: { chat: { title: 'Chat EN' } } })
    expect(t('chat.title')).toBe('Chat EN')
    expect(t('chat.composer.send')).toBe('Enviar')
    const bare = createTranslator('en', { en: {} })
    expect(bare('chat.composer.send')).toBe('chat.composer.send')
  })

  it('keeps the English catalogue complete and different from Spanish', () => {
    expect(keysOf(en).sort()).toEqual(keysOf(es).sort())
    expect(createTranslator('en')('chat.composer.send')).toBe('Send')
  })
})

describe('LocaleProvider', () => {
  it('renders Spanish without a provider', () => {
    render(<Probe />)
    expect(screen.getByTestId('send')).toHaveTextContent('Enviar')
  })

  it('defaults to the athlete profile locale and sets <html lang> and dir', () => {
    render(
      <LocaleProvider profileLocale="en" storage={memoryStorage()}>
        <Probe />
      </LocaleProvider>,
    )
    expect(screen.getByTestId('locale')).toHaveTextContent('en')
    expect(screen.getByTestId('send')).toHaveTextContent('Send')
    expect(document.documentElement.lang).toBe('en')
    expect(document.documentElement.dir).toBe('ltr')
  })

  it('switches locale, persists it and prefers it over the profile afterwards', () => {
    const storage = memoryStorage()
    const { unmount } = render(
      <LocaleProvider profileLocale="es" storage={storage}>
        <Probe />
      </LocaleProvider>,
    )
    act(() => fireEvent.click(screen.getByRole('button', { name: 'switch' })))
    expect(screen.getByTestId('send')).toHaveTextContent('Send')
    expect(storage.data.get(LOCALE_STORAGE_KEY)).toBe('en')
    unmount()

    render(
      <LocaleProvider profileLocale="es" storage={storage}>
        <Probe />
      </LocaleProvider>,
    )
    expect(screen.getByTestId('locale')).toHaveTextContent('en')
  })

  it('ignores an unknown stored or profile locale', () => {
    render(
      <LocaleProvider profileLocale="fr" storage={memoryStorage({ [LOCALE_STORAGE_KEY]: 'de' })}>
        <Probe />
      </LocaleProvider>,
    )
    expect(screen.getByTestId('locale')).toHaveTextContent('es')
  })
})
