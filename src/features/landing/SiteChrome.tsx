import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useI18n } from '../../shared/i18n'
import { Button } from '../../shared/ui'

/** Floating header pill used by the landing and the blog. */
export function SiteHeader() {
  const { t } = useI18n()
  return (
    <header className="sticky top-3 z-30 mx-auto w-[calc(100%-1.5rem)] max-w-5xl rounded-panel bg-paper/95 px-4 py-2 shadow-scene backdrop-blur-none">
      <div className="flex items-center justify-between gap-3">
        <Link to="/" className="flex items-center gap-2" aria-label="TrainingTrack">
          <img src="/img/logo_192.png" alt="" className="h-8 w-8 rounded-lg" />
          <span className="text-base font-semibold tracking-tight text-ink">
            Training<span className="text-accent-strong">Track</span>
          </span>
        </Link>
        <nav aria-label="Principal" className="hidden items-center gap-5 text-sm font-medium text-ink-soft sm:flex">
          <Link to="/" className="hover:text-ink">
            {t('landing.navHome')}
          </Link>
          <a href="/#instalar" className="hover:text-ink">
            {t('landing.navInstall')}
          </a>
          <Link to="/blog" className="hover:text-ink">
            {t('landing.navBlog')}
          </Link>
        </nav>
        <div className="flex items-center gap-2">
          <Link to="/login">
            <Button variant="ghost" size="sm">
              {t('landing.login')}
            </Button>
          </Link>
          <Link to="/register">
            <Button variant="primary" size="sm">
              {t('landing.register')}
            </Button>
          </Link>
        </div>
      </div>
    </header>
  )
}

export function SiteFooter() {
  const { t } = useI18n()
  return (
    <footer className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 py-10 text-sm text-ink-soft">
      <nav aria-label="Pie" className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Link to="/blog" className="hover:text-ink">
          {t('landing.footerBlog')}
        </Link>
        <Link to="/privacidad" className="hover:text-ink">
          {t('landing.footerPrivacy')}
        </Link>
        <Link to="/terminos-y-condiciones" className="hover:text-ink">
          {t('landing.footerTerms')}
        </Link>
        <a href="mailto:info@trainingtrack.es" className="hover:text-ink">
          {t('landing.footerContact')}
        </a>
      </nav>
      <p className="text-xs text-ink-muted">{t('landing.footerNote')}</p>
    </footer>
  )
}

/** Smooth scroll to the top on mount (blog navigation). */
export function ScrollToTopOnMount() {
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [])
  return null
}
