import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../../shared/i18n'
import { BrandMark, buttonClass } from '../../shared/ui'

const navLinkClass = 'rounded-control px-1 py-1 text-sm text-ink-soft transition-colors hover:text-ink'

/** Floating white pill header used by the landing, legal pages and the blog. */
export function SiteHeader() {
  const { t } = useI18n()
  return (
    <header className="sticky top-3 z-30 mx-auto w-[calc(100%-1.5rem)] max-w-6xl rounded-full bg-surface py-2 pl-3 pr-2 shadow-scene sm:pl-4">
      <div className="flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2.5 rounded-control" aria-label={t('landing.brand')}>
          <BrandMark className="size-8" />
          <span className="text-base font-bold tracking-tight text-ink">{t('landing.brand')}</span>
        </Link>
        <nav aria-label={t('landing.navLabel')} className="hidden items-center gap-6 md:flex">
          <a href="/#como-funciona" className={navLinkClass}>
            {t('landing.navHow')}
          </a>
          <a href="/#conexiones" className={navLinkClass}>
            {t('landing.navConnections')}
          </a>
          <a href="/#preguntas" className={navLinkClass}>
            {t('landing.navFaq')}
          </a>
        </nav>
        <div className="flex items-center gap-1 sm:gap-2">
          <Link
            to="/login"
            className="inline-flex h-9 items-center rounded-full px-3 text-sm font-semibold text-ink transition-colors hover:bg-sunken"
          >
            {t('landing.login')}
          </Link>
          <Link to="/register" className={buttonClass({ variant: 'forest', size: 'sm', shape: 'pill', className: 'px-4' })}>
            {t('landing.register')}
          </Link>
        </div>
      </div>
    </header>
  )
}

/** Footer line: copyright with the compatible platforms, plus the legal and contact links. */
export function SiteFooter() {
  const { t } = useI18n()
  const linkClass = 'underline underline-offset-4 decoration-line-strong transition-colors hover:text-ink hover:decoration-ink'
  return (
    <footer className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-6 py-8 text-sm text-ink-soft sm:flex-row sm:items-center sm:justify-between">
      <p>{t('landing.footerCopy')}</p>
      <nav aria-label={t('landing.footerLabel')} className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Link to="/blog" className={linkClass}>
          {t('landing.footerBlog')}
        </Link>
        <Link to="/privacidad" className={linkClass}>
          {t('landing.footerPrivacy')}
        </Link>
        <Link to="/terminos-y-condiciones" className={linkClass}>
          {t('landing.footerTerms')}
        </Link>
        <a href="mailto:info@trainingtrack.es" className={linkClass}>
          {t('landing.footerContact')}
        </a>
      </nav>
    </footer>
  )
}

/** Scrolls to the top on mount (blog navigation). */
export function ScrollToTopOnMount() {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [])
  return null
}
