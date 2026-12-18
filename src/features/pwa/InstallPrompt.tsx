import { useEffect, useState } from 'react'
import { FiDownload, FiShare, FiX } from 'react-icons/fi'
import { useI18n } from '../../shared/i18n'
import { Button } from '../../shared/ui'
import { isIosDevice, isStandalone } from './environment'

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

/**
 * Install prompt for the PWA. Android/Chrome gets the native install button through
 * `beforeinstallprompt`; iOS Safari has no install prompt, so it explains Share -> Add to Home
 * Screen. Hidden when already installed as a standalone app or dismissed.
 */
export default function InstallPrompt() {
  const { t } = useI18n()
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

  if (standalone || dismissed) return null
  const showIos = ios && !installEvent
  if (!installEvent && !showIos) return null

  const dismiss = () => {
    setDismissed(true)
    try {
      window.localStorage.setItem(DISMISS_KEY, '1')
    } catch {
      // storage unavailable: hidden for this session only
    }
  }

  return (
    <aside
      aria-label={t('install.title')}
      className="fixed inset-x-3 bottom-[calc(88px+env(safe-area-inset-bottom))] z-50 flex items-start gap-3 rounded-panel bg-paper p-4 shadow-overlay lg:left-auto lg:right-4 lg:w-80"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-accent-surface text-accent-strong">
        {showIos ? <FiShare className="size-5" aria-hidden /> : <FiDownload className="size-5" aria-hidden />}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <p className="text-sm font-semibold text-ink">{t('install.title')}</p>
        <p className="text-xs leading-relaxed text-ink-soft">{showIos ? t('install.iosText') : t('install.androidText')}</p>
        {installEvent ? (
          <div>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                void installEvent.prompt()
                dismiss()
              }}
            >
              {t('install.install')}
            </Button>
          </div>
        ) : null}
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label={t('install.close')}
        className="rounded-control p-1.5 text-ink-muted hover:bg-sunken hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        <FiX className="size-4" aria-hidden />
      </button>
    </aside>
  )
}
