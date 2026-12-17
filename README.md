# TrainingTrack

Free, athlete-only training tracker: runners, cyclists and triathletes talk to an AI assistant, plan their week on a calendar and follow their training load. Live at [trainingtrack.es](https://trainingtrack.es).

> **Status: athlete-only pivot in progress.** The repository still holds the previous coach + athlete SaaS (coach dashboard, Stripe subscriptions, admin). The specification for what stays, what is removed and in which order lives in [`odd/tasks/athlete-pivot.md`](./odd/tasks/athlete-pivot.md). Read it before contributing.

<p align="center">
  <img src="./public/img/logo_192.png" alt="TrainingTrack logo" width="120" />
</p>

## Stack

- **Frontend**: React 19, Vite 7, React Router 7, Tailwind CSS 3, PWA via `vite-plugin-pwa` (injectManifest, `src/sw.js`)
- **Backend**: Supabase (Auth, Postgres with RLS, Edge Functions on Deno)
- **Maps**: Mapbox GL
- **AI**: NaN Builders, `deepseek-v4-flash` (OpenAI-compatible), called only from Edge Functions
- **Deploy**: Vercel

Planned by T1 of the pivot: TypeScript strict everywhere, Tailwind v4, Vitest + Playwright, ESLint flat config with dependency boundaries and a `npm run verify` command.

## Getting started

Requirements: Node 20+, npm, optionally the Supabase CLI.

```bash
npm install
cp .env.example .env   # fill the client variables; secrets belong to Supabase functions
npm run dev            # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | Production build to `dist/` |
| `npm run preview` | Serve the production build |
| `npm run lint` | ESLint |
| `npm run test:core` | Backend unit tests (`node --test`, `supabase/functions/**/*.test.js`) |
| `npx impeccable detect <path>` | Design/anti-slop scan |

## Project layout

```
src/
  pages/          route-level pages (athlete/, dashboard/ = coach, admin/, blog/, public pages)
  components/     UI grouped by area (athlete/, calendar/, landing/, library/, shared/, ...)
  hooks/          data and UI hooks
  services/       Supabase data access, one module per domain
  contexts/       Auth, Theme, Notifications
  layouts/        shells for athlete, coach and admin
  lib/            small utilities
  sw.js           service worker (PWA)
supabase/
  functions/      Edge Functions: thin handlers over _shared/ pure modules
  functions/_shared/  tested pure logic (training load, plan rules, engagement)
  migrations/     SQL migrations (forward files; the new athlete-only schema arrives with T4)
  *.sql           legacy ad-hoc SQL from the SDD era
docs/
  feature-map.md  where every feature lives and how to reach it
  archive/openspec/  retired SDD specifications and change records
odd/
  tasks/          feature documents used by the ODD workflow
```

## Documentation

- [`AGENTS.md`](./AGENTS.md) — operating manual for agents working on this repo (loop, constraints, branches, PRs)
- [`CLAUDE.md`](./CLAUDE.md) — pointer to `AGENTS.md`
- [`docs/feature-map.md`](./docs/feature-map.md) — feature-to-code map and glossary
- [`odd/tasks/athlete-pivot.md`](./odd/tasks/athlete-pivot.md) — the pivot specification, decisions log and task list

## Product rules

- Athlete-only: no coach, team, admin or subscription surfaces in the shipped app.
- Free, with per-user usage limits on AI features.
- One green palette everywhere; the old coach blue is gone. Charts and data graphics may use a categorical ramp.
- No emojis, pill-shaped controls, gradients, glow or glass in the UI. The floating sidebar rail and bottom tab bar format stay.
- Spanish and English.
- intervals.icu is the only source of data sent to the AI. Strava may be imported for display (list and map) but its data is never sent to an AI model (Strava API policy forbids it).
- Numbers are computed in code with tests; the LLM selects, parametrises and explains them.

## Deployment

- `dev` branch: integration, deployed to Vercel previews. Everything lands here first.
- `master`: release branch, updated only by the repository owner (`dev` -> `master`). Production runs on `trainingtrack.es`.
- Security headers and the SPA rewrite live in `vercel.json`.
