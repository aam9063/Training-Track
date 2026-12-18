import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useI18n } from '../../shared/i18n'
import { Button } from '../../shared/ui'
import { isIosDevice, isStandalone } from './environment'
import { IosInstallSteps } from './InstallSteps'

interface InstallEvent extends Event {
  prompt(): Promise<void>
}

const DISMISS_KEY = 'tt.install.dismissed'

function wasDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_KEY) === '1'
  } catch {
    return false
  }
}

/** The sheet belongs to the app: never over the public pages or the onboarding (it has its own install step). */
function isAppRoute(pathname: string): boolean {
  return pathname.startsWith('/athlete') && !pathname.startsWith('/athlete/welcome')
}

/**
 * Install sheet for the PWA (design mobile 4). iOS Safari has no install prompt, so a bottom
 * sheet explains Compartir → Añadir a pantalla de inicio; Android/Chrome gets the native prompt
 * through `beforeinstallprompt` in the same sheet. Hidden when running standalone or once
 * dismissed (localStorage).
 */
export default function InstallPrompt() {
  const { t } = useI18n()
  const { pathname } = useLocation()
  const titleId = useId()
  const subtitleId = useId()
  const primaryRef = useRef<HTMLButtonElement>(null)
  const [installEvent, setInstallEvent] = useState<InstallEvent | null>(null)
  const [dismissed, setDismissed] = useState<boolean>(() => wasDismissed())
  const [ios] = useState<boolean>(() => isIosDevice())
  const [standalone] = useState<boolean>(() => isStandalone())

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault()
      setInstallEvent(event as InstallEvent)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const showIos = ios && !installEvent
  const open = !standalone && !dismissed && isAppRoute(pathname) && (showIos || installEvent !== null)

  const dismiss = useCallback(() => {
    setDismissed(true)
    try {
      window.localStorage.setItem(DISMISS_KEY, '1')
    } catch {
      // storage unavailable: hidden for this session only
    }
  }, [])

  useEffect(() => {
    if (!open) return
    primaryRef.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') dismiss()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, dismiss])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6">
      <div data-testid="install-overlay" aria-hidden="true" className="absolute inset-0 bg-overlay" onClick={dismiss} />
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitleId}
        className="relative flex w-full flex-col gap-5 rounded-t-panel bg-raised px-6 pb-[calc(24px+env(safe-area-inset-bottom))] pt-3 shadow-overlay sm:max-w-md sm:rounded-panel sm:pb-6"
      >
        <span aria-hidden="true" className="mx-auto h-1.5 w-10 rounded-full bg-line-strong sm:hidden" />
        <div className="flex flex-col gap-2">
          <h2 id={titleId} className="text-3xl font-extrabold leading-tight tracking-tight text-ink">
            {showIos ? t('install.iosTitle') : t('install.androidTitle')}
          </h2>
          <p id={subtitleId} className="text-base leading-relaxed text-ink-soft">
            {t('install.subtitle')}
          </p>
        </div>
        {showIos ? <IosInstallSteps /> : null}
        <div className="grid grid-cols-2 gap-3">
          <Button variant="outline" size="lg" onClick={dismiss}>
            {t('install.notNow')}
          </Button>
          {installEvent ? (
            <Button
              ref={primaryRef}
              variant="primary"
              size="lg"
              onClick={() => {
                void installEvent.prompt()
                dismiss()
              }}
            >
              {t('install.install')}
            </Button>
          ) : (
            <Button ref={primaryRef} variant="primary" size="lg" onClick={dismiss}>
              {t('install.gotIt')}
            </Button>
          )}
        </div>
      </section>
    </div>
  )
}
