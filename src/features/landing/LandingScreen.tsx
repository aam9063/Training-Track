import {
  FiActivity,
  FiCalendar,
  FiDownload,
  FiMap,
  FiMessageCircle,
  FiMic,
  FiShield,
  FiSmartphone,
  FiWatch,
} from 'react-icons/fi'
import { Link } from 'react-router-dom'
import useSEO from '../../hooks/useSEO'
import { useI18n } from '../../shared/i18n'
import { Button } from '../../shared/ui'
import { SiteFooter, SiteHeader } from './SiteChrome'

function Hero() {
  const { t } = useI18n()
  return (
    <section className="mx-auto grid w-full max-w-5xl grid-cols-1 items-center gap-8 px-4 pb-12 pt-10 lg:grid-cols-[1.1fr_1fr] lg:gap-10 lg:pt-16">
      <div className="flex flex-col items-start gap-5">
        <h1 className="text-4xl font-semibold leading-tight tracking-tight text-ink text-balance sm:text-5xl">
          {t('landing.heroTitle')}{' '}
          <span className="block text-accent-strong">{t('landing.heroTitleAccent')}</span>
        </h1>
        <p className="max-w-[52ch] text-base leading-relaxed text-ink-soft sm:text-lg">{t('landing.heroSubtitle')}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/register">
            <Button variant="primary" size="lg">
              {t('landing.heroCta')}
            </Button>
          </Link>
          <Link to="/login">
            <Button variant="secondary" size="lg">
              {t('landing.heroSecondary')}
            </Button>
          </Link>
        </div>
      </div>

      <figure aria-label={t('landing.chatDemoTitle')} className="flex flex-col gap-3 rounded-panel bg-paper p-4 shadow-scene">
        <figcaption className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">
          <FiMessageCircle className="size-4 text-accent-strong" aria-hidden />
          {t('landing.chatDemoTitle')}
        </figcaption>
        <p className="ml-auto max-w-[85%] rounded-control bg-accent-strong px-3.5 py-2.5 text-sm text-on-accent">{t('landing.chatDemoUser')}</p>
        <p className="mr-auto max-w-[90%] rounded-control bg-raised px-3.5 py-2.5 text-sm leading-relaxed text-ink">{t('landing.chatDemoReply')}</p>
        <p className="flex items-center gap-2 rounded-control bg-accent-surface px-3.5 py-2.5 text-sm font-medium text-accent-strong">
          <FiCalendar className="size-4 shrink-0" aria-hidden />
          {t('landing.chatDemoSession')}
        </p>
      </figure>
    </section>
  )
}

function Steps() {
  const { t } = useI18n()
  const steps = [
    { icon: FiWatch, title: t('landing.step1Title'), text: t('landing.step1Text') },
    { icon: FiMic, title: t('landing.step2Title'), text: t('landing.step2Text') },
    { icon: FiActivity, title: t('landing.step3Title'), text: t('landing.step3Text') },
  ]
  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-12">
      <h2 className="pb-6 text-2xl font-semibold tracking-tight text-ink">{t('landing.stepsTitle')}</h2>
      <ol className="grid grid-cols-1 gap-6 md:grid-cols-3">
        {steps.map((step, index) => (
          <li key={step.title} className="flex flex-col gap-2">
            <span className="flex items-center gap-2 text-sm font-semibold text-accent-strong">
              <span className="num flex size-8 items-center justify-center rounded-control bg-accent-surface">{index + 1}</span>
              <step.icon className="size-4" aria-hidden />
            </span>
            <h3 className="text-base font-semibold text-ink">{step.title}</h3>
            <p className="text-sm leading-relaxed text-ink-soft">{step.text}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Features() {
  const { t } = useI18n()
  const features = [
    { icon: FiMessageCircle, title: t('landing.features.chatTitle'), text: t('landing.features.chatText') },
    { icon: FiCalendar, title: t('landing.features.calendarTitle'), text: t('landing.features.calendarText') },
    { icon: FiMap, title: t('landing.features.analysisTitle'), text: t('landing.features.analysisText') },
    { icon: FiActivity, title: t('landing.features.planTitle'), text: t('landing.features.planText') },
    { icon: FiSmartphone, title: t('landing.features.pwaTitle'), text: t('landing.features.pwaText') },
  ]
  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-12">
      <h2 className="pb-6 text-2xl font-semibold tracking-tight text-ink">{t('landing.featuresTitle')}</h2>
      <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        {features.map((feature, index) => (
          <li key={feature.title} className={index === 0 ? 'flex flex-col gap-2 sm:col-span-2 sm:max-w-[60ch]' : 'flex flex-col gap-2'}>
            <span className="flex size-10 items-center justify-center rounded-control bg-accent-surface text-accent-strong">
              <feature.icon className="size-5" aria-hidden />
            </span>
            <h3 className="text-base font-semibold text-ink">{feature.title}</h3>
            <p className="text-sm leading-relaxed text-ink-soft">{feature.text}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}

function FreeBanner() {
  const { t } = useI18n()
  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-6">
      <div className="flex flex-col gap-1 rounded-panel bg-accent-surface p-6">
        <h2 className="text-xl font-semibold text-accent-strong">{t('landing.freeTitle')}</h2>
        <p className="max-w-[70ch] text-sm leading-relaxed text-ink">{t('landing.freeText')}</p>
      </div>
    </section>
  )
}

function Install() {
  const { t } = useI18n()
  return (
    <section id="instalar" className="mx-auto w-full max-w-5xl scroll-mt-24 px-4 py-12">
      <h2 className="flex items-center gap-2 pb-5 text-2xl font-semibold tracking-tight text-ink">
        <FiDownload className="size-5 text-accent-strong" aria-hidden />
        {t('landing.installTitle')}
      </h2>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5 rounded-panel bg-paper p-5 shadow-scene">
          <h3 className="text-base font-semibold text-ink">{t('landing.installIosTitle')}</h3>
          <p className="text-sm leading-relaxed text-ink-soft">{t('landing.installIosText')}</p>
        </div>
        <div className="flex flex-col gap-1.5 rounded-panel bg-paper p-5 shadow-scene">
          <h3 className="text-base font-semibold text-ink">{t('landing.installAndroidTitle')}</h3>
          <p className="text-sm leading-relaxed text-ink-soft">{t('landing.installAndroidText')}</p>
        </div>
      </div>
    </section>
  )
}

function DataSection() {
  const { t } = useI18n()
  const lines = [t('landing.dataIntervals'), t('landing.dataStrava'), t('landing.dataNumbers')]
  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-12">
      <h2 className="flex items-center gap-2 pb-4 text-2xl font-semibold tracking-tight text-ink">
        <FiShield className="size-5 text-accent-strong" aria-hidden />
        {t('landing.dataTitle')}
      </h2>
      <ul className="flex max-w-[75ch] flex-col gap-3">
        {lines.map((line) => (
          <li key={line} className="text-sm leading-relaxed text-ink-soft">
            {line}
          </li>
        ))}
      </ul>
    </section>
  )
}

function Faq() {
  const { t } = useI18n()
  const items = [
    [t('landing.faq1Q'), t('landing.faq1A')],
    [t('landing.faq2Q'), t('landing.faq2A')],
    [t('landing.faq3Q'), t('landing.faq3A')],
    [t('landing.faq4Q'), t('landing.faq4A')],
    [t('landing.faq5Q'), t('landing.faq5A')],
  ]
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-12">
      <h2 className="pb-4 text-2xl font-semibold tracking-tight text-ink">{t('landing.faqTitle')}</h2>
      <div className="flex flex-col gap-2">
        {items.map(([question, answer]) => (
          <details key={question} className="rounded-control bg-paper p-4 shadow-scene">
            <summary className="cursor-pointer text-sm font-semibold text-ink">{question}</summary>
            <p className="pt-2 text-sm leading-relaxed text-ink-soft">{answer}</p>
          </details>
        ))}
      </div>
    </section>
  )
}

function FinalCta() {
  const { t } = useI18n()
  return (
    <section className="mx-auto w-full max-w-5xl px-4 pb-6 pt-4">
      <div className="flex flex-col items-start gap-3 rounded-panel bg-paper p-6 shadow-scene">
        <h2 className="text-2xl font-semibold tracking-tight text-ink">{t('landing.finalTitle')}</h2>
        <p className="text-sm leading-relaxed text-ink-soft">{t('landing.finalText')}</p>
        <Link to="/register">
          <Button variant="primary" size="lg">
            {t('landing.heroCta')}
          </Button>
        </Link>
      </div>
    </section>
  )
}

export function LandingScreen() {
  const { t } = useI18n()
  useSEO({
    title: `${t('landing.heroTitle')} ${t('landing.heroTitleAccent')} — TrainingTrack`,
    description: t('landing.heroSubtitle'),
    path: '/',
  })
  return (
    <div className="min-h-screen bg-canvas pb-6">
      <SiteHeader />
      <main>
        <Hero />
        <Steps />
        <Features />
        <FreeBanner />
        <Install />
        <DataSection />
        <Faq />
        <FinalCta />
      </main>
      <SiteFooter />
    </div>
  )
}
