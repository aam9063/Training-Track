import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { FiChevronRight } from 'react-icons/fi'
import { AndroidInstallSteps, IosInstallSteps } from '../../pwa'
import { useI18n } from '../../../shared/i18n'
import { BrandMark, Button, Field, cx } from '../../../shared/ui'
import type { ConnectProvider, OnboardingClient } from '../api/onboardingClient'
import { buildGoalPatch } from '../model/goal'

export type OnboardingStep = 1 | 2 | 3

const TOTAL_STEPS = 3
/** Same key the Perfil screen reads to finish the OAuth callback. */
const CONNECT_PROVIDER_KEY = 'tt.connect.provider'

export interface OnboardingScreenProps {
  client: OnboardingClient
  /** Called once `onboarding_completed` is saved. */
  onFinished: () => void
  /** Leaves the app for the provider's authorize URL. Defaults to `window.location.assign`. */
  navigateTo?: (url: string) => void
  initialStep?: OnboardingStep
}

function Progress({ step }: { step: OnboardingStep }) {
  const { t } = useI18n()
  return (
    <div role="progressbar" aria-label={t('onboarding.progress')} aria-valuemin={1} aria-valuemax={TOTAL_STEPS} aria-valuenow={step} className="grid grid-cols-3 gap-2">
      {[1, 2, 3].map((n) => (
        <span key={n} className={cx('h-1.5 rounded-full', n <= step ? 'bg-accent-strong' : 'bg-line')} />
      ))}
    </div>
  )
}

function LaterButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  const { t } = useI18n()
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="mx-auto min-h-11 rounded-control px-3 text-base font-semibold text-accent-strong underline underline-offset-4 disabled:opacity-50"
    >
      {t('onboarding.later')}
    </button>
  )
}

function SourceCard({
  name,
  text,
  recommended,
  disabled,
  onClick,
}: {
  name: string
  text: string
  recommended?: boolean
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cx(
        'flex w-full items-center gap-4 rounded-panel bg-paper px-5 py-5 text-left transition-colors hover:bg-sunken disabled:opacity-60',
        recommended ? 'border-2 border-ink' : 'border border-line',
      )}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-xl font-bold text-ink">{name}</span>
        <span className="text-base leading-snug text-ink-soft">{text}</span>
      </span>
      <FiChevronRight className="size-6 shrink-0 text-ink" aria-hidden />
    </button>
  )
}

function Alert({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-control bg-danger-surface px-4 py-3 text-sm text-ink">
      {children}
    </p>
  )
}

/** `/athlete/welcome`: sources → install → goal. Design: mobile 1 (Bienvenida y conexión). */
export function OnboardingScreen({ client, onFinished, navigateTo, initialStep = 1 }: OnboardingScreenProps) {
  const { t } = useI18n()
  const [step, setStep] = useState<OnboardingStep>(initialStep)
  const [connecting, setConnecting] = useState<ConnectProvider | null>(null)
  const [connectError, setConnectError] = useState(false)
  const [goal, setGoal] = useState({ name: '', date: '', time: '' })
  const [timeError, setTimeError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const firstRender = useRef(true)

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    headingRef.current?.focus()
  }, [step])

  const connect = async (provider: ConnectProvider) => {
    setConnecting(provider)
    setConnectError(false)
    try {
      const url = await client.startConnect(provider)
      try {
        window.sessionStorage.setItem(CONNECT_PROVIDER_KEY, provider)
      } catch {
        // sessionStorage unavailable: Perfil cannot resolve the callback provider; the connect still starts
      }
      ;(navigateTo ?? ((href: string) => window.location.assign(href)))(url)
    } catch {
      setConnectError(true)
      setConnecting(null)
    }
  }

  const finish = async (patch: Parameters<OnboardingClient['complete']>[0]) => {
    setSaving(true)
    setSaveError(false)
    try {
      await client.complete(patch)
      onFinished()
    } catch {
      setSaveError(true)
      setSaving(false)
    }
  }

  const submitGoal = (event: FormEvent) => {
    event.preventDefault()
    const result = buildGoalPatch(goal)
    if (!result.ok) {
      setTimeError(true)
      return
    }
    setTimeError(false)
    void finish(result.patch)
  }

  const heading = (text: string) => (
    <h1 ref={headingRef} tabIndex={-1} className="text-4xl font-extrabold leading-[1.05] tracking-tight text-ink text-balance focus:outline-none sm:text-5xl">
      {text}
    </h1>
  )

  return (
    <div className="min-h-dvh bg-mist text-ink">
      <div className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-8 px-5 pb-[calc(24px+env(safe-area-inset-bottom))] pt-[calc(20px+env(safe-area-inset-top))]">
        <header className="flex flex-col gap-6">
          <div className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2.5">
              <BrandMark className="size-10" />
              <span className="text-lg font-bold tracking-tight">{t('onboarding.brand')}</span>
            </span>
            <span className="num text-sm text-ink-soft">{t('onboarding.step', { current: step, total: TOTAL_STEPS })}</span>
          </div>
          <Progress step={step} />
        </header>

        {step === 1 ? (
          <main className="flex flex-1 flex-col gap-6">
            <div className="flex flex-col gap-4">
              {heading(t('onboarding.sourcesTitle'))}
              <p className="text-lg leading-relaxed text-ink-soft">{t('onboarding.sourcesText')}</p>
            </div>
            <div className="flex flex-col gap-3">
              <SourceCard
                name={t('onboarding.intervalsName')}
                text={t('onboarding.intervalsText')}
                recommended
                disabled={connecting !== null}
                onClick={() => void connect('intervals_icu')}
              />
              <SourceCard
                name={t('onboarding.stravaName')}
                text={t('onboarding.stravaText')}
                disabled={connecting !== null}
                onClick={() => void connect('strava')}
              />
            </div>
            {connecting ? (
              <p role="status" className="text-sm text-ink-soft">
                {t('onboarding.connecting', { provider: connecting === 'strava' ? t('onboarding.stravaName') : t('onboarding.intervalsName') })}
              </p>
            ) : null}
            {connectError ? <Alert>{t('onboarding.connectFailed')}</Alert> : null}
            <p className="text-base leading-relaxed text-ink-soft">{t('onboarding.devicesNote')}</p>
            <div className="mt-auto flex pt-6">
              <LaterButton onClick={() => setStep(2)} disabled={connecting !== null} />
            </div>
          </main>
        ) : null}

        {step === 2 ? (
          <main className="flex flex-1 flex-col gap-6">
            <div className="flex flex-col gap-4">
              {heading(t('onboarding.installTitle'))}
              <p className="text-lg leading-relaxed text-ink-soft">{t('onboarding.installText')}</p>
            </div>
            <section className="flex flex-col gap-2">
              <h2 className="text-sm font-bold text-ink">{t('onboarding.installIphone')}</h2>
              <IosInstallSteps />
            </section>
            <section className="flex flex-col gap-2">
              <h2 className="text-sm font-bold text-ink">{t('onboarding.installAndroid')}</h2>
              <AndroidInstallSteps />
            </section>
            <div className="mt-auto flex flex-col gap-3 pt-6">
              <Button size="lg" onClick={() => setStep(3)} className="w-full">
                {t('onboarding.continue')}
              </Button>
              <LaterButton onClick={() => setStep(3)} />
            </div>
          </main>
        ) : null}

        {step === 3 ? (
          <main className="flex flex-1 flex-col gap-6">
            <div className="flex flex-col gap-4">
              {heading(t('onboarding.goalTitle'))}
              <p className="text-lg leading-relaxed text-ink-soft">{t('onboarding.goalText')}</p>
            </div>
            <form onSubmit={submitGoal} className="flex flex-1 flex-col gap-5" noValidate>
              <Field
                label={t('onboarding.goalName')}
                placeholder={t('onboarding.goalNamePlaceholder')}
                value={goal.name}
                maxLength={120}
                onChange={(e) => setGoal((g) => ({ ...g, name: e.target.value }))}
              />
              <Field label={t('onboarding.goalDate')} type="date" value={goal.date} onChange={(e) => setGoal((g) => ({ ...g, date: e.target.value }))} />
              <Field
                label={t('onboarding.goalTime')}
                inputMode="numeric"
                placeholder={t('onboarding.goalTimePlaceholder')}
                hint={t('onboarding.goalTimeHint')}
                error={timeError ? t('onboarding.goalTimeError') : undefined}
                value={goal.time}
                onChange={(e) => {
                  setGoal((g) => ({ ...g, time: e.target.value }))
                  setTimeError(false)
                }}
              />
              {saveError ? <Alert>{t('onboarding.saveFailed')}</Alert> : null}
              <div className="mt-auto flex flex-col gap-3 pt-6">
                <Button type="submit" size="lg" loading={saving} className="w-full">
                  {saving ? t('onboarding.saving') : t('onboarding.start')}
                </Button>
                <LaterButton onClick={() => void finish({ onboarding_completed: true })} disabled={saving} />
              </div>
            </form>
          </main>
        ) : null}
      </div>
    </div>
  )
}
