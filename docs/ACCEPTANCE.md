# Acceptance criteria: how each is checked

Every criterion from the build prompt (Section 11) is checked twice:
- **Browser (end to end):** `e2e/acceptance.ts` drives the real UI in Chromium against a running server. After each step it reads `/api/workspace` and checks the outcome with the same shared engines the app uses.
- **Unit and API tests (`npm test`, Vitest):** test the engine rules and the server routes directly. That covers 8 of the 11 criteria at API level; the other three (#9–#11) are covered by the seed tests.

## Running the checks

```bash
npm test                          # 40 unit + API tests (PGlite, no setup needed)
npm run dev                       # or: npm run build && npm start
npm run e2e                       # in another terminal; UTMOS_URL=http://host:port to target another server
```

The browser run registers a throwaway account with the demo workspace. Before each criterion it resets the workspace to the demo. It makes only two auth calls (register, then one sign-in for the phone-sized context), so it stays under the login rate limit. Screenshots are written to `e2e/screenshots/` (git-ignored).

## Criteria

| # | Criterion | Browser check (`npm run e2e`) | Unit / API test |
|---|---|---|---|
| 1 | Pasting a TCP-handshake decomposition builds a map with essential/optional nodes and prerequisite edges | Creates a "TCP handshake" concept, submits the diagnostic, and pastes a decomposition JSON into the import box. Then counts the map's essential and optional nodes and its drawn prerequisite edges. | `#1 TCP handshake decomposition paste…` (API); `valid JSON produces essential + optional nodes…` and `rejects invented URLs…` (engine) |
| 2 | Marking Level 4 without AI-free implementation evidence is blocked, with an explanation | Marks HTTP as Level 4 on its Mastery tab. Checks that the claim is refused, the level is unchanged, and the reason is shown. | `#2 claiming Level 4…` (API); `blocks Level 4 without AI-free implementation evidence and explains why` (engine) |
| 3 | An exercise that reached H4 is saved as `aiAssisted: true` and excluded from Level 4+ | Opens a practice exercise and reveals hints up to H4. Submits it as passed, then checks the stored attempt and lab evidence are assisted and Level 4 is still blocked. | `#3 an exercise solved with hint H4…` (API); `H4 attempts are AI-assisted and excluded from Level 4+` (engine) |
| 4 | The review queue is ordered by due date, then importance; Again shortens and Easy lengthens the interval | Compares the Review screen's order with `buildQueue`. Rates one card Again and another Easy, then reads the new intervals. | `#4 review…` (API); `queue orders by due date, then importance`, `"again" shortens and "easy" lengthens…`, SM-2 fallback (engine) |
| 5 | Clock +10 days shows a recovery plan with a capped daily load, not the raw overdue total | Sets the daily budget, moves the simulated clock +10 days, and reads the Today banner. Checks that today's load equals the cap, is below the raw overdue count, and that the raw total is not shown. | `#5 after 10 days away…` (API); `returning after 10 days yields a capped daily load spread over days` (engine) |
| 6 | The calibration chart updates after an assessment with a confidence rating | Counts the chart's points, takes an assessment at confidence 5, and checks that a point was added with that confidence. | `#6 an assessment with a confidence rating…` (API); `calibration flags overconfidence` (engine) |
| 7 | A failed 30-day delayed check lowers the effective level and creates remediation | Takes a due delayed check from Today and fails it. Checks the effective level drops by one, the level history is kept, and a remediation task appears on Today. | `#7 a failed 30-day delayed check…` (API and engine) |
| 8 | Export, reset, then import restores the workspace exactly | Exports JSON from Settings, resets to empty, and imports the file. Re-exports and compares field by field with the original; only the export timestamp may differ. | `#8 export → reset → import restores the workspace exactly` (API) |
| 9 | The three demo concepts are browsable | Opens HTTP, Async C#/.NET and Distributed systems. Checks each one's level, stage progress, cards, exercises, evidence and assessment. | `has three fully-populated demo concepts` (seed) |
| 10 | No non-seed citation appears unless marked "citation to verify" | Reads every reference on the Science handbook. Checks each is a seed reference or carries the "citation to verify" mark. | `every technique cites only seed references or marks them to verify` (seed) |
| 11 | At 390 px, Today, Review and the Workspace are usable | Uses a 390×844 touch viewport and checks there is no sideways scrolling. Then works each screen: sets the budget and starts a session on Today, reveals and rates a card on Review, switches stage and ticks an activity in the Workspace. | Covered by the browser run only |

## Latest results

The run below is against the build on this branch, on PostgreSQL 16 with a fresh demo workspace.

```
PASS  #1  4 essential + 1 optional nodes, 2 prerequisite and 1 related edges drawn
PASS  #2  blocked; level stays L2; reason shown: "Level 4 (Implement independently): AI-free implementation
          that passes the learner's own tests."
PASS  #3  attempt stored with hintMax H4, aiAssisted:true, evidence lab marked AI-assisted; Level 4 still blocked
PASS  #4  9 due reviews ordered by due date then importance; Again → 5 min, Easy → 81.0 days
PASS  #5  after 10 days: today 10 reviews (cap 10/day) instead of the raw 21 overdue, spread over 3 days
PASS  #6  chart went from 1 to 2 assessments; newest point: confidence 5, score 57%
PASS  #7  effective level L2 → L1, history kept; remediation task on Today
PASS  #8  round trip identical: 8 concepts, 47 cards, 126 review logs, 16 evidence
PASS  #9  HTTP L2 6/14 stages · Async C#/.NET L3 8/14 · Distributed systems L1 3/14 (12–13 cards, 3 exercises each)
PASS  #10 41 references across 28 techniques: 25 seed citations, 16 marked "citation to verify"
PASS  #11 no sideways scrolling; budget, session start, reveal and rating, stage switch, activity checkbox
          all operable at 390×844

11/11 acceptance criteria passed.
Unit + API: 40/40 passed.
```

### Browser-only build (GitHub Pages)

The same suite, run with `UTMOS_BROWSER_ONLY=1` against `web/dist-pages` served at `/UTMOS/` the way Pages serves it. It starts from the first-run screen instead of signing in, resets through Settings, and reads the workspace from IndexedDB:

```
11/11 acceptance criteria passed (browser-only build).
```

The same numbers as the server run for every criterion. Also checked by hand:
- the Anki, calendar, Obsidian zip, JSON and per-concept Markdown downloads
- reloading a deep link keeps the notebook
- starting empty works

## Not covered by automated checks

- **"Run here" against a live model.** It needs a server credential. The API test covers the AI-free stage lock and output validation, but not a real call.
- **Screen-reader use.** The UI uses landmarks, labels and visible focus, and the browser checks find controls mostly by role and accessible name. It has not been tested with NVDA, JAWS or VoiceOver.
- **Colour contrast.** Text and controls were designed against WCAG AA contrast ratios. There is no automated contrast audit.
