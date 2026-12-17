# Feature Map

Where every feature lives, how a user reaches it, and which code and backend serve it.
It describes the app **as it exists on `dev` today** (pre-pivot, coach + athlete SaaS). Features removed or rebuilt by `odd/tasks/athlete-pivot.md` are marked **(pivot)**.

Selectors: no `data-testid` attributes exist in `src/` yet. Until T1 adds test ids, drive the UI by role, visible text, or route. Routes are declared in `src/App.jsx`.

## Glossary

| Term | Meaning |
|---|---|
| Coach | User with `users.role = 'coach'`: manages a roster of athletes. Removed by the pivot. |
| Athlete | User with `users.role = 'athlete'`: trains with plans and metrics. |
| Independent athlete | Athlete with `is_independent = true`: no coach; owns plans, AI chat and competitions. The only role that survives the pivot. |
| Training session | One planned workout (`training_sessions`), placed on a calendar day. |
| Mesocycle / microcycle | Multi-week plan block / one week inside it (`mesocycles`, `microcycles`, `week_templates`). |
| Competition | Goal race with date and priority (`competitions`). |
| Load | Training stress computed from activities (`_shared/trainingLoadCore.js`, `daily_training_load`). |
| Hermes | The in-app AI assistant for independent athletes (chat, plan generation, metrics analysis). |
| PMC | Performance Management Chart: CTL/ATL/TSB over time (`PMCChart.jsx`). |

## Public site

### Landing (`/`)
- What it is: marketing page for coaches and athletes.
- Sub-features: hero, AI showcase, app showcase, pricing section, FAQ, testimonials section (no real testimonials), waitlist form, cookie consent, promo banner, footer.  **(pivot: rebuilt, green-only, no pricing)**
- How to reach: `/`.
- Selectors: none.
- Code: `src/pages/Landing.jsx`, `src/components/landing/*`.
- Backend: `waitlist` table through `src/services/waitlistService.js`.
- Pitfalls: blue/sky palette and AI-slop patterns are the reason for the T14 rebuild.

### Blog (`/blog`, `/blog/:slug`)
- What it is: 5 SEO articles.
- Code: `src/pages/blog/`, preview in `src/components/landing/BlogPreview.jsx`.  **(pivot: kept, rebuilt)**
- Pitfalls: static content inside the bundle; no CMS.

### Pricing (`/pricing`) and checkout (`/checkout/success`, `/select-plan`)
- What it is: plan selection for the Stripe subscription.  **(pivot: removed)**
- Code: `src/pages/PricingPage.jsx`, `CheckoutSuccess.jsx`, `SelectPlan.jsx`, `src/hooks/useSubscription.js`, `src/services/subscriptionService.js`.
- Backend: `stripe-checkout`, `stripe-portal`, `stripe-webhook` edge functions.  **(pivot: removed)**

### Legal and info (`/privacidad`, `/terminos-y-condiciones`, `/casos-de-uso`)
- Code: `src/pages/PrivacyPolicy.jsx`, `TermsConditions.jsx`, `UseCases.jsx`.  **(pivot: privacy and terms rewritten, use cases removed)**
- Pitfalls: `TermsConditions.jsx` still mentions the subscription.

### Auth (`/login`, `/register`, `/forgot-password`, `/reset-password`, `/auth/callback`)
- What it is: Google OAuth + email/password sign-in and password reset.
- Sub-features: registration triggers the `handle_new_user` DB trigger; athlete onboarding wizard after first login.
- Code: `src/pages/Login.jsx`, `Register.jsx`, `ForgotPassword.jsx`, `ResetPassword.jsx`, `AuthCallback.jsx`, `src/contexts/AuthContext.jsx`, `src/hooks/useLoginForm.js`, `useRegisterForm.js`, `useResetPasswordForm.js`.
- Backend: Supabase Auth; trigger SQL lives in `supabase/fix_handle_new_user_trigger.sql` and relatives.
- Pitfalls: role and `is_independent` are resolved in `AuthContext` and gate routes through `AuthenticatedRoute` / `IndependentRoute` in `src/App.jsx`.

## Athlete app (`/athlete/*`, layout `src/layouts/AthleteDashboardLayout.jsx`)

Shell: `src/components/athlete/AthleteSidebar.jsx` (desktop rail), `AthleteBottomNav.jsx` (mobile tab bar), `AthleteMobileHeader.jsx`.  **(pivot: rail and tab bar format kept, items become Chat / Calendario / Perfil)**

### Athlete dashboard (`/athlete/dashboard`)
- What it is: home with today's session, load summary and shortcuts.
- Code: `src/pages/athlete/Dashboard.jsx`, `src/hooks/useAthleteDashboardData.js`, widgets in `src/components/athlete/` (`PMCChart.jsx`, `ReadinessScore.jsx`, `TrainingZonesCard.jsx`, `CompetitionCountdown.jsx`).
- Pitfalls: shows same-size stat cards and emoji greeting (removed by the pivot).

### AI assistant — Hermes (`/athlete/ai-assistant`, independent only)
- What it is: chat with the athlete's AI assistant.
- Sub-features: chat threads, streaming answers, quick prompts.
- Code: `src/pages/athlete/AIAssistant.jsx`, `src/services/independentAiChatService.js`, `src/services/aiChatService.js`.
- Backend: `athlete-ai-chat` edge function (Gemini 2.5 Flash via REST, key env `GEMMA4_API_KEY`), tables `ai_chat_sessions`, `chat_messages`; quota hook `src/hooks/useAiAnalysisQuota.js`.  **(pivot: rebuilt on the `chat` function with NaN `deepseek-v4-flash`, tools, dictation, i18n)**

### My plan (`/athlete/my-plan`, `/athlete/my-plan/activity/:activityId`, independent only)
- What it is: the athlete's AI-generated plan by week, with sessions.
- Sub-features: plan preview, session detail, activity detail from the plan.
- Code: `src/pages/athlete/MyPlan.jsx`, `IndependentActivityDetailPage.jsx`, `src/components/athlete/PlanPreviewInline.jsx`, `PlanPreviewModal.jsx`, `src/hooks/useMyPlanData.js`, `src/services/independentPlanService.js`.
- Backend: `generate-ai-plan`, `planning-agent` edge functions; tables `training_plans`, `mesocycles`, `microcycles`, `training_sessions`, `plan_assignments`.  **(pivot: generator rebuilt over the RAG library, deterministic validator, draft -> accept -> calendar)**

### Training (`/athlete/training`)
- What it is: list of assigned sessions with completion.
- Code: `src/pages/athlete/Training.jsx`, `src/services/trainingLoadService.js`, `sessionCompletionService.js`, `rpeService.js`; `RPEModal.jsx`, `SessionCompletionModal.jsx`.  **(pivot: absorbed into Calendar)**

### Calendar (`/athlete/calendar`)
- What it is: athlete calendar of sessions and competitions.
- Code: `src/pages/athlete/AthleteCalendar.jsx`, `src/components/calendar/*`, `src/hooks/useCalendarData.js`, `src/services/calendarService.js`, `weekTemplateService.js`.
- Backend: `training_sessions`, `week_templates`, `competitions`.  **(pivot: rebuilt as month/week + day panel with drag to reschedule)**

### Metrics (`/athlete/metrics`)
- What it is: training-load and performance charts, tests, wellness diary.
- Sub-features: PMC (CTL/ATL/TSB), zones, HR analysis, Conconi/VAM tests, personal bests, weekly diary, wellness form, rule-based alerts.
- Code: `src/pages/athlete/Metrics.jsx`, `src/hooks/useMetricsLoadData.js`, `useSportCharts.js`, `useHrZoneData.js`, `useInternalMetrics.js`, `useRacePredictions.js`; `src/components/athlete/InternalMetricsSection.jsx`, `WeeklyDiaryForm.jsx`, `WellnessForm.jsx`, `MetricAIAnalyzer.jsx`, `AiAnalysisPanel.jsx`, `GeneralAnalysisCTA.jsx`.
- Backend: `analyze-metric-chart`, `training-load-monitor`, `engagement-monitor`, `weekly-ai-reports`; tables `training_metrics`, `daily_training_load`, `wellness_log`, `conconi_tests`, `vam_tests`, `personal_bests`, `training_load_alerts`, `athlete_engagement_alerts`.
- Pitfalls: most charts are well-defined pure logic in `supabase/functions/_shared/*Core.js` with node tests; keep those cores when rebuilding.  **(pivot: metrics analysis moves into Calendar day panel and Profile)**

### Activity detail (`/athlete/activity/:activityId`)
- What it is: one Strava activity with route map, streams, splits and zones.
- Code: `src/pages/athlete/ActivityDetailPage.jsx`, `src/hooks/useActivityStreams.js`, `useMapbox.js`, `src/services/metricsService.js`, `stravaSyncService.js`, `stravaCacheService.js`.
- Backend: `strava-fetch-streams`, `strava-proxy`, `strava-webhook`; tables `strava_activities`, `strava_activity_streams`.
- Pitfalls: Strava tokens cached in `localStorage`; `strava-token-exchange` does not exist in the repo (deployed only); webhook verify token has a hard-coded fallback.  **(pivot: map kept with `useMapbox`, Strava becomes display-only, intervals.icu becomes the AI data source)**

### Analysis history (`/athlete/analysis-history`) and My reports (`/athlete/my-reports`)
- What it is: past AI analyses and weekly AI reports.
- Code: `src/pages/athlete/AnalysisHistory.jsx`, `MyReports.jsx`, `src/services/metricAnalysisService.js`, `aiReportService.js`, `src/components/athlete/reports/*`.
- Backend: `list-ai-reports`, `weekly-ai-reports`, `generate-ai-report`.  **(pivot: recent analyses shown from Profile)**

### Devices (`/athlete/devices`)
- What it is: connection cards for Strava and "coming soon" Garmin/COROS.
- Code: `src/pages/athlete/Devices.jsx`, `src/services/stravaService.js`.
- Pitfalls: the "coming soon" cards are placeholders with no backend.  **(pivot: replaced by intervals.icu + Strava display-only)**

### Competitions (`/athlete/competitions`, independent only)
- What it is: goal races with countdown.
- Code: `src/pages/athlete/Competitions.jsx`, `src/hooks/useCompetitionsData.js`, `src/services/competitionService.js`; table `competitions`.

### Gym files (`/athlete/gym-files`) and Library (`/athlete/library`)
- What it is: uploaded gym PDFs/sheets and a user exercise library.
- Code: `src/pages/athlete/GymFiles.jsx`, `AthleteLibrary.jsx`, `src/services/gymFilesService.js`, `exerciseLibraryService.js`, `coachExerciseNotesService.js`; tables `gym_files`.
- Backend: `cleanup-gym-files`.  **(pivot: replaced by the curated workout library and RAG)**

### Messages (`/athlete/messages`)
- What it is: chat between athlete and coach.  **(pivot: removed)**

### Profile (`/athlete/profile`)
- What it is: athlete data, thresholds, zones.
- Code: `src/pages/athlete/Profile.jsx`, `src/hooks/useAthleteProfile.js`, `useAthleteProfileData.js`, `src/services/athleteProfileService.js`, `athleteService.js`; tables `users`, `athletes`, `athlete_profile`, `training_zones`.  **(pivot: rebuilt as the Profile tab with connections, export and delete account)**

## Coach app (`/dashboard/*`, layout `src/layouts/DashboardLayout.jsx`) — removed by the pivot

All pages under `src/pages/dashboard/`, hooks `useCoachAthletes.js`, `useCoachDashboard.js`, `useCoachMetrics.js`, `useCoachStravaData.js`, `useAthleteSearch.js`, `usePlanningData.js`, services `teamHealthService.js`, `planningService.js`, `mesocycleTemplateService.js`, `planAdjustmentService.js`, `alertFeedService.js`, `emailService.js`, `dashboardService.js`. Tables `coach_athlete_relationship`, `plan_assignments` (coach side).

- `Dashboard` (`/dashboard`): roster activity, team health.
- `Athletes` (`/dashboard/athletes`, `/dashboard/athletes/:athleteId`, `.../metrics`, `.../activity/:activityId`): roster and per-athlete views.
- `Planning` (`/dashboard/planning`): multi-phase plan builder for athletes.
- `Library` (`/dashboard/library`): shared exercise library.
- `Calendar` (`/dashboard/calendar`): drag-and-drop weekly agenda of all athletes (`WeeklyDesktopView` is the component to port into the athlete calendar in T11).
- `Messages` (`/dashboard/messages`), `AIReports` (`/dashboard/ai-reports`), `Metrics` (`/dashboard/metrics`), `Profile` (`/dashboard/profile`).
- Backend: `planning-agent`, `engagement-monitor`, `admin-api`, `send-email`.

## Admin app (`/admin/*`) — removed by the pivot

- Code: `src/pages/admin/*`, `src/layouts/AdminLayout.jsx`, `src/services/adminService.js`.
- Backend: `admin-api` edge function; tables `waitlist`.

## Cross-cutting

| Concern | Code | Notes |
|---|---|---|
| Auth and roles | `src/contexts/AuthContext.jsx`, `src/App.jsx` guards | `IndependentRoute`, `AuthenticatedRoute` |
| Theme | `src/contexts/ThemeContext.jsx`, `src/index.css` (`--ath-*` tokens, `#438474` / `#2D6B55` / `#E8F5EF` and dark variants) | ~640 raw `green-*` and ~1300 raw `sky-*`/`blue-*` classes bypass tokens **(pivot: T3)** |
| Styling | `tailwind.config.js` (Plus Jakarta Sans + DM Mono), `src/index.css` | `index.html` also loads Inter (unused) |
| Notifications | `src/contexts/NotificationContext.jsx`, `src/services/alertFeedService.js` | in-app alerts from load/engagement monitors |
| Push | `src/sw.js`, edge function `send-push` (VAPID) | used by independent-athlete push notifications migration |
| PWA | `vite.config.js` (`vite-plugin-pwa`, injectManifest), `public/manifest.json`, `src/sw.js` | icons in `public/img` **(pivot: T16)** |
| SEO | `src/hooks/useSEO.js`, `public/sitemap.xml`, `public/robots.txt`, `public/llms.txt` | sitemap lists deleted routes after the pivot; regenerate in T14 |
| Maps | `src/hooks/useMapbox.js` (Mapbox GL + `@mapbox/polyline`) | kept; `leaflet`/`react-leaflet` installed but unused (remove in T2) |
| Retention / analytics | Google Analytics + `@sentry/react` (`src/lib`) | Sentry must send `sendDefaultPii: false` |
| Account deletion | `src/services/accountService.js`, edge function `delete-account` | deletes Supabase rows; must also revoke connections (T13) |
| PDF / Excel / Email templates | `src/components/pdfx`, `react-email-starter`, `scripts` | coach-facing; removed in T2 |
| Shared rules (tested) | `supabase/functions/_shared/trainingLoadCore.js`, `planAdjustmentCore.js`, `engagementCore.js` | pure JS + `node --test`; keep in the pivot |

## Edge functions (`supabase/functions/`)

| Function | Purpose | Pivot |
|---|---|---|
| `athlete-ai-chat` | independent athlete chat | rebuilt as `chat` (T7/T8) |
| `generate-ai-plan` | AI plan draft | rebuilt (T10) |
| `planning-agent` | coach plan rules agent | removed |
| `analyze-metric-chart` | chart explanation (Gemini) | replaced by activity analysis (T12) |
| `generate-ai-report`, `list-ai-reports`, `weekly-ai-reports` | AI reports | removed or folded into analyses |
| `training-load-monitor`, `engagement-monitor` | scheduled rule engines | cores kept, handlers removed |
| `strava-proxy`, `strava-webhook`, `strava-fetch-streams` | Strava OAuth proxy, webhook, streams | display-only import (T6) |
| `stripe-checkout`, `stripe-portal`, `stripe-webhook` | subscription billing | removed |
| `admin-api` | admin operations | removed |
| `send-email` | transactional email (Resend) | removed unless needed for auth email |
| `send-push` | web push | kept (T16) |
| `cleanup-gym-files` | orphan gym files cleanup | removed |
| `delete-account` | account deletion | kept (+ revoke connections, T13) |

## Deploy and CI

- Vercel: `vercel.json` (SPA rewrite + security headers, CSP allows Supabase, Strava, Mapbox, Sentry, Google Analytics). Stale `netlify.toml` and `public/_redirects` removed in T0.
- No GitHub Actions workflow exists. T1 adds `npm run verify` (typecheck + lint + test + arch).
- Tests today: `npm run test:core` over `supabase/functions/**/*.test.js` (7 files, ~279 cases).
