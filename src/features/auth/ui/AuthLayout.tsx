import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n'
import { BrandMark, cx } from '../../../shared/ui'

export interface AuthLayoutProps {
  title: string
  subtitle?: string
  children: ReactNode
  /** Line under the card, e.g. "¿No tienes cuenta? Crea una gratis". */
  footer?: ReactNode
}

/** Public auth frame: mist background, brand on top, one white rounded panel with the form. */
export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  const { t } = useI18n()
  return (
    <div className="flex min-h-dvh flex-col items-center bg-mist px-4 pb-10 pt-[calc(24px+env(safe-area-inset-top))] text-ink sm:justify-center sm:pt-10">
      <Link to="/" className="mb-6 flex items-center gap-2.5 rounded-control" aria-label={t('auth.backHome')}>
        <BrandMark className="size-10" />
        <span className="text-lg font-bold tracking-tight">{t('auth.brand')}</span>
      </Link>
      <main className="flex w-full max-w-md flex-col gap-6 rounded-panel bg-paper p-6 shadow-scene sm:p-8">
        <header className="flex flex-col gap-2">
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-balance">{title}</h1>
          {subtitle ? <p className="text-base leading-relaxed text-ink-soft">{subtitle}</p> : null}
        </header>
        {children}
      </main>
      {footer ? <p className="mt-6 text-center text-sm text-ink-soft">{footer}</p> : null}
    </div>
  )
}

export interface AuthNoticeProps {
  tone: 'error' | 'success'
  children: ReactNode
}

/** Inline status message for auth forms; errors are announced assertively. */
export function AuthNotice({ tone, children }: AuthNoticeProps) {
  return (
    <p
      role={tone === 'error' ? 'alert' : 'status'}
      className={cx(
        'rounded-control px-4 py-3 text-sm leading-relaxed',
        tone === 'error' ? 'bg-danger-surface text-ink' : 'bg-accent-surface text-ink',
      )}
    >
      {children}
    </p>
  )
}

export const authLinkClass = 'font-semibold text-accent-strong underline-offset-4 hover:underline'
