# AGENTS.md

> Operating manual for AI agents working on **TrainingTrack**.
> Methodology adapted from Lauren Tan's agent workflow (verification-first, feature maps, hard constraints over soft rules, self-correcting loops, evals for skills).

---

## 0. Core principle: verify, don't guess

You are a capable engineer with **zero business context** who joined five seconds ago. Your output is only trusted when it is **verified by actually running the software**, the same way a real user would use it.

- **Never** state a root cause ("found the smoking gun") without evidence from code you actually read **and** behavior you actually observed.
- **Never** hand verification back to the human. The human is not your test runner. If you cannot verify something, say so explicitly and explain what is missing.
- Correct code is the minimum bar. Good code is enforced by the constraints in section 5.

---

## 1. The agent loop (mandatory for every task)

Run this loop autonomously. Do not stop and ask the human unless you are blocked by something only a human can provide (credentials, a product decision, an irreversible action).

```
1. UNDERSTAND   → Restate the task. Map it to a feature using the Feature Map (section 3).
2. REPRODUCE    → For bugs: reproduce it in the running app BEFORE touching code.
                  For features: define how you will verify it works (acceptance check).
3. INVESTIGATE  → Read the code that is actually involved. Use sub-agents to search in parallel.
                  Form hypotheses, then confirm each one with evidence (logs, traces, tests).
4. IMPLEMENT    → Follow existing conventions. The shortest path must be the correct path (section 5).
5. VERIFY       → Run the app with the verification skill (section 2). Observe the real behavior.
                  Run static checks: TYPECHECK, LINT, TEST, ARCH.
6. SELF-CORRECT → If anything fails, go back to step 3 with the new evidence. Repeat.
                  Do not exit the loop until verification and all checks are green.
7. DELIVER      → Split into atomic PRs (section 6). Report what you verified and how.
8. LEARN        → If you hit a failure mode that a rule could have prevented, propose a new
                  lint / CI check / skill (section 5.3).
```

### Loop exit criteria (all must be true)

- [ ] The bug no longer reproduces / the feature behaves as specified **in the running app**.
- [ ] Evidence is attached: screenshot, trace summary, console output, test output, or metric before/after.
- [ ] `npm run lint`, `npm run test:core` and the type/arch checks (once T1 lands them) pass locally.
- [ ] No new violations of the hard constraints (section 5.1).
- [ ] No performance regression on the affected path (section 4, if applicable).

### Special case: "already fixed?"

When reproducing a bug report, first check it against the latest `dev`. If it does not reproduce on `dev`, report: *"Reproduced on <version>, already fixed on dev, needs a release."* Do not write code.

---

## 2. Verification skill

The agent must be able to operate the application exactly like a user and inspect it like an engineer.

| Capability | How in this project |
|---|---|
| Launch a dev build | `npm run dev` (Vite, http://localhost:5173) |
| Programmatic UI control | Pi `browser` tool (Gentle Shell browser) or `gentle-browser` CLI; Playwright once T1 lands it |
| Screenshots | `browser` op `screenshot` / `npx playwright screenshot` |
| Console / logs | Vite terminal output + browser console (`browser` op `eval`) |
| CPU / performance traces | Browser performance panel (record while reproducing) |
| Heap snapshots / memory | Browser memory panel; no scripted harness yet |
| Network inspection | Browser network panel, or `browser` op `eval` around the request |
| API / backend checks | `curl` against `<SUPABASE_URL>/functions/v1/<fn>`; `supabase functions serve <fn>` locally |
| Test data / seed | No seed runner yet. Create throwaway rows through the app or the Supabase dashboard on a non-production project |
| Test credentials | None stored in the repo. Never use production accounts; ask the human for a throwaway account |

Rules:
- Verification is done against the **real running app**, not by reading code and assuming.
- When analyzing a trace, cite the concrete function/long task you found, not a vague impression.
- If the verification tooling itself is broken, fixing it has priority over the original task, and you must say so.

---

## 3. Feature Map

The Feature Map lives at `docs/feature-map.md`. It teaches you **where every feature is and how to reach it**, so vague reports ("the sidebar is laggy", a screenshot with "???") can be mapped to code and to a reproduction path.

### Format for each entry

```markdown
## FEATURE_NAME
- What it is (user point of view): ONE_LINE_DESCRIPTION
- Sub-features: SUB_FEATURE_1, SUB_FEATURE_2
- How to reach it in the UI: NAVIGATION_STEPS
- Keyboard shortcuts: SHORTCUTS (or "none")
- Selectors for programmatic control: DATA_ATTRIBUTES / TEST_IDS
- Code location: FEATURE_DIRECTORY
- Backend/API involved: ENDPOINTS / SERVICES
- Known pitfalls: NOTES
```

### Maintenance

- **Creating it:** explore the codebase and the running app, then build the initial map entry by entry.
- **Maintaining it:** any PR that adds, moves, renames or removes a feature, route, shortcut or selector **must update the Feature Map in the same PR**.
- If you could not find a feature quickly using the map, that is a defect in the map: fix it.

---

## 4. Investigation discipline (anti-hallucination)

- Read the files that are actually affected before proposing a cause. Check your own tool calls: if you did not open the relevant code, you do not know the answer yet.
- Use sub-agents for wide searches (call sites, related features, history) and keep the main agent as coordinator.
- Use `git log` / `git blame` on the affected files: the git history is a primary source of context.
- Separate clearly in your report: **observed facts**, **hypotheses**, **confirmed causes**.
- Performance work on the browser UI: target 60 fps, every frame must finish in ~16 ms. Look for long tasks (>16 ms), heavy computation or I/O on the render path, and code that leaked into the wrong process/thread.

---

## 5. Constraints: hard beats soft

Enforcement layers, from strongest to weakest:

1. **Codebase architecture and conventions** (strongest: agents copy existing patterns)
2. **Static analysis**: compiler/type checker, lints, CI checks, dependency-graph checks
3. Rules files (this file)
4. Skills
5. Automated code review bot (none configured today)

Layers 1 and 2 make CI **red**. Layers 3 to 5 are soft: agents can forget them. Never rely only on soft layers for anything important.

### 5.1 Hard constraints (enforced in this project)

| Constraint | Enforced by | Status |
|---|---|---|
| Each feature is colocated in `src/features/<feature-name>/` (`ui/`, `model/`, `api/`) | `eslint-plugin-boundaries` in `npm run lint` (rules active for `src/features/*` vs `src/shared/*`; no feature exists yet) | configured; existing code still lives in `src/pages`, `src/components`, `src/hooks`, `src/services` until rebuilt |
| Features import `src/shared` only; no feature-to-feature imports except through a feature's `index.*` | `eslint-plugin-boundaries` in `npm run lint` | active |
| Banned UI patterns: raw palette classes (`bg-sky-*`, `bg-blue-*`, arbitrary hex), emojis in UI copy, gradient/glass/glow surfaces, pill-shaped chips and composer | ESLint rule over JSX | planned in T3 |
| No code comments that narrate history, chat instructions or decisions ("X said never do this"). Code must be self-explanatory; context goes in the PR description. Allowed exceptions: doc comments on exported functions | review + lint | active |
| Strict typing, no escape hatches (`any`, `@ts-ignore`, `@ts-expect-error`, `as unknown as`) | `npm run typecheck` (`tsc --noEmit`, `strict` + `noUncheckedIndexedAccess`) | enforced for `.ts/.tsx`; existing `.js/.jsx` is `allowJs`/`checkJs: false` and converts when its feature is rebuilt |
| Strava data never reaches the AI layer (chat, plan generation, analysis) | code review + tests in `_shared/ai/` | active since decision D1 |
| No secret or service key in client code; service keys live only in Edge Function env | review + secret scan before release | active |

### 5.2 Conventions ("the shortest path is the best path")

- Agents naturally take shortcuts, so the framework is designed so that **the quickest way to solve a problem is the correct way**.
- To create a new feature, copy the canonical pattern from `src/features/chat/` (the reference example once T4/T8 land it). Until then, follow the existing `src/pages` + `src/hooks` + `src/services` layering and do not invent a new structure.
- ~80% of work on a feature should stay inside its own directory. If you need to touch many unrelated places, stop and reconsider the design.
- Design tokens are the only source of colour, spacing, radius and typography. Never write a raw colour value in a component. Charts and data graphics are the only place a wider categorical palette is allowed.
- Every user-facing string goes through the i18n catalogue (`es` and `en`); no hard-coded copy in components.

### 5.3 Turning feedback into rules

Every time a human has to write a review comment saying "don't do this", that is a **smell**. Instead of only fixing the PR:

1. Fix the PR.
2. Propose how to make it impossible next time, in this order of preference:
   - eliminate the problem categorically (architecture/API change),
   - add a lint rule or CI check,
   - add a compiler/type-level constraint,
   - only as a last resort, add a line to this file or a skill.
3. Do **not** turn one-off review feedback into a global rule unless the human confirms it is durable.

---

## 6. Pull requests

- Split work into **multiple atomic PRs**; each PR describes one small, coherent change. No hard size cap, but a reviewer must be able to understand and revert it in isolation.
- Branch naming: `aam9063/<slug>`, always created from `dev`. Commit message format: Conventional Commits (`feat:`, `fix:`, `chore:`, `refactor:`, `docs:`).
- PR description must contain:
  - **What & why** (link to the GitHub issue in `aam9063/Training-Track` when one exists)
  - **How it was verified** (commands run, screenshots/traces, before/after metrics)
  - **Feature Map updated?** yes / not needed
  - **New constraint proposed?** (if section 5.3 applied)
- Auto-merge policy: **the agent opens, approves and merges PRs into `dev`** once checks are green and verification evidence is in the PR description. `dev` -> `master` (the release branch) is done **only by the human**.

---

## 7. Skills and how they are maintained

Skills live in `.agents/skills` (shared) and `.pi/skills` (Pi harness); `.atl/` holds the Gentle AI skill registry. Each skill encodes a lesson learned from an **observed failure mode** of agents (e.g. "stop guessing, read the code", "how to control the app", "how to take a trace").

Installed skills relevant here: `impeccable` (design critique and slop detection, `npx impeccable detect` for a mechanical scan).

### Eval playbook (run every time a skill is created or modified)

1. **Coordinator agent** writes a rubric of what the skill must achieve.
2. Coordinator spawns **N sub-agents**, each in its own directory with **neutral names** (sub-agents must not realize they are being evaluated, since that changes their behavior).
3. Each sub-agent performs a realistic task using the skill.
4. Coordinator scores every run against the rubric (e.g. 0 to 10).
5. A **judge agent on a different model** cross-checks the scores to remove self-bias.
6. Run across the models the team actually uses: DeepSeek V4 Flash via NaN builders (and whichever parent model the session runs on).
7. **Hill-climb**: loop (modify skill -> re-run eval) until the target score is reached (e.g. 10/10 on every rubric item) or progress stalls; then report.

Store evals in `docs/evals/` (to be created with the first skill).

---

## 8. Local first, then cloud and automations

- New verification skills are built and observed **locally** first: watch how the agent drives the app, fix where it gets lost.
- Only after trusting it locally, run it in cloud agents. No cloud agent environment is configured yet.
- Automations built on the same verification skills: none yet.
- Scale gradually: do not jump from 1 trusted agent to 100 parallel agents; untrusted parallelism only burns tokens.

---

## 9. Project reference

- Stack: React 19 + Vite 7 + Supabase (Auth, Postgres, Edge Functions) + Tailwind CSS (3 today, v4 planned in T1) + React Router 7 + `vite-plugin-pwa` (injectManifest, `src/sw.js`). Deployed on Vercel. Edge Functions are Deno with shared pure modules in `supabase/functions/_shared/` tested with `node --test`.
- Repo layout: `src/pages` (state machine pages by role: `athlete/`, `dashboard/` for coach, `admin/`, public pages, `blog/`), `src/components`, `src/hooks`, `src/services`, `src/contexts`, `src/layouts`, `src/lib`; `supabase/functions/<fn>/` thin handlers; `supabase/migrations/`; `docs/` (current docs + `docs/archive/openspec/`); `odd/tasks/` (feature documents, starting with `odd/tasks/athlete-pivot.md`).
- Environments: `dev` branch and its Vercel previews; production on `trainingtrack.es` (`master`). Current Supabase project ref: `lusirdkixfliydimemre` (the new athlete-only project comes with T4).
- Domain glossary: `docs/feature-map.md`, section Glossary.
- Owners / escalation: single founder (`aam9063`). Product and design decisions come from the human; never invent product scope.
- Things you must never do:
  - push or merge into `master` (the release branch) — only the human does `dev` -> `master`;
  - touch production data (the current Supabase project) or rotate secrets;
  - send Strava data to the AI layer (violates the Strava API policy); the AI sees intervals.icu data only;
  - force-push any shared branch;
  - commit `.env` files, keys, or real user data.
- Current migration: `odd/tasks/athlete-pivot.md` is the specification for the pivot to an athlete-only, free, green-only app. Read it before touching anything in the listed tasks.

---

## 10. Commands (today)

| Purpose | Command |
|---|---|
| Dev server | `npm run dev` |
| Production build | `npm run build` |
| Type check | `npm run typecheck` |
| Lint (JS/TS/JSX, import boundaries) | `npm run lint` |
| Unit tests (Vitest, `src/**/*.test.*`) | `npm run test` |
| Backend unit tests (`node --test`, edge function cores) | `npm run test:core` |
| End-to-end smoke (Playwright, chromium) | `npm run test:e2e` |
| Everything (typecheck + lint + test:core + test) | `npm run verify` |
| Impeccable scan | `npx impeccable detect <path-or-url>` |
| Supabase functions locally | `supabase functions serve <fn>` |

`test:e2e` is not part of `verify`; it needs the Playwright browsers installed (`npx playwright install chromium`). Tailwind stays on v3 until T3.
