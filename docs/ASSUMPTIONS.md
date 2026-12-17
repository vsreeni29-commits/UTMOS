# Assumptions and claims to verify

This file lists every assumption made while building UTMOS v1 and every claim marked "verify". The thresholds below live in code as named constants, so changing one is a one-line edit followed by `npm test`.

## Product and scope assumptions

1. **One learner per account.** There is no sharing, team or mentor role. Isolation between accounts is covered by a test.
2. **Simulated clock.** It is a per-user setting (Settings → Simulated clock). While the offset is non-zero, new records are dated at the simulated time. The clock exists to demonstrate decay and recovery, not for real use.
3. **Mode B first.** UTMOS runs as a full-stack app (PostgreSQL, or PGlite when no database is configured). A browser-only build for GitHub Pages (item 8) keeps the workspace in the browser instead. JSON export and import move a workspace between the two.
4. **AI is optional.** Without a server-side credential and `UTMOS_AI_MODEL`, every AI step works by copy and paste. No model ID is hard-coded; the operator chooses one.
5. **AI strictness:**
   - **Strict** (the default) locks AI at Stage 8 (independent implementation) and Stage 11 (assessment).
   - **Balanced** locks Stage 8 only.
   - **Exploratory** locks Stage 8 only and relies on tagging.
   - Strict and Balanced also lock any stage you mark "No AI" in the Toolbox matrix.
   - In every mode, AI-assisted work is recorded and never counts toward Level 4+.
6. **The webhook creates journal entries only.** It never creates evidence, so automation cannot raise a level.
7. **"Run here" refuses locked stages on the server.** The browser's lock is not the only safeguard.
8. **The browser-only version (GitHub Pages) trades sync for zero setup.**
   - One notebook per browser profile, stored in IndexedDB. Clearing site data erases it; JSON export is the backup.
   - No accounts, "Run here" or webhook.
   - It runs the same route code as the server, so the rules are identical, and the acceptance suite passes against both builds.

## Thresholds (all adjustable in code)

| Rule | Value | Where |
|---|---|---|
| Level 1 | Recognition quiz ≥ 80% | `shared/src/engines/mastery.ts` |
| Level 2 | Teach-back without notes, rubric mean ≥ 3/4 | same |
| Level 3 | Guided lab passed with highest hint ≤ H3 | same |
| Level 4 | AI-free implementation that passes the learner's own tests, not pasted | same |
| Level 5 | Debug evidence within its time box plus a measured improvement | same |
| Level 6 | Design record with alternatives and trade-offs, rubric ≥ 3/4 | same |
| Level 7 | Transfer evidence plus a delayed check passed ≥ 30 days later | same |
| Assisted attempt | Hint H4 or H5 reached, or AI use declared | `hints.ts` (`ASSISTED_HINT = 4`) |
| Delayed check | 30 days after a new level ≥ 2; re-check 7 days after a failure | `mastery.ts`, `actions.ts` |
| Decay | A failed check caps the effective level at (checked level − 1) until a passing check or fresh qualifying evidence | `mastery.ts` |
| Overconfidence flag | Mean (expected − actual) ≥ 0.20 over the last 10 assessments; expected = (confidence − 1)/4 | `mastery.ts` |
| Stalled concept | No new evidence for 14 days | `anomaly.ts` (`STALL_DAYS`) |
| Tutorial hell | ≥ 3 study stages complete or ≥ 4 h logged, with no lab, implementation, debugging or passed rung ≥ 3 attempt | `anomaly.ts` |
| Resource hopping | ≥ 5 source links collected while Stage 6 is still open | `anomaly.ts` |
| Diagnostic → start | Score < 40% → foundations (Stage 1); < 75% → core (Stage 3); otherwise advanced (Stage 4) | `decomposition.ts` |
| Recovery trigger | ≥ 2 days since the last activity | `recovery.ts` |
| Recovery cap | `clamp(round(daily budget min × 0.4), 10, max reviews/day)` reviews per day | `recovery.ts` |
| Review time estimate | 30 seconds per card | `routine.ts` |
| Importance weighting | Target retention ± 0.02 per importance step from 3 | `scheduler.ts` |
| Relearning | "Again" brings the card back in 5 minutes (no multi-step learning queue) | `scheduler.ts` |
| Procedural drills | Interval kept between 3 and 90 days | `scheduler.ts` |
| Maximum interval | 10 years | `scheduler.ts` |

Further content assumptions:
- Suggested stage durations and each stage's activities, artifacts, exit criteria and failure modes (`shared/src/content/stages.ts`) are design judgments, not research results.
- The evidence labels on technique cards are summary judgments. They follow the seed sources where one applies (for example, Dunlosky et al. 2013 for retrieval practice, spacing and rereading).

## Claims marked "verify"

### Citations shown as "citation to verify"

These references are not among the 13 seed sources. Each shows a "citation to verify" chip on the Science handbook and has not been checked against the original publication.

| Technique | Reference to verify |
|---|---|
| Deliberate practice | Ericsson, Krampe & Tesch-Römer (1993), *Psychological Review* |
| Generation effect | Slamecka & Graf (1978), *Journal of Experimental Psychology: Human Learning and Memory* |
| Dual coding | Paivio (1971/1986), dual coding theory |
| Dual coding | Mayer, multimedia learning principles |
| Scaffolding | Wood, Bruner & Ross (1976), *Journal of Child Psychology and Psychiatry* |
| Cognitive apprenticeship | Collins, Brown & Newman (1989) |
| Contrasting cases | Schwartz & Bransford (1998), "A time for telling", *Cognition and Instruction* |
| Analogical reasoning | Gentner (1983), structure-mapping theory, *Cognitive Science* |
| Transfer | Barnett & Ceci (2002), taxonomy for far transfer, *Psychological Bulletin* |
| Metacognition & calibration | Flavell (1979), *American Psychologist* |
| Mastery learning | Bloom (1968), "Learning for mastery" |
| Mastery learning | Kulik, Kulik & Bangert-Drowns (1990), meta-analysis |
| Bloom's taxonomy / SOLO | Anderson & Krathwohl (2001), revised Bloom taxonomy |
| Bloom's taxonomy / SOLO | Biggs & Collis (1982), SOLO taxonomy |
| Flow | Csikszentmihalyi (1990) |
| Gamification | Deterding et al. (2011), definition of gamification |

### Seed citations: details to check once

The 13 seed sources are the anchors named in the build prompt. The prompt named authors and topics. The volume, issue and page details shown in the app were written from memory and should be checked against the publisher once:
- Dunlosky et al. (2013)
- Roediger & Karpicke (2006)
- Cepeda et al. (2006)
- Sweller (1988)
- Bjork (1994)
- Kapur (2008)
- Kalyuga et al. (2003)
- Chi et al. (1989)
- Pashler et al. (2008)
- Gollwitzer (1999)

Two seed entries cite a body of work and give an article only as an example:
- **Renkl:** the worked-example fading article. The app itself marks its details "citation to verify".
- **Deci & Ryan:** the self-determination theory example article (Ryan & Deci, 2000).

### Software and tooling claims

- **FSRS weights.** `FSRS5_DEFAULT_W` in `shared/src/engines/scheduler.ts` holds the FSRS-5 default weights as recalled at build time. Verify them against the open-spaced-repetition project before tuning. The scheduler's tests check behaviour (Again < Good < Easy, ordering, drills), not the exact weights.
- **Anki import.** The Anki CSV uses `#separator`, `#html` and `#columns` header lines, which Anki supports from 2.1.55 (verify with your version).
- **Toolbox.** Every tool card carries "Verify current docs, features and pricing": AI tools, NotebookLM, Perplexity, Cursor, Codespaces, Compiler Explorer, SharpLab, Wireshark, Excalidraw, Anki and others. Their features and prices change often and were not checked at build time.
- **Stage → tool matrix.** The tool and AI-role recommendations for each stage (editable in Toolbox) come from the build prompt. They are suggestions, not tested comparisons.

### Demo content

The demo concepts (HTTP, async C#/.NET, distributed systems) were written from general engineering knowledge. Check them against the sources they cite before relying on them:
- their summaries, cards, exercises, assessments and expected outputs
- their misconception lists

Sources linked from the demo maps:
- RFC 9110–9114 and RFC 6265 (rfc-editor.org)
- MDN Web Docs: HTTP
- Microsoft Learn: async programming and the TAP pattern
- the .NET Blog: "How async/await really works", the ConfigureAwait FAQ
- dotnet-counters
- SharpLab
- *Designing Data-Intensive Applications*
- the Raft paper and site
- MIT 6.824
- Jepsen

The links were correct to the best of the author's knowledge but were not fetched at build time. The demo's progress numbers (levels, evidence dates, review history) are generated from rules and are not real learner data.

### AI output

Everything an AI produces in UTMOS is treated as unverified until the learner confirms it:
- the Verify checklist on every Prompt Bridge output
- the outdated-information flag when the output mentions versions or dates
- the "pasted · unverified" tag on pasted code
- the "AI-drafted" tag on imported cards and maps

The decomposition importer rejects a source with no URL unless the source is labelled `unverified`.
