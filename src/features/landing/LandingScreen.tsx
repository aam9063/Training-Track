import { FiArrowUpRight, FiChevronDown, FiMic } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import useSEO from '../../hooks/useSEO'
import { useI18n, type MessageKey } from '../../shared/i18n'
import { buttonClass, cx } from '../../shared/ui'
import { SiteFooter, SiteHeader } from './SiteChrome'

const sectionClass = 'mx-auto w-full max-w-6xl px-6'
const h2Class = 'text-3xl font-bold leading-[1.1] tracking-tight text-ink text-balance sm:text-4xl'
const bodyClass = 'text-base leading-relaxed text-ink-soft text-pretty'

function Sparkline({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 24" fill="none" aria-hidden="true" className={className}>
      <path d="M2 18c5 0 6-12 12-12s6 10 11 10 6-9 11-9 6 6 10 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}

function ChatPreview() {
  const { t } = useI18n()
  return (
    <figure aria-label={t('landing.demo.label')} className="flex flex-col overflow-hidden rounded-panel bg-paper shadow-scene">
      <figcaption className="flex items-center justify-between border-b border-line px-5 py-3.5 text-sm">
        <span className="font-semibold text-ink">{t('landing.demo.title')}</span>
        <span className="text-xs text-ink-muted">{t('landing.demo.sample')}</span>
      </figcaption>
      <div className="flex flex-col gap-3 px-5 py-4">
        <div className="ml-auto flex max-w-[85%] flex-col gap-1 rounded-tile bg-forest px-4 py-3 text-on-forest">
          <span className="flex items-center gap-1.5 text-xs opacity-75">
            <FiMic className="size-3" aria-hidden />
            {t('landing.demo.dictated')}
          </span>
          <p className="text-sm leading-snug">{t('landing.demo.user')}</p>
        </div>
        <p className="text-sm leading-relaxed text-ink text-pretty">{t('landing.demo.reply1')}</p>
        <p className="text-sm leading-relaxed text-ink text-pretty">{t('landing.demo.reply2')}</p>
        <div className="flex items-center gap-3 rounded-tile bg-sunken p-3">
          <span className="flex h-10 w-14 shrink-0 items-center justify-center rounded-control bg-paper text-accent-strong">
            <Sparkline className="h-5 w-10" />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="text-sm font-semibold text-ink">{t('landing.demo.sessionTitle')}</span>
            <span className="num text-xs text-ink-muted">{t('landing.demo.sessionMeta')}</span>
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="rounded-full bg-accent-surface px-3 py-1.5 text-xs font-semibold text-accent-strong">{t('landing.demo.chip1')}</span>
          <span className="rounded-full bg-accent-surface px-3 py-1.5 text-xs font-semibold text-accent-strong">{t('landing.demo.chip2')}</span>
        </div>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3">
        <span className="text-sm text-ink-muted">{t('landing.demo.composer')}</span>
        <span aria-hidden="true" className="flex size-9 items-center justify-center rounded-full bg-accent-strong text-on-accent">
          <FiMic className="size-4" />
        </span>
      </div>
    </figure>
  )
}

function Hero() {
  const { t } = useI18n()
  return (
    <section className={cx(sectionClass, 'grid grid-cols-1 items-center gap-10 pb-14 pt-12 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:pb-20 lg:pt-20')}>
      <div className="flex flex-col items-start gap-6">
        <h1 className="text-5xl font-extrabold leading-[1.02] tracking-tight text-ink text-balance sm:text-6xl">{t('landing.heroTitle')}</h1>
        <p className={cx(bodyClass, 'max-w-[52ch] sm:text-lg')}>{t('landing.heroText')}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/register" className={buttonClass({ variant: 'terracotta', size: 'lg' })}>
            {t('landing.heroPrimary')}
          </Link>
          <Link
            to="/login"
            className="inline-flex h-12 items-center justify-center rounded-control border border-ink px-5 text-base font-semibold text-ink transition-colors hover:bg-sunken focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {t('landing.heroSecondary')}
          </Link>
        </div>
        <p className="text-sm text-ink-muted">{t('landing.heroCaption')}</p>
      </div>
      <ChatPreview />
    </section>
  )
}

function StatsStrip() {
  const { t } = useI18n()
  const stats: Array<[MessageKey, MessageKey]> = [
    ['landing.stats.distance', 'landing.stats.distanceLabel'],
    ['landing.stats.sessions', 'landing.stats.sessionsLabel'],
    ['landing.stats.elevation', 'landing.stats.elevationLabel'],
    ['landing.stats.time', 'landing.stats.timeLabel'],
  ]
  return (
    <section aria-label={t('landing.stats.label')} className="border-y border-line">
      <dl className={cx(sectionClass, 'grid grid-cols-2 gap-x-6 gap-y-4 py-6 sm:grid-cols-4')}>
        {stats.map(([value, label]) => (
          <div key={value} className="flex flex-col-reverse gap-0.5">
            <dt className="text-sm text-ink-muted">{t(label)}</dt>
            <dd className="num text-2xl font-bold tracking-tight text-ink">{t(value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function TalkSection() {
  const { t } = useI18n()
  const questions: MessageKey[] = ['landing.talkQ1', 'landing.talkQ2', 'landing.talkQ3', 'landing.talkQ4']
  return (
    <section id="como-funciona" aria-labelledby="landing-talk" className={cx(sectionClass, 'grid scroll-mt-24 grid-cols-1 gap-10 py-20 lg:grid-cols-2 lg:gap-16')}>
      <div className="flex flex-col gap-4">
        <h2 id="landing-talk" className={h2Class}>
          {t('landing.talkTitle')}
        </h2>
        <p className={cx(bodyClass, 'max-w-[50ch]')}>{t('landing.talkText')}</p>
      </div>
      <ul className="flex flex-col border-t-2 border-ink">
        {questions.map((key) => (
          <li key={key} className="border-b border-line py-4 text-base text-ink">
            {t(key)}
          </li>
        ))}
      </ul>
    </section>
  )
}

type DayKind = 'rest' | 'planned' | 'key'

function PlanPreview() {
  const { t } = useI18n()
  const days: Array<{ day: MessageKey; name: MessageKey; meta?: MessageKey; kind: DayKind }> = [
    { day: 'landing.plan.mon', name: 'landing.plan.rest', kind: 'rest' },
    { day: 'landing.plan.tue', name: 'landing.plan.intervals', meta: 'landing.plan.intervalsMeta', kind: 'planned' },
    { day: 'landing.plan.wed', name: 'landing.plan.strength', meta: 'landing.plan.strengthMeta', kind: 'rest' },
    { day: 'landing.plan.thu', name: 'landing.plan.easy', meta: 'landing.plan.easyMeta', kind: 'planned' },
    { day: 'landing.plan.fri', name: 'landing.plan.rest', kind: 'rest' },
    { day: 'landing.plan.sat', name: 'landing.plan.tempo', meta: 'landing.plan.tempoMeta', kind: 'planned' },
    { day: 'landing.plan.sun', name: 'landing.plan.long', meta: 'landing.plan.longMeta', kind: 'key' },
  ]
  const tone: Record<DayKind, string> = {
    rest: 'bg-sunken text-ink-soft',
    planned: 'bg-accent-surface text-ink',
    key: 'bg-accent-strong text-on-accent',
  }
  return (
    <figure aria-label={t('landing.plan.label')} className="flex flex-col gap-3 rounded-panel bg-paper p-4 shadow-scene sm:p-5">
      <figcaption className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-semibold text-ink">{t('landing.plan.title')}</span>
        <span className="num text-xs text-ink-muted">{t('landing.plan.total')}</span>
      </figcaption>
      <div className="overflow-x-auto">
      <ol className="grid min-w-[30rem] grid-cols-7 gap-1.5">
        {days.map((d) => (
          <li key={d.day} className="flex min-w-0 flex-col gap-1">
            <span className="text-[11px] text-ink-muted">{t(d.day)}</span>
            <span className={cx('flex min-h-20 flex-col gap-0.5 rounded-control p-1.5 sm:p-2', tone[d.kind])}>
              <span className="break-words text-[11px] font-semibold leading-tight">{t(d.name)}</span>
              {d.meta ? <span className="num text-[11px] leading-tight">{t(d.meta)}</span> : null}
            </span>
          </li>
        ))}
      </ol>
      </div>
    </figure>
  )
}

function PlanSection() {
  const { t } = useI18n()
  return (
    <section aria-labelledby="landing-plan" className={cx(sectionClass, 'grid grid-cols-1 items-center gap-10 py-20 lg:grid-cols-[1.35fr_1fr] lg:gap-14')}>
      <div className="order-2 lg:order-1">
        <PlanPreview />
      </div>
      <div className="order-1 flex flex-col gap-4 lg:order-2">
        <h2 id="landing-plan" className={h2Class}>
          {t('landing.planTitle')}
        </h2>
        <p className={cx(bodyClass, 'max-w-[50ch]')}>{t('landing.planText')}</p>
      </div>
    </section>
  )
}

function AnalysisPreview() {
  const { t } = useI18n()
  const stats: Array<[MessageKey, MessageKey, MessageKey]> = [
    ['landing.analysis.pace', 'landing.analysis.paceValue', 'landing.analysis.paceUnit'],
    ['landing.analysis.zone', 'landing.analysis.zoneValue', 'landing.analysis.zoneUnit'],
    ['landing.analysis.drift', 'landing.analysis.driftValue', 'landing.analysis.driftUnit'],
  ]
  return (
    <figure aria-label={t('landing.analysis.label')} className="overflow-hidden rounded-panel bg-paper shadow-scene">
      <svg viewBox="0 0 400 170" className="block h-auto w-full bg-accent-surface text-accent-strong" aria-hidden="true">
        <g className="text-line-strong" stroke="currentColor" fill="none" strokeWidth="1">
          <path d="M0 40c60-18 120 12 200-4s140-20 200-6" />
          <path d="M0 95c70-22 140 18 210 2s130-24 190-8" />
          <path d="M0 140c80-14 150 14 220 0s120-16 180-4" />
        </g>
        <path d="M45 120C80 95 95 50 130 48s55 40 90 38 45-55 75-56 40 40 75 42" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="45" cy="120" r="5" className="fill-ink" />
        <circle cx="370" cy="72" r="5.5" className="fill-paper" stroke="currentColor" strokeWidth="2.5" />
      </svg>
      <dl className="grid grid-cols-3 divide-x divide-line border-t border-line">
        {stats.map(([label, value, unit]) => (
          <div key={label} className="flex flex-col-reverse gap-0.5 px-4 py-3">
            <dd className="num text-xl font-bold text-ink">
              {t(value)}
              <span className="text-xs font-normal text-ink-muted">{t(unit)}</span>
            </dd>
            <dt className="text-xs text-ink-muted">{t(label)}</dt>
          </div>
        ))}
      </dl>
    </figure>
  )
}

function AnalysisSection() {
  const { t } = useI18n()
  return (
    <section aria-labelledby="landing-analysis" className={cx(sectionClass, 'grid grid-cols-1 items-center gap-10 py-20 lg:grid-cols-[1fr_1.15fr] lg:gap-16')}>
      <div className="flex flex-col gap-4">
        <h2 id="landing-analysis" className={h2Class}>
          {t('landing.analysisTitle')}
        </h2>
        <p className={cx(bodyClass, 'max-w-[50ch]')}>{t('landing.analysisText')}</p>
      </div>
      <AnalysisPreview />
    </section>
  )
}

function SourcesBand() {
  const { t } = useI18n()
  const rows: Array<[MessageKey, MessageKey]> = [
    ['landing.stravaName', 'landing.stravaText'],
    ['landing.intervalsName', 'landing.intervalsText'],
  ]
  return (
    <section id="conexiones" aria-labelledby="landing-sources" className="scroll-mt-24 bg-forest text-on-forest">
      <div className={cx(sectionClass, 'grid grid-cols-1 gap-10 py-20 lg:grid-cols-2 lg:gap-16')}>
        <div className="flex flex-col gap-4">
          <h2 id="landing-sources" className="text-3xl font-bold leading-[1.1] tracking-tight text-balance sm:text-4xl">
            {t('landing.sourcesTitle')}
          </h2>
          <p className="max-w-[50ch] text-base leading-relaxed opacity-80">{t('landing.sourcesText')}</p>
          <p className="text-sm opacity-70">{t('landing.sourcesNote')}</p>
        </div>
        <dl className="flex flex-col border-t border-on-forest/20">
          {rows.map(([name, text]) => (
            <div key={name} className="grid grid-cols-1 gap-2 border-b border-on-forest/20 py-5 sm:grid-cols-[9rem_1fr] sm:gap-6">
              <dt className="text-base font-bold">{t(name)}</dt>
              <dd className="text-sm leading-relaxed opacity-80">{t(text)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  )
}

function ScopeSection() {
  const { t } = useI18n()
  const does: MessageKey[] = ['landing.does1', 'landing.does2', 'landing.does3', 'landing.does4']
  const doesNot: MessageKey[] = ['landing.doesNot1', 'landing.doesNot2', 'landing.doesNot3', 'landing.doesNot4']
  const list = (title: MessageKey, items: MessageKey[]) => (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-bold text-ink">{t(title)}</h3>
      <ul className="flex flex-col gap-2.5">
        {items.map((key) => (
          <li key={key} className="text-sm leading-relaxed text-ink-soft">
            {t(key)}
          </li>
        ))}
      </ul>
    </div>
  )
  return (
    <section aria-labelledby="landing-scope" className={cx(sectionClass, 'grid grid-cols-1 gap-10 py-20 lg:grid-cols-2 lg:gap-16')}>
      <h2 id="landing-scope" className={h2Class}>
        {t('landing.scopeTitle')}
      </h2>
      <div className="grid grid-cols-1 gap-8 sm:grid-cols-2">
        {list('landing.doesTitle', does)}
        {list('landing.doesNotTitle', doesNot)}
      </div>
    </section>
  )
}

function Faq() {
  const { t } = useI18n()
  const items: Array<[MessageKey, MessageKey]> = [
    ['landing.faq1Q', 'landing.faq1A'],
    ['landing.faq2Q', 'landing.faq2A'],
    ['landing.faq3Q', 'landing.faq3A'],
    ['landing.faq4Q', 'landing.faq4A'],
    ['landing.faq5Q', 'landing.faq5A'],
  ]
  return (
    <section id="preguntas" aria-labelledby="landing-faq" className="mx-auto w-full max-w-3xl scroll-mt-24 border-t border-line px-6 py-20">
      <h2 id="landing-faq" className={cx(h2Class, 'pb-6')}>
        {t('landing.faqTitle')}
      </h2>
      <div className="border-t-2 border-ink">
        {items.map(([question, answer]) => (
          <details key={question} className="group border-b border-line">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-base font-semibold text-ink [&::-webkit-details-marker]:hidden">
              {t(question)}
              <FiChevronDown className="size-4 shrink-0 text-ink-muted transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <p className="max-w-[60ch] pb-5 text-sm leading-relaxed text-ink-soft">{t(answer)}</p>
          </details>
        ))}
      </div>
    </section>
  )
}

function FinalCta() {
  const { t } = useI18n()
  return (
    <section aria-labelledby="landing-cta" className="bg-accent-strong text-on-accent">
      <div className={cx(sectionClass, 'flex flex-col items-start gap-6 py-16 sm:flex-row sm:items-center sm:justify-between')}>
        <h2 id="landing-cta" className="max-w-[30ch] text-3xl font-bold leading-[1.1] tracking-tight text-balance sm:text-4xl">
          {t('landing.ctaTitle')}
        </h2>
        <Link to="/register" className={buttonClass({ variant: 'inverse', size: 'lg', shape: 'pill', className: 'shrink-0 px-6' })}>
          {t('landing.ctaButton')}
          <FiArrowUpRight className="size-4" aria-hidden />
        </Link>
      </div>
    </section>
  )
}

/** Public landing (`/`), rebrand v2: see docs/design/rebrand.md, section Landing. */
export function LandingScreen() {
  const { t } = useI18n()
  useSEO({ title: t('landing.seoTitle'), description: t('landing.seoDescription'), path: '/' })
  return (
    <div className="min-h-screen bg-mist pt-3 text-ink">
      <SiteHeader />
      <main>
        <Hero />
        <StatsStrip />
        <TalkSection />
        <PlanSection />
        <AnalysisSection />
        <SourcesBand />
        <ScopeSection />
        <Faq />
        <FinalCta />
      </main>
      <SiteFooter />
    </div>
  )
}
