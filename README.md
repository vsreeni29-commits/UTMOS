# UTMOS: Universal Technical Mastery Operating System

UTMOS is a study system for engineers who want to *own* a technical concept, not just read about it. Every concept moves through a 14-stage lifecycle (0 Diagnostic → 13 Transfer). Mastery levels 0–7 are set by recorded evidence, never by time spent. AI is a tool with a defined role at each stage, and it is locked out of the stages that prove independent skill.

The rules it is built on:
- Evidence over activity.
- Independent competence over AI-assisted completion.
- Practice over passive reading.
- No streaks or points.
- A recovery plan instead of a guilt-inducing backlog.
- Honest science: every technique carries an evidence label, and every non-seed citation is marked "citation to verify".

## Open it in your browser

**https://vsreeni29-commits.github.io/UTMOS/**

This is the browser-only version, published by GitHub Pages from `main`. Nothing to install and no account: your notebook is saved in that browser on that device. Use Export in Settings to keep a copy or to move it to another browser. Two server features are not in it:
- "Run here" for prompts (copy and paste works)
- the automation webhook

To get those, accounts, or one notebook shared across devices, run the server version below.

## Run it

```bash
npm install
npm run build            # web (Vite) + server (tsup)
npm start                # http://127.0.0.1:8787
```

With no `DATABASE_URL`, the server stores data in PGlite (Postgres compiled to WASM) under `./.data/pglite`, so nothing else is needed. For PostgreSQL:

```bash
DATABASE_URL=postgres://user:pass@host:5432/utmos npm start
```

Development, with Vite proxying `/api`: `npm run dev`. Create an account with "Start with the three demo concepts" ticked to explore HTTP, async C#/.NET and distributed systems with sample progress.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string. Unset → PGlite. `DATABASE_SSL=1` enables TLS. |
| `PORT`, `HOST` | Listen address (default `127.0.0.1:8787`). |
| `ANTHROPIC_API_KEY` | Enables "Run here" for Prompt Bridge templates. Read only by the server; never sent to the browser. |
| `UTMOS_AI_MODEL` | Claude model ID for "Run here" (required with the key; no default is hard-coded). |
| `UTMOS_AI_EFFORT`, `UTMOS_AI_THINKING` | Optional: effort level (default `high`); `off` disables adaptive thinking for models without it. |
| `UTMOS_AI_RUNS_PER_HOUR`, `UTMOS_LOGIN_LIMIT` | Per-user AI run limit and the sign-in attempt limit per 15 minutes. |
| `UTMOS_TRUST_PROXY`, `UTMOS_ALLOWED_ORIGINS`, `UTMOS_INSECURE_COOKIE` | For deployment behind a proxy; the last is for plain-HTTP local testing only. |

### Browser-only build

`npm run build:pages` builds the GitHub Pages version into `web/dist-pages`. It runs the server's own route modules (`server/src/routes`) inside the browser, so every rule, validation and error message matches the server. Only five modules are swapped, by `web/vite.config.ts`, for the stand-ins in `web/src/local`:
- storage: one IndexedDB record instead of PostgreSQL, guarded by a Web Lock so open tabs don't overwrite each other
- accounts
- the AI runner
- Express
- `node:crypto`

`npm run serve:pages` serves the build the way Pages does, at http://127.0.0.1:4173/UTMOS/.

`.github/workflows/pages.yml` runs the tests, builds and publishes on every push to `main`. It needs one setting, made once: repository Settings → Pages → Source: **GitHub Actions**.

Checks: `npm run typecheck`, `npm test` (engine, seed and API tests), and `npm run e2e`. The e2e run drives the built app in Chromium through all 11 acceptance criteria. It needs a running server and Playwright with Chromium. To check the browser-only build instead: `npm run build:pages && npm run serve:pages`, then `UTMOS_BROWSER_ONLY=1 UTMOS_URL=http://127.0.0.1:4173/UTMOS npm run e2e`.

## Architecture

```
shared/   Pure TypeScript: types, engines, seed content, validators, exporters. No I/O.
server/   Express 5 + PostgreSQL (pg) or PGlite. Auth, JSON API, exports, webhook, optional AI.
web/      React 19 + Vite. Calls the API and renders with the same shared engines.
e2e/      Acceptance run (Playwright).
```

Every rule lives once, in `shared/src/engines`. The server applies it to persist a change; the browser applies it to render derived views. Examples are today's plan, the recovery schedule, effective levels and calibration.

A mutation works like this:
1. The server loads the user's workspace inside a transaction (with an advisory lock on Postgres).
2. It runs a pure action from `shared/src/engines/actions.ts` (or a scheduler or mastery function).
3. It writes the changed rows and returns a `delta`.
4. The client merges the delta into its copy. There is no second source of truth.

The app's clock is `now + settings.clockOffsetDays`, which drives the simulated clock in Settings and the recovery tests.

| Engine | File | What it decides |
|---|---|---|
| Decomposition | `decomposition.ts` | Validates pasted map JSON, builds essential/optional nodes and prerequisite edges, expands a node into its own concept, and stops at concepts already at Level 2+. |
| Lifecycle gate | `lifecycle.ts` | Entry and exit rules per stage, the required artifact, AI policy per stage, and routing of failures (conceptual → 4, implementation → 7, retention → 12). |
| Mastery | `mastery.ts` | Maps evidence to levels 0–7, the rubric profile, calibration and decay. |
| Scheduler | `scheduler.ts` | FSRS-style spacing, SM-2 fallback, importance weighting, procedural drills, queue order. |
| Hint ladder | `hints.ts` | H0–H5. H4/H5 or declared AI use makes an attempt AI-assisted. |
| Routine | `routine.ts` | The session plan for a budget and mode, the next best action, and today's queue. |
| Recovery | `recovery.ts` | Capped re-entry after missed days. |
| Anomalies | `anomaly.ts` | Tutorial hell, resource hopping, overconfidence, stalled concepts, blocking prerequisites; dashboard metrics. |

Security:
- Passwords use bcrypt.
- Sessions are httpOnly, SameSite=Lax cookies; only a SHA-256 hash of each token is stored.
- Mutations must carry a JSON body and a same-origin `Origin`.
- Sign-in attempts and AI runs are rate-limited.
- The webhook token is per user, can be revoked, and is stripped from exports.

## Data model

Each table has typed columns for querying plus a `doc jsonb` column holding the full entity, which is the source of truth. A `seq` identity column keeps insertion order stable. Primary keys are `(user_id, id)`, and per-concept rows cascade when their concept is deleted. Migrations are inline in `server/src/db/migrations.ts`.

| Table | Holds |
|---|---|
| `users`, `auth_sessions` | Accounts and hashed session tokens. |
| `user_settings` | Budget, session times, timezone, target retention, scheduler, AI strictness, theme, clock offset, webhook token, last activity. |
| `concepts` | The concept and its knowledge map, diagnostic, per-stage status (checklist, artifacts, notes), stage plans, exercises, assessment, coverage and level history. |
| `evidence` | Typed evidence (quiz, teach-back, lab, implementation, debug, design, transfer, assessment, retention) with score, confidence, AI-assisted and pasted flags, and rubric scores. |
| `cards`, `review_logs` | Review cards with FSRS/SM-2 state and every rating. |
| `attempts` | Practice-ladder attempts: rung, highest hint, prediction, AI-assisted. |
| `tasks` | Delayed checks and remediation tasks. |
| `study_sessions`, `journal_entries` | Session plans and completed steps; journal entries from 10 templates. |
| `prompt_templates`, `tools`, `orchestration` | Per-user copies of the prompt library, toolbox and stage→tool matrix, editable and restorable. |
| `webhook_events` | Recent webhook deliveries (journal entries only). |

A JSON export (`GET /api/export`) is the whole workspace in one document. Import replaces the workspace after validating every reference. Export, reset, import restores it exactly. Other exports: Anki CSV, an `.ics` study calendar, an Obsidian vault (.zip with `[[wikilinks]]`) and per-concept Markdown.

## Scheduler

- **FSRS by default.** It uses the FSRS-5 formulas and published default weights (see `docs/ASSUMPTIONS.md`). Retrievability is `R(t) = (1 + 19/81 · t/S)^-0.5`. The next interval is the time at which predicted recall falls to the target retention (default 0.90, adjustable from 0.70 to 0.97).
- **Importance weighting.** Importance 1–5 shifts a card's target retention by ±0.02 per step from 3, so important cards return sooner.
- **"Again".** A relearning card comes back in 5 minutes. "Easy" lengthens the interval beyond "Good".
- **Procedural cards** (implement-from-memory drills) are kept between 3 and 90 days, so they recur as small re-implementation exercises.
- **SM-2 fallback** is a classic ease-factor scheduler, selectable in Settings.
- **Queue order.** Due review cards come first, ordered by due day, then importance, then due time. New cards follow, limited to the daily new-card allowance, and the total is capped at the daily review limit. Interleaved mode round-robins across concepts. Cumulative quizzes draw from concepts at Level 2+.
- **Recovery.** After 2+ days away, the daily cap becomes `clamp(round(budget × 0.4), 10, maxReviewsPerDay)`. The backlog is ordered by importance × forgetting risk. Today's share is shown, and accepting the plan spreads the rest over the following days. The raw overdue total is never shown.

## Mastery engine

Levels are cumulative: level N needs the evidence for every level up to N.

| Level | Name | Evidence required |
|---|---|---|
| 1 | Recognize | Recognition quiz ≥ 80% |
| 2 | Explain | Teach-back without notes, rubric ≥ 3/4 |
| 3 | Apply with guidance | Guided lab, highest hint ≤ H3 |
| 4 | Implement independently | AI-free implementation that passes the learner's own tests |
| 5 | Debug & optimize | Injected fault found within its time box, plus a measured improvement |
| 6 | Design & evaluate | Architecture decision record with alternatives and trade-offs, scored on a rubric |
| 7 | Transfer, teach, innovate | Unfamiliar-scenario solution plus a delayed retention check passed ≥ 30 days later |

The rules:
- **Independence.** Evidence that is AI-assisted (hint H4/H5, or declared AI use) or contains pasted code never counts toward Level 4+. It still appears in the timeline, hatched.
- **Level claims are checked, not declared.** Marking a level runs `checkLevelClaim` and lists exactly what evidence is missing.
- **Decay.** A new level ≥ 2 schedules a 30-day delayed check. If the check fails, the effective level drops below the checked level and a remediation task is added. Earned history is kept. A passing check or fresh qualifying evidence restores the level.
- **Calibration.** Assessments ask for confidence (1–5) first. Each assessment becomes a point (expected = (confidence − 1)/4, actual = score). A mean gap of 0.2 or more over the last 10 points flags overconfidence.
- **Rubric profile.** 12 dimensions scored 0–4, each taken from the latest qualifying evidence.

## Extending the prompt library

Templates are data (`PromptTemplate` in `shared/src/types.ts`), seeded from `shared/src/content/prompts.ts`. Each learner gets an editable copy; Prompt library → Restore defaults re-seeds it.

1. Add an object to `PROMPTS` with an `id`, `name`, `stage` (or `null`), `purpose`, `recommendedTool`, `aiRole`, `inputs`, `template`, `expectedOutput`, `verifyBy` and `nextActivity`.
2. Write variables as `{{name}}`. Concept variables are filled from the selected concept on Copy: `{{concept}}`, `{{level}}`, `{{targetLevel}}`, `{{prereqs}}`, `{{knownConcepts}}`, `{{weakPrereqs}}`, `{{intendedUse}}`, `{{domain}}`, `{{misconceptions}}`, `{{objective}}` and `{{concepts}}` (see `promptVars` in `web/src/components/PromptBridge.tsx`). Any other variable becomes an input box in the Prompt Bridge.
3. For structured output, set `outputSchema` to `decomposition`, `diagnostic`, `flashcards`, `teachback` or `quiz`. The Paste box then validates the JSON with readable errors before import. To add a new schema, add a validator in `shared/src/validation.ts` and an import route.
4. If the template belongs to an AI-free stage (8 or 11 under Strict), the Prompt Bridge locks it. "Run here" refuses it on the server too.

Every AI output pasted or run through the Bridge gets a Verify checklist. Output that mentions versions or dates is flagged as possibly outdated. Pasted code is recorded as unverified.

## More

- `docs/ASSUMPTIONS.md`: every assumption made while building, and every claim marked "verify".
- `docs/VALIDATION-PLAN.md`: a 30-day plan for checking that UTMOS improves real learning.
- `docs/ACCEPTANCE.md`: how each acceptance criterion is checked.
