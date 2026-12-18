import { useCallback, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { FiChevronRight } from 'react-icons/fi'
import { Link } from 'react-router-dom'
import { useI18n } from '../../../shared/i18n'
import { Button, ErrorState, Field, cx } from '../../../shared/ui'
import type { AthleteProfileData, ConnectionRow, ProfileClient, Provider, RecentAnalysis } from '../api/profileClient'
import { formatRelative, formatShortDate, initials } from '../model/format'
import {
  SPORT_LABEL,
  formatGoalTime,
  sportLabelKey,
  formatPaceSeconds,
  toFormValues,
  toGoalPatch,
  toGoalValues,
  toPatch,
  validateForm,
  validateGoal,
  type GoalFormErrors,
  type GoalFormValues,
  type ProfileFormErrors,
  type ProfileFormValues,
} from '../model/profileForm'
import { ProfileDataForm } from './ProfileDataForm'
import { Sheet } from './Sheet'

export interface ProfileScreenProps {
  client: ProfileClient | null
  athleteId: string | null
  /** URL search params of a connection callback (injected in tests). */
  callbackParams?: URLSearchParams | null
  /** Called after a successful connection callback; defaults to history.replaceState of the URL. */
  onCallbackHandled?: () => void
  /** Signs the athlete out ("Cerrar sesión"); hidden when missing. */
  onSignOut?: () => void
  /** Current theme and its toggle (the "Tema" row); hidden when missing. */
  theme?: 'light' | 'dark'
  onToggleTheme?: () => void
}

interface LoadedProfile {
  key: string
  status: 'ready' | 'error'
  profile: AthleteProfileData | null
  connections: ConnectionRow[]
  analyses: RecentAnalysis[]
  error: string | null
}

type SheetKind = 'data' | 'goal' | 'intervals' | 'delete' | 'install' | null

const CONNECT_PROVIDER_KEY = 'tt.connect.provider'
const PUSH_PREFERENCE_KEY = 'tt.push.enabled'

const linkButton = cx(
  'inline-flex min-h-11 items-center text-left text-base font-semibold underline underline-offset-4 transition-colors',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  'disabled:cursor-not-allowed disabled:opacity-50',
)

const outlineButton = cx(
  'inline-flex min-h-12 shrink-0 items-center justify-center rounded-control border border-line-strong bg-paper px-5 text-base font-semibold text-ink transition-colors hover:bg-sunken',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
  'disabled:cursor-not-allowed disabled:opacity-50',
)

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="border-b border-ink pb-2 text-base font-semibold text-ink-soft lg:border-b-2 lg:pb-3 lg:text-xl lg:font-bold lg:text-ink">{children}</h2>
  )
}

function readPushPreference(): boolean {
  try {
    return window.localStorage.getItem(PUSH_PREFERENCE_KEY) === '1'
  } catch {
    return false
  }
}

function writePushPreference(enabled: boolean) {
  try {
    window.localStorage.setItem(PUSH_PREFERENCE_KEY, enabled ? '1' : '0')
  } catch {
    // storage unavailable: the preference lasts for this session only
  }
}

export function ProfileScreen({ client, athleteId, callbackParams, onCallbackHandled, onSignOut, theme, onToggleTheme }: ProfileScreenProps) {
  const { t, locale } = useI18n()
  const [reloadKey, setReloadKey] = useState(0)
  const [loaded, setLoaded] = useState<LoadedProfile | null>(null)
  const [formState, setFormState] = useState<{ key: string; values: ProfileFormValues } | null>(null)
  const [errors, setErrors] = useState<ProfileFormErrors>({})
  const [goal, setGoal] = useState<GoalFormValues>({ name: '', date: '', time: '' })
  const [goalErrors, setGoalErrors] = useState<GoalFormErrors>({})
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [sheetNotice, setSheetNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [confirmText, setConfirmText] = useState('')
  const [sheet, setSheet] = useState<SheetKind>(null)
  const [pushEnabled, setPushEnabled] = useState(readPushPreference)
  const [pushHint, setPushHint] = useState<string | null>(null)

  const loadKey = `${athleteId ?? ''}:${reloadKey}`
  const reload = useCallback(() => setReloadKey((k) => k + 1), [])

  useEffect(() => {
    if (!client || !athleteId) return
    let cancelled = false
    Promise.all([client.loadProfile(athleteId), client.loadConnections(athleteId), client.loadRecentAnalyses(athleteId)])
      .then(([profile, connections, analyses]) => {
        if (cancelled) return
        setLoaded({ key: loadKey, status: 'ready', profile, connections, analyses, error: null })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setLoaded({
          key: loadKey,
          status: 'error',
          profile: null,
          connections: [],
          analyses: [],
          error: err instanceof Error ? err.message : 'profile load failed',
        })
      })
    return () => {
      cancelled = true
    }
  }, [client, athleteId, loadKey])

  // Connection callback: the provider redirects back with code + state; the provider name was saved
  // before leaving the app.
  useEffect(() => {
    if (!client || !callbackParams) return
    const code = callbackParams.get('code')
    const state = callbackParams.get('state')
    if (!code || !state) return
    let provider: Provider | null = null
    try {
      const stored = window.sessionStorage.getItem(CONNECT_PROVIDER_KEY)
      provider = stored === 'strava' || stored === 'intervals_icu' ? stored : null
      window.sessionStorage.removeItem(CONNECT_PROVIDER_KEY)
    } catch {
      provider = null
    }
    if (!provider) return
    const scope = callbackParams.get('scope') ?? undefined
    let cancelled = false
    client
      .completeConnect(provider, { code, state, scope })
      .then((ok) => {
        if (cancelled) return
        setNotice(ok ? { tone: 'ok', text: t('profile.connected') } : { tone: 'error', text: t('profile.connectError') })
        if (onCallbackHandled) onCallbackHandled()
        else window.history.replaceState({}, '', window.location.pathname)
        setReloadKey((k) => k + 1)
      })
      .catch(() => {
        if (!cancelled) setNotice({ tone: 'error', text: t('profile.connectError') })
      })
    return () => {
      cancelled = true
    }
  }, [client, callbackParams, onCallbackHandled, t])

  const current = loaded && loaded.key === loadKey ? loaded : null
  const profile = current?.profile ?? null
  const form = formState && formState.key === loadKey && profile ? formState.values : profile ? toFormValues(profile) : null

  const setForm = (values: ProfileFormValues) => setFormState({ key: loadKey, values })

  const closeSheet = () => {
    setSheet(null)
    setSheetNotice(null)
  }

  const handleSave = async () => {
    if (!client || !athleteId || !form) return
    const validation = validateForm(form)
    setErrors(validation)
    if (Object.keys(validation).length > 0) return
    setBusy('save')
    setNotice(null)
    try {
      await client.saveProfile(athleteId, toPatch(form))
      setNotice({ tone: 'ok', text: t('profile.saved') })
      if (sheet === 'data') setSheet(null)
      setLoaded((value) => (value && value.profile ? { ...value, profile: { ...value.profile, ...patchToData(form) } } : value))
    } catch {
      setNotice({ tone: 'error', text: t('profile.saveFailed') })
    } finally {
      setBusy(null)
    }
  }

  const openGoal = () => {
    if (!profile) return
    setGoal(toGoalValues(profile))
    setGoalErrors({})
    setSheet('goal')
  }

  const handleGoalSave = async () => {
    if (!client || !athleteId) return
    const validation = validateGoal(goal)
    setGoalErrors(validation)
    if (Object.keys(validation).length > 0) return
    const patch = toGoalPatch(goal)
    setBusy('goal')
    setSheetNotice(null)
    try {
      await client.saveProfile(athleteId, patch)
      setLoaded((value) =>
        value && value.profile
          ? { ...value, profile: { ...value.profile, goalName: patch.goal_name ?? null, goalDate: patch.goal_date ?? null, goalTimeS: patch.goal_time_s ?? null } }
          : value,
      )
      setSheet(null)
      setNotice({ tone: 'ok', text: t('profile.goalSaved') })
    } catch {
      setSheetNotice(t('profile.saveFailed'))
    } finally {
      setBusy(null)
    }
  }

  const handleConnect = async (provider: Provider) => {
    if (!client) return
    setNotice(null)
    try {
      const url = await client.startConnect(provider)
      try {
        window.sessionStorage.setItem(CONNECT_PROVIDER_KEY, provider)
      } catch {
        // sessionStorage unavailable: the callback cannot resolve the provider
      }
      window.location.assign(url)
    } catch {
      setNotice({ tone: 'error', text: t('profile.connectFailed') })
    }
  }

  const handleDisconnect = async (provider: Provider) => {
    if (!client) return
    setBusy(`disconnect-${provider}`)
    setNotice(null)
    setSheetNotice(null)
    try {
      await client.disconnect(provider)
      setSheet(null)
      setNotice({ tone: 'ok', text: t('profile.disconnected') })
      reload()
    } catch (err) {
      const text = err instanceof Error && err.message === 'unknown_action' ? t('profile.disconnectUnsupported') : t('profile.disconnectFailed')
      if (sheet) setSheetNotice(text)
      else setNotice({ tone: 'error', text })
    } finally {
      setBusy(null)
    }
  }

  const handleSync = async (provider: Provider) => {
    if (!client) return
    setBusy(`sync-${provider}`)
    setNotice(null)
    setSheetNotice(null)
    try {
      await client.syncNow(provider)
      setSheet(null)
      setNotice({ tone: 'ok', text: t('profile.syncDone') })
      reload()
    } catch {
      setSheetNotice(t('profile.syncFailed'))
    } finally {
      setBusy(null)
    }
  }

  const handleExport = async () => {
    if (!client || !athleteId) return
    setBusy('export')
    setNotice(null)
    try {
      const data = await client.exportData(athleteId)
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = t('profile.exportFileName')
      link.click()
      URL.revokeObjectURL(url)
      setNotice({ tone: 'ok', text: t('profile.exportDone') })
    } catch {
      setNotice({ tone: 'error', text: t('profile.exportFailed') })
    } finally {
      setBusy(null)
    }
  }

  const handleDelete = async () => {
    if (!client) return
    if (confirmText.trim() !== 'ELIMINAR') {
      setSheetNotice(t('profile.deleteWrongConfirm'))
      return
    }
    setBusy('delete')
    setSheetNotice(null)
    try {
      await client.deleteAccount(confirmText.trim())
      setSheet(null)
      setNotice({ tone: 'ok', text: t('profile.deleted') })
      onSignOut?.()
    } catch {
      setSheetNotice(t('profile.deleteFailed'))
    } finally {
      setBusy(null)
    }
  }

  const togglePush = async () => {
    setPushHint(null)
    if (pushEnabled) {
      setPushEnabled(false)
      writePushPreference(false)
      return
    }
    if (typeof Notification === 'undefined' || typeof Notification.requestPermission !== 'function') {
      setPushHint(t('profile.app.pushUnsupported'))
      return
    }
    const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission()
    if (permission !== 'granted') {
      setPushHint(t('profile.app.pushDenied'))
      return
    }
    setPushEnabled(true)
    writePushPreference(true)
  }

  const connectionOf = (provider: Provider): ConnectionRow | null =>
    current?.connections.find((connection) => connection.provider === provider) ?? null

  if (!current) {
    return (
      <div aria-busy="true" aria-label={t('profile.loading')} className="flex flex-col gap-4 lg:rounded-panel lg:bg-paper lg:p-12 lg:shadow-scene">
        <div className="flex items-center gap-4">
          <div className="size-20 animate-pulse rounded-full bg-sunken" />
          <div className="h-10 w-56 animate-pulse rounded-control bg-sunken" />
        </div>
        <div className="h-40 animate-pulse rounded-panel bg-sunken" />
      </div>
    )
  }

  if (current.status === 'error' || !profile || !form) {
    return <ErrorState title={t('profile.errorTitle')} description={current.error ?? undefined} onRetry={reload} retryLabel={t('profile.retry')} />
  }

  const fullName = [profile.firstName, profile.lastName].filter(Boolean).join(' ') || t('profile.title')
  const sportsLine = profile.sports
    .map((sport, index) => {
      const label = t(SPORT_LABEL[sport])
      return index === 0 ? label : label.toLocaleLowerCase()
    })
    .join(' · ')

  const summaryRows: Array<[string, string | null]> = [
    [t('profile.weight'), profile.weightKg !== null ? `${profile.weightKg} kg` : null],
    [t('profile.hrMaxShort'), profile.hrMax !== null ? `${profile.hrMax} ${t('profile.bpm')}` : null],
    [t('profile.thresholdHr'), profile.thresholdHr !== null ? `${profile.thresholdHr} ${t('profile.bpm')}` : null],
    [t('profile.thresholdPaceShort'), profile.runThresholdPaceSPerKm !== null ? `${formatPaceSeconds(profile.runThresholdPaceSPerKm)}/km` : null],
    [t('profile.ftp'), profile.ftpW !== null ? `${profile.ftpW} W` : null],
  ]

  const strava = connectionOf('strava')
  const intervals = connectionOf('intervals_icu')

  const connectionRow = (provider: Provider, className: string) => {
    const connection = provider === 'strava' ? strava : intervals
    const active = connection?.status === 'active'
    const name = provider === 'strava' ? t('profile.stravaName') : t('profile.intervalsName')
    let status: ReactNode
    if (active && provider === 'strava') {
      status = (
        <>
          <p className="text-sm font-semibold text-accent-strong lg:text-base">
            {connection?.activityCount !== null && connection?.activityCount !== undefined
              ? t('profile.connectedCount', { count: connection.activityCount })
              : t('profile.connected')}
          </p>
          {connection?.lastSyncAt ? (
            <p className="text-sm text-ink-soft">{t('profile.lastSyncAgo', { ago: formatRelative(connection.lastSyncAt, locale) })}</p>
          ) : null}
        </>
      )
    } else if (active) {
      status = (
        <p className="text-sm font-semibold text-accent-strong lg:text-base">
          {connection?.lastSyncAt ? t('profile.connectedAgo', { ago: formatRelative(connection.lastSyncAt, locale) }) : t('profile.connected')}
        </p>
      )
    } else if (connection) {
      status = (
        <p className="text-sm text-terracotta">
          {connection.status === 'revoked' ? t('profile.statusRevoked') : connection.status === 'expired' ? t('profile.statusExpired') : t('profile.statusError')}
        </p>
      )
    } else {
      status = <p className="text-sm text-ink-soft lg:text-base">{provider === 'strava' ? t('profile.notConnected') : t('profile.intervalsPitch')}</p>
    }
    return (
      <li key={provider} className={cx('flex items-center justify-between gap-4 border-b border-line py-5', className)}>
        <div className="min-w-0">
          <h3 className="text-lg font-bold text-ink lg:text-xl">{name}</h3>
          {status}
        </div>
        {active && provider === 'strava' ? (
          <button type="button" className={outlineButton} disabled={busy !== null} onClick={() => void handleDisconnect('strava')}>
            {t('profile.disconnect')}
          </button>
        ) : active ? (
          <button type="button" className={outlineButton} onClick={() => setSheet('intervals')}>
            {t('profile.manage')}
          </button>
        ) : (
          <Button variant="primary" size="lg" onClick={() => void handleConnect(provider)}>
            {t('profile.connect')}
          </Button>
        )}
      </li>
    )
  }

  return (
    <div className="flex flex-col gap-10 pb-6 lg:grid lg:grid-cols-2 lg:gap-x-16 lg:gap-y-8 lg:rounded-panel lg:bg-paper lg:p-12 lg:shadow-scene">
      {notice ? (
        <p
          role="status"
          className={cx(
            'order-first rounded-control px-4 py-3 text-sm lg:col-span-2',
            notice.tone === 'ok' ? 'bg-accent-surface text-accent-strong' : 'bg-terracotta-surface text-terracotta',
          )}
        >
          {notice.text}
        </p>
      ) : null}

      <div className="contents lg:flex lg:flex-col lg:gap-10">
        <header className="order-1 flex items-center gap-5">
          <span aria-hidden className="flex size-20 shrink-0 items-center justify-center rounded-full bg-accent-strong text-2xl font-bold text-on-accent lg:size-24 lg:text-3xl">
            {initials(profile.firstName, profile.lastName)}
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-3xl font-extrabold tracking-tight text-ink lg:text-4xl">{fullName}</h1>
            {sportsLine ? <p className="text-lg text-ink-soft">{sportsLine}</p> : null}
          </div>
        </header>

        <section aria-label={t('profile.dataTitle')} className="order-3 flex flex-col gap-5">
          <SectionTitle>{t('profile.dataTitle')}</SectionTitle>
          <div className="hidden lg:block">
            <ProfileDataForm
              form={form}
              errors={errors}
              saving={busy === 'save'}
              disabled={busy !== null}
              hint={t('profile.emptyHint')}
              onChange={setForm}
              onSubmit={() => void handleSave()}
            />
          </div>
          <div className="lg:hidden">
            <ul>
              {summaryRows.map(([label, value]) => (
                <li key={label}>
                  <button
                    type="button"
                    onClick={() => setSheet('data')}
                    aria-label={t('profile.editField', { field: label })}
                    className="flex min-h-14 w-full items-center justify-between gap-3 border-b border-line py-4 text-left text-lg"
                  >
                    <span className="text-ink">{label}</span>
                    <span className="num text-ink-soft">{value ?? t('profile.notSet')}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="pt-3 text-sm text-ink-soft">{t('profile.emptyHintShort')}</p>
          </div>
        </section>

        <section aria-label={t('profile.goalTitle')} className="order-4 flex flex-col gap-3">
          <SectionTitle>{t('profile.goalTitle')}</SectionTitle>
          <div className="flex items-center justify-between gap-4 border-b border-line pb-4 lg:border-0">
            <div className="min-w-0">
              {profile.goalName ? (
                <>
                  <p className="text-lg font-bold text-ink lg:text-xl">{profile.goalName}</p>
                  <p className="num text-sm text-ink-soft lg:text-base">
                    {[
                      profile.goalDate ? formatShortDate(profile.goalDate, locale, true) : null,
                      profile.goalTimeS !== null ? t('profile.goalTarget', { time: formatGoalTime(profile.goalTimeS) }) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </>
              ) : (
                <p className="text-base text-ink-soft">{t('profile.goalEmpty')}</p>
              )}
            </div>
            <button type="button" onClick={openGoal} className={cx(linkButton, 'shrink-0 text-accent-strong hover:text-accent-hover lg:text-lg')}>
              {profile.goalName ? t('profile.goalChange') : t('profile.goalAdd')}
            </button>
          </div>
        </section>
      </div>

      <div className="contents lg:flex lg:flex-col lg:gap-10">
        <section aria-label={t('profile.connectionsTitle')} className="order-2 flex flex-col">
          <SectionTitle>{t('profile.connectionsTitle')}</SectionTitle>
          <ul className="flex flex-col">
            {connectionRow('strava', 'order-2 lg:order-1')}
            {connectionRow('intervals_icu', 'order-1 lg:order-2')}
          </ul>
          <p className="pt-4 text-sm text-ink-soft lg:text-base">{t('profile.devicesNote')}</p>
        </section>

        <section aria-label={t('profile.analysesTitle')} className="order-5 flex flex-col">
          <SectionTitle>{t('profile.analysesTitle')}</SectionTitle>
          {current.analyses.length === 0 ? (
            <p className="py-4 text-base text-ink-soft">{t('profile.analysesEmptyDescription')}</p>
          ) : (
            <ul className="flex flex-col">
              {current.analyses.map((analysis) => (
                <li key={analysis.id}>
                  <Link
                    to={`/athlete/activity/${analysis.activityId}`}
                    className="flex items-start justify-between gap-4 border-b border-line py-4 transition-colors hover:bg-sunken"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-lg font-bold text-ink">
                        {analysis.activityName ?? t(sportLabelKey(analysis.sport) ?? 'profile.activityFallback')}
                      </span>
                      {analysis.summary ? <span className="line-clamp-1 text-base text-ink-soft">{analysis.summary}</span> : null}
                    </span>
                    <span className="num shrink-0 text-sm text-ink-soft">{formatShortDate(analysis.startedAt ?? analysis.createdAt, locale)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label={t('profile.app.title')} className="order-6 flex flex-col lg:hidden">
          <SectionTitle>{t('profile.app.title')}</SectionTitle>
          <button type="button" onClick={() => setSheet('install')} className="flex min-h-14 items-center justify-between gap-3 border-b border-line py-4 text-left text-lg text-ink">
            {t('profile.app.install')}
            <FiChevronRight className="size-5 text-ink-soft" aria-hidden />
          </button>
          <div className="flex min-h-14 items-center justify-between gap-3 border-b border-line py-4">
            <span id="push-toggle-label" className="text-lg text-ink">
              {t('profile.app.push')}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={pushEnabled}
              aria-labelledby="push-toggle-label"
              onClick={() => void togglePush()}
              className={cx(
                'relative h-8 w-14 shrink-0 rounded-full transition-colors',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                pushEnabled ? 'bg-accent-strong' : 'bg-line-strong',
              )}
            >
              <span aria-hidden className={cx('absolute top-1 size-6 rounded-full bg-paper shadow-scene transition-all', pushEnabled ? 'left-7' : 'left-1')} />
            </button>
          </div>
          {pushHint || pushEnabled ? <p className="pt-2 text-sm text-ink-soft">{pushHint ?? t('profile.app.pushPending')}</p> : null}
          {onToggleTheme ? (
            <button type="button" onClick={onToggleTheme} className="flex min-h-14 items-center justify-between gap-3 border-b border-line py-4 text-left text-lg">
              <span className="text-ink">{t('profile.app.theme')}</span>
              <span className="text-ink-soft">{theme === 'dark' ? t('profile.app.themeDark') : t('profile.app.themeLight')}</span>
            </button>
          ) : null}
        </section>

        <section aria-label={t('profile.accountTitle')} className="order-7 flex flex-col">
          <SectionTitle>{t('profile.accountTitle')}</SectionTitle>
          <div className="flex flex-col divide-y divide-line lg:divide-y-0">
            <button type="button" onClick={() => void handleExport()} disabled={busy !== null} className={cx(linkButton, 'py-3 text-accent-strong hover:text-accent-hover max-lg:no-underline')}>
              {busy === 'export' ? t('profile.exporting') : t('profile.export')}
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmText('')
                setSheet('delete')
              }}
              className={cx(linkButton, 'py-3 text-terracotta max-lg:no-underline')}
            >
              {t('profile.deleteLink')}
            </button>
            {onSignOut ? (
              <button type="button" onClick={onSignOut} className={cx(linkButton, 'py-3 text-accent-strong hover:text-accent-hover max-lg:no-underline')}>
                {t('profile.signOut')}
              </button>
            ) : null}
          </div>
        </section>
      </div>

      {sheet === 'data' ? (
        <Sheet title={t('profile.dataTitle')} onClose={closeSheet}>
          <ProfileDataForm
            form={form}
            errors={errors}
            saving={busy === 'save'}
            disabled={busy !== null}
            hint={t('profile.emptyHintShort')}
            onChange={setForm}
            onSubmit={() => void handleSave()}
          />
        </Sheet>
      ) : null}

      {sheet === 'goal' ? (
        <Sheet title={t('profile.goalTitle')} onClose={closeSheet}>
          <form
            className="flex flex-col gap-5"
            onSubmit={(event) => {
              event.preventDefault()
              void handleGoalSave()
            }}
          >
            <Field
              label={t('profile.goalName')}
              value={goal.name}
              maxLength={120}
              error={goalErrors.name ? t('profile.goalNameRequired') : undefined}
              onChange={(e) => setGoal({ ...goal, name: e.target.value })}
            />
            <Field type="date" label={t('profile.goalDate')} value={goal.date} onChange={(e) => setGoal({ ...goal, date: e.target.value })} />
            <Field
              label={t('profile.goalTime')}
              placeholder="1:34:59"
              inputMode="numeric"
              value={goal.time}
              hint={t('profile.goalTimeHint')}
              error={goalErrors.time ? t('profile.goalTimeError') : undefined}
              onChange={(e) => setGoal({ ...goal, time: e.target.value })}
            />
            {sheetNotice ? (
              <p role="alert" className="text-sm text-danger">
                {sheetNotice}
              </p>
            ) : null}
            <Button type="submit" variant="primary" size="lg" loading={busy === 'goal'} disabled={busy !== null}>
              {t('profile.goalSave')}
            </Button>
          </form>
        </Sheet>
      ) : null}

      {sheet === 'intervals' ? (
        <Sheet title={t('profile.intervalsName')} onClose={closeSheet}>
          <p className="text-base text-ink-soft">{t('profile.intervalsNote')}</p>
          {intervals?.lastSyncAt ? <p className="text-sm text-ink-soft">{t('profile.lastSyncAgo', { ago: formatRelative(intervals.lastSyncAt, locale) })}</p> : null}
          {sheetNotice ? (
            <p role="alert" className="text-sm text-danger">
              {sheetNotice}
            </p>
          ) : null}
          <div className="flex flex-col gap-3">
            <Button variant="primary" size="lg" loading={busy === 'sync-intervals_icu'} disabled={busy !== null} onClick={() => void handleSync('intervals_icu')}>
              {busy === 'sync-intervals_icu' ? t('profile.syncing') : t('profile.syncNow')}
            </Button>
            <button type="button" className={outlineButton} disabled={busy !== null} onClick={() => void handleDisconnect('intervals_icu')}>
              {t('profile.disconnect')}
            </button>
          </div>
        </Sheet>
      ) : null}

      {sheet === 'delete' ? (
        <Sheet title={t('profile.deleteTitle')} onClose={closeSheet}>
          <p className="text-base text-ink-soft">{t('profile.deleteDescription')}</p>
          <Field label={t('profile.deletePrompt')} aria-label={t('profile.deleteConfirmLabel')} value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
          {sheetNotice ? (
            <p role="alert" className="text-sm text-danger">
              {sheetNotice}
            </p>
          ) : null}
          <Button variant="danger" size="lg" onClick={() => void handleDelete()} loading={busy === 'delete'}>
            {busy === 'delete' ? t('profile.deleting') : t('profile.deleteButton')}
          </Button>
        </Sheet>
      ) : null}

      {sheet === 'install' ? (
        <Sheet title={t('profile.install.title')} onClose={closeSheet}>
          <p className="text-base text-ink-soft">{t('profile.install.subtitle')}</p>
          {(
            [
              ['profile.install.iosTitle', ['profile.install.ios1', 'profile.install.ios2', 'profile.install.ios3']],
              ['profile.install.androidTitle', ['profile.install.android1', 'profile.install.android2', 'profile.install.android3']],
            ] as const
          ).map(([titleKey, steps]) => (
            <div key={titleKey} className="flex flex-col gap-3">
              <h3 className="text-base font-bold text-ink">{t(titleKey)}</h3>
              <ol className="flex flex-col gap-3">
                {steps.map((key, index) => (
                  <li key={key} className="flex items-center gap-3 text-base text-ink">
                    <span aria-hidden className="num flex size-8 shrink-0 items-center justify-center rounded-full bg-forest text-sm font-bold text-on-accent">
                      {index + 1}
                    </span>
                    {t(key)}
                  </li>
                ))}
              </ol>
            </div>
          ))}
          <Button variant="primary" size="lg" onClick={closeSheet}>
            {t('profile.install.ok')}
          </Button>
        </Sheet>
      ) : null}
    </div>
  )
}

function patchToData(form: ProfileFormValues): Partial<AthleteProfileData> {
  const patch = toPatch(form)
  return {
    firstName: patch.first_name ?? '',
    lastName: patch.last_name ?? '',
    birthDate: patch.birth_date ?? null,
    weightKg: patch.weight_kg ?? null,
    heightCm: patch.height_cm ?? null,
    hrMax: patch.hr_max ?? null,
    restingHr: patch.resting_hr ?? null,
    ftpW: patch.ftp_w ?? null,
    runThresholdPaceSPerKm: patch.run_threshold_pace_s_per_km ?? null,
    thresholdHr: patch.threshold_hr ?? null,
    sports: patch.sports ?? [],
  }
}
