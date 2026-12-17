/**
 * UTMOS acceptance run (build prompt, section 11).
 *
 * Drives the real app in Chromium, through the UI a learner uses, and checks each acceptance
 * criterion against the workspace the server holds afterwards. The expected values are
 * computed with the same shared engines the app uses, so a pass means the screen and the
 * stored data agree.
 *
 *   npm run build && npm start          # in one terminal
 *   npm run e2e                         # in another; UTMOS_URL defaults to http://127.0.0.1:8787
 *
 * The browser-only build (GitHub Pages) is checked the same way, reading the workspace from
 * the browser's IndexedDB instead of the API:
 *   npm run build:pages && npm run serve:pages      # serves web/dist-pages at /UTMOS/ like Pages
 *   UTMOS_BROWSER_ONLY=1 UTMOS_URL=http://127.0.0.1:4173/UTMOS npm run e2e
 *
 * Needs Playwright with Chromium (npm i -D playwright && npx playwright install chromium).
 * Uses one account (two sign-ins), resetting it to the demo between criteria, so it stays
 * within the sign-in rate limit. Screenshots land in e2e/screenshots/.
 */
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync } from 'node:fs';
import { deepStrictEqual } from 'node:assert/strict';
import type { Browser, BrowserContext, Page } from 'playwright';
import {
  SEED_REFERENCES,
  TECHNIQUES,
  buildQueue,
  calibrationPoints,
  checkLevelClaim,
  isDue,
  nowFrom,
  type Card,
  type Workspace,
} from '@utmos/shared';

const BASE = (process.env.UTMOS_URL ?? 'http://127.0.0.1:8787').replace(/\/$/, '');
/** Checking the browser-only build: no server, no accounts; the workspace lives in IndexedDB. */
const BROWSER_ONLY = process.env.UTMOS_BROWSER_ONLY === '1';
const OUT = 'e2e/screenshots';
const EMAIL = `acceptance-${Date.now()}@example.test`;
const PASSWORD = 'acceptance-run-password';

const require = createRequire(import.meta.url);
let chromium: typeof import('playwright').chromium;
try {
  chromium = require('playwright').chromium;
} catch {
  console.error('Playwright is not installed. Run: npm i -D playwright && npx playwright install chromium');
  process.exit(2);
}

// ---------- tiny harness ----------

type Result = { id: number; title: string; ok: boolean; notes: string[] };
const results: Result[] = [];
const pageErrors: string[] = [];
let current: Page | null = null;

function expect(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

async function criterion(id: number, title: string, fn: (note: (s: string) => void) => Promise<void>) {
  const notes: string[] = [];
  try {
    await fn((s) => notes.push(s));
    results.push({ id, title, ok: true, notes });
    console.log(`PASS  #${id} ${title}`);
  } catch (e) {
    notes.push((e as Error).message.split('\n')[0]);
    results.push({ id, title, ok: false, notes });
    console.log(`FAIL  #${id} ${title}\n        ${notes.at(-1)}`);
    if (current) await current.screenshot({ path: `${OUT}/fail-${id}.png`, fullPage: true }).catch(() => {});
  }
  for (const n of notes.slice(0, results.at(-1)!.ok ? undefined : -1)) console.log(`        · ${n}`);
}

// ---------- app helpers ----------

async function openContext(browser: Browser, mobile: boolean): Promise<{ ctx: BrowserContext; page: Page }> {
  const ctx = await browser.newContext(
    mobile
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, acceptDownloads: true }
      : { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, acceptDownloads: true },
  );
  const page = await ctx.newPage();
  page.on('pageerror', (e) => pageErrors.push(`${page.url()}: ${e.message}`));
  return { ctx, page };
}

async function signIn(page: Page, register: boolean) {
  await page.goto(`${BASE}/`);
  if (BROWSER_ONLY) {
    // Each browser context has its own storage, so every context starts from the first-run screen.
    await page.getByRole('button', { name: 'Start with the three demo concepts' }).click();
    await page.getByRole('heading', { name: 'Today', level: 1 }).waitFor();
    return;
  }
  await page.getByRole('group', { name: 'Account' }).getByRole('button', { name: register ? 'Create account' : 'Sign in' }).click();
  await page.getByLabel('Email').fill(EMAIL);
  await page.getByLabel('Password').fill(PASSWORD);
  if (register) {
    const demo = page.getByRole('checkbox', { name: /demo concepts/ });
    if (!(await demo.isChecked())) await demo.check();
  }
  await page.locator('button[type=submit]').click();
  await page.getByRole('heading', { name: 'Today', level: 1 }).waitFor();
}

/** Mutating API calls need a same-origin Origin header (CSRF guard). Used only for setup. */
async function apiPost(page: Page, path: string, data: unknown) {
  const r = await page.request.post(`${BASE}/api${path}`, { data, headers: { Origin: BASE } });
  expect(r.ok(), `POST ${path} → ${r.status()}`);
  return r.json();
}

async function workspace(page: Page): Promise<Workspace> {
  if (BROWSER_ONLY) {
    const ws = await page.evaluate(
      () =>
        new Promise<unknown>((resolve, reject) => {
          const open = indexedDB.open('utmos');
          open.onerror = () => reject(open.error);
          open.onsuccess = () => {
            const get = open.result.transaction('workspace', 'readonly').objectStore('workspace').get('current');
            get.onerror = () => reject(get.error);
            get.onsuccess = () => {
              open.result.close();
              resolve(get.result);
            };
          };
        }),
    );
    expect(ws, 'no workspace stored in this browser');
    return ws as Workspace;
  }
  const r = await page.request.get(`${BASE}/api/workspace`);
  expect(r.ok(), `GET /workspace → ${r.status()}`);
  return ((await r.json()) as { workspace: Workspace }).workspace;
}

/** Poll the stored workspace until a condition holds (the UI saves asynchronously). */
async function waitForWorkspace(page: Page, cond: (ws: Workspace) => boolean, what: string) {
  const until = Date.now() + 10_000;
  while (Date.now() < until) {
    if (cond(await workspace(page))) return;
    await page.waitForTimeout(100);
  }
  throw new Error(`timed out waiting for ${what}`);
}

/** Download the JSON export through the Settings screen. */
async function exportThroughUi(page: Page, file: string): Promise<Workspace> {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export JSON' }).click()]);
  await download.saveAs(file);
  return JSON.parse(readFileSync(file, 'utf8')) as Workspace;
}

/** Fresh demo workspace, then reload so the client state matches. */
async function resetToDemo(page: Page) {
  if (BROWSER_ONLY) {
    // No API to call from outside: use Settings, as a learner would.
    await page.goto(`${BASE}/settings`);
    await page.getByRole('button', { name: 'Reset to the demo' }).click();
    await page.getByRole('button', { name: 'Erase and load the demo' }).click();
    await page.getByText('Demo workspace loaded').waitFor();
  } else await apiPost(page, '/reset', { withDemo: true });
  await page.goto(`${BASE}/`);
  await page.getByRole('heading', { name: 'Today', level: 1 }).waitFor();
}

async function openConcept(page: Page, name: string, tab?: 'Stages' | 'Map' | 'Practice' | 'Mastery' | 'Cards') {
  await page.goto(`${BASE}/concepts`);
  await page.getByRole('link', { name, exact: true }).click();
  await page.getByRole('heading', { name, level: 1 }).waitFor();
  if (tab) await page.getByRole('navigation', { name: 'Concept sections' }).getByRole('link', { name: tab, exact: true }).click();
}

const byName = (ws: Workspace, name: string) => {
  const c = ws.concepts.find((x) => x.name === name);
  expect(c, `concept "${name}" not found`);
  return c;
};

async function horizontalOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/** Interval label (as the rating buttons show it) → days. */
function parseInterval(s: string): number {
  const t = s.trim();
  if (t.startsWith('<')) return 0;
  const m = /^([\d.]+)(d|mo|y)$/.exec(t);
  expect(m, `unreadable interval "${s}"`);
  return Number(m[1]) * (m[2] === 'd' ? 1 : m[2] === 'mo' ? 30 : 365);
}

async function ratingIntervals(page: Page) {
  const group = page.getByRole('group', { name: 'How well did you recall it?' });
  await group.waitFor();
  const labels = await group.locator('button small').allInnerTexts();
  expect(labels.length === 4, `expected 4 rating buttons, saw ${labels.length}`);
  return labels.map(parseInterval);
}

/** Reveal the current review card, typing an answer first when the card asks for one. */
async function revealCard(page: Page) {
  const answer = page.locator('.flash textarea').first();
  if (await answer.isVisible().catch(() => false)) await answer.fill('My answer from memory.');
  await page.getByRole('button', { name: 'Reveal answer' }).click();
}

const TCP_DECOMPOSITION = {
  concept: 'TCP handshake',
  summary: 'How TCP opens a connection: three segments establish sequence numbers in both directions.',
  prerequisites: [{ name: 'IP addressing', essential: true, why: 'Segments travel between IP endpoints.' }],
  nodes: [
    { name: 'SYN', dimension: 'mechanism', essential: true, objectives: ['Explain what the client SYN carries'] },
    { name: 'SYN-ACK', dimension: 'mechanism', essential: true, objectives: ['Explain why the server acknowledges and sends its own ISN'] },
    { name: 'ACK', dimension: 'mechanism', essential: true, objectives: ['Explain when the connection becomes established'] },
    { name: 'TCP Fast Open', dimension: 'variants', essential: false, objectives: [] },
  ],
  edges: [
    { from: 'SYN', to: 'SYN-ACK', type: 'prereq' },
    { from: 'SYN-ACK', to: 'ACK', type: 'prereq' },
    { from: 'TCP Fast Open', to: 'SYN', type: 'related' },
  ],
  misconceptions: ['The handshake carries no data'],
  experiments: ['Capture a handshake with tcpdump and label each segment'],
  sources: [{ title: 'RFC 9293: Transmission Control Protocol', url: 'https://www.rfc-editor.org/rfc/rfc9293', type: 'spec', authority: 'spec' }],
};

// ---------- run ----------

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const desk = await openContext(browser, false);
current = desk.page;
const page = desk.page;
await signIn(page, true);
console.log(`UTMOS acceptance run against ${BASE}${BROWSER_ONLY ? ' (browser-only build)' : ''}\n`);

await criterion(1, 'Pasting a TCP-handshake decomposition builds a map with essential/optional nodes and prerequisite edges', async (note) => {
  await page.goto(`${BASE}/concepts/new`);
  await page.getByLabel('Concept name').fill('TCP handshake');
  await page.getByLabel('Domain').fill('Networking');
  await page.getByLabel('What kind of concept is it?').selectOption('protocol');
  await page.getByRole('button', { name: 'Add and diagnose' }).click();

  const diag = page.locator('section[aria-labelledby="diag-h"]');
  await diag.getByRole('heading', { name: /Diagnostic: TCP handshake/ }).waitFor();
  for (const fs of await diag.locator('fieldset').all()) await fs.locator('input[type=radio]').first().check();
  await diag.getByRole('button', { name: 'Record diagnostic' }).click();
  await diag.getByRole('heading', { name: 'Diagnostic recorded' }).waitFor();

  const dec = page.locator('section[aria-labelledby="dec-h"]');
  const paste = dec.getByLabel('Paste the result (JSON)');
  await dec.locator('details > summary', { hasText: 'Decompose with the Prompt Bridge' }).click();
  if (!(await paste.isVisible())) await dec.locator('details > summary', { hasText: 'Decompose with the Prompt Bridge' }).click();
  await paste.fill('```json\n' + JSON.stringify(TCP_DECOMPOSITION, null, 2) + '\n```');
  await dec.getByText('Valid decomposition output').waitFor();
  await dec.getByRole('button', { name: 'Import into the knowledge map' }).click();

  const map = page.getByRole('group', { name: /^Knowledge map with \d+ nodes/ });
  await map.waitFor();
  const essential = await map.locator('[role=button][aria-label*=", essential"]').count();
  expect(essential >= 3, `expected ≥3 essential nodes, saw ${essential}`);
  expect((await map.locator('[aria-label^="TCP Fast Open"]').count()) === 0, 'optional node should start collapsed');
  await page.getByRole('button', { name: /^Show \d+ optional node/ }).click();
  const optional = await map.locator('[role=button][aria-label*=", optional"]').count();
  expect(optional >= 1, 'optional node did not appear after expanding');
  const prereqEdges = await map.locator('path[data-edge=prereq]').count();
  const relatedEdges = await map.locator('path[data-edge=related]').count();
  expect(prereqEdges >= 2, `expected ≥2 prerequisite edges, saw ${prereqEdges}`);

  const ws = await workspace(page);
  const km = byName(ws, 'TCP handshake').knowledgeMap;
  expect(km && km.nodes.some((n) => n.essential) && km.nodes.some((n) => !n.essential), 'stored map lacks essential/optional nodes');
  note(`${essential} essential + ${optional} optional nodes, ${prereqEdges} prerequisite and ${relatedEdges} related edges drawn`);
  await page.screenshot({ path: `${OUT}/01-tcp-map.png`, fullPage: true });
});

await criterion(2, 'Marking Level 4 without AI-free implementation evidence is blocked, with an explanation', async (note) => {
  await resetToDemo(page);
  await openConcept(page, 'HTTP', 'Mastery');
  await page.getByLabel('Mark this concept as').selectOption('4');
  await page.getByRole('button', { name: 'Mark level 4' }).click();
  const alert = page.getByRole('alert').filter({ hasText: 'can’t be marked yet' });
  await alert.waitFor();
  const text = await alert.innerText();
  expect(/AI-free implementation/i.test(text), `explanation does not mention AI-free implementation: ${text.slice(0, 200)}`);
  const ws = await workspace(page);
  const http = byName(ws, 'HTTP');
  expect(http.effectiveLevel < 4 && !http.levelHistory.some((h) => h.level >= 4), 'level was raised to 4 anyway');
  expect(!checkLevelClaim(ws.evidence.filter((e) => e.conceptId === http.id), 4).ok, 'engine would allow L4');
  note(`blocked; level stays L${http.effectiveLevel}; reason shown: "${text.split('\n').find((l) => /AI-free/.test(l))?.trim()}"`);
  await page.screenshot({ path: `${OUT}/02-l4-blocked.png`, fullPage: true });
});

await criterion(3, 'An exercise that reached hint H4 is saved as aiAssisted:true and excluded from Level 4+', async (note) => {
  await resetToDemo(page);
  const before = await workspace(page);
  const http = byName(before, 'HTTP');
  await openConcept(page, 'HTTP', 'Practice');
  await page.getByRole('button', { name: /Complete the raw-socket server/ }).click();
  const runner = page.getByRole('region', { name: 'Exercise' });
  if (await runner.getByRole('button', { name: 'Commit prediction' }).isVisible().catch(() => false)) {
    await runner.locator('textarea').first().fill('It returns 200 with the body.');
    await runner.getByRole('button', { name: 'Commit prediction' }).click();
  }
  await runner.getByLabel('Your work').fill('// my attempt at the request parser');
  for (let h = 1; h <= 4; h++) await runner.getByRole('button', { name: new RegExp(`^Show H${h}:`) }).click();
  await runner.getByRole('checkbox', { name: 'It works' }).check();
  await runner.getByRole('button', { name: 'Record attempt' }).click();
  await runner.getByText('Saved as AI-assisted.').waitFor();

  const after = await workspace(page);
  const attempt = after.attempts
    .filter((a) => a.conceptId === http.id && !before.attempts.some((b) => b.id === a.id))
    .at(-1);
  expect(attempt, 'no attempt was stored');
  expect(attempt.hintMax >= 4, `stored hintMax is H${attempt.hintMax}`);
  expect(attempt.aiAssisted === true, 'attempt is not marked aiAssisted');
  const ev = attempt.evidenceId ? after.evidence.find((e) => e.id === attempt.evidenceId) : null;
  if (ev) expect(ev.aiAssisted, 'its evidence is not marked AI-assisted');
  expect(!checkLevelClaim(after.evidence.filter((e) => e.conceptId === http.id), 4).ok, 'the H4 attempt unlocked Level 4');
  note(`attempt stored with hintMax H${attempt.hintMax}, aiAssisted:true${ev ? `, evidence ${ev.type} marked AI-assisted` : ''}; Level 4 still blocked`);
  await page.screenshot({ path: `${OUT}/03-h4-assisted.png`, fullPage: true });
});

await criterion(4, 'Review queue is ordered by due date then importance; "Again" shortens and "Easy" lengthens the interval', async (note) => {
  await resetToDemo(page);
  const ws = await workspace(page);
  const now = nowFrom(ws.settings);
  const tz = ws.settings.timezone || 'UTC';
  const expected = buildQueue(ws.cards, now, { timezone: tz, maxReviews: ws.settings.maxReviewsPerDay, maxNew: ws.settings.newCardsPerDay });
  const reviews = expected.filter((c) => c.fsrs.state !== 'new');
  expect(reviews.length >= 3, `demo should have due review cards, found ${reviews.length}`);
  for (let i = 1; i < reviews.length; i++) {
    const [a, b] = [reviews[i - 1], reviews[i]];
    const da = a.fsrs.due.slice(0, 10);
    const db = b.fsrs.due.slice(0, 10);
    expect(da < db || (da === db && a.importance >= b.importance), `queue out of order at ${i}`);
  }

  await page.goto(`${BASE}/review`);
  // The screen renders `code` and fenced blocks, so compare text with the Markdown marks removed.
  const norm = (s: string) => s.replace(/```[\w+#.-]*\n?/g, '').replace(/`/g, '').replace(/\s+/g, ' ').trim();
  const front = async () => norm(await page.locator('.flash-front').innerText());
  const findCard = (text: string): Card => {
    const c = ws.cards.find((x) => norm(x.front) === text);
    expect(c, `card on screen not found in workspace: ${text.slice(0, 60)}`);
    return c;
  };
  // The first three cards appear in the computed order.
  const shown: string[] = [];
  for (let i = 0; i < 3; i++) {
    const card = findCard(await front());
    expect(card.id === expected[i].id, `card ${i + 1} on screen is not the queue's card ${i + 1}`);
    shown.push(card.id);
    await revealCard(page);
    const [again, , good, easy] = await ratingIntervals(page);
    expect(again < easy && again <= good && good <= easy, `previews not ordered: again ${again}d, good ${good}d, easy ${easy}d`);
    if (i === 0) {
      await page.getByRole('button', { name: /Again/ }).click();
    } else if (i === 1) {
      await page.getByRole('button', { name: /Easy/ }).click();
    } else {
      await page.getByRole('button', { name: /Good/ }).click();
    }
    await page.waitForTimeout(250);
  }
  const after = await workspace(page);
  const nowAfter = nowFrom(after.settings);
  const days = (id: string) => (Date.parse(after.cards.find((c) => c.id === id)!.fsrs.due) - nowAfter.getTime()) / 86_400_000;
  const againDays = days(shown[0]);
  const easyDays = days(shown[1]);
  expect(againDays < 1, `"Again" scheduled ${againDays.toFixed(2)} days out`);
  expect(easyDays > againDays && easyDays >= 1, `"Easy" scheduled ${easyDays.toFixed(2)} days out`);
  note(`${reviews.length} due reviews ordered by due date then importance; screen matched the first 3`);
  note(`after rating: Again → ${(againDays * 24 * 60).toFixed(0)} min, Easy → ${easyDays.toFixed(1)} days`);
});

await criterion(5, 'Moving the clock +10 days shows a recovery plan with a capped daily load, not the raw overdue total', async (note) => {
  await resetToDemo(page);
  await page.goto(`${BASE}/settings`);
  await page.getByLabel(/Daily time budget/).fill('15');
  await waitForWorkspace(page, (w) => w.settings.dailyBudgetMin === 15, 'the budget to save');
  await page.getByRole('button', { name: '+10 days' }).click();
  await page.getByText('Offset: +10 days').waitFor();
  await page.goto(`${BASE}/`);
  const banner = page.locator('section[aria-labelledby="rec-h"]');
  await banner.waitFor();
  const text = await banner.innerText();
  const gap = Number(/Welcome back after (\d+) days/.exec(text)?.[1]);
  const m = /(\d+)\s*of up to (\d+) a day/.exec(text);
  const spreadDays = Number(/spread over (\d+) days?/.exec(text)?.[1]);
  expect(m, 'banner does not show today’s capped load');
  const [load, cap] = [Number(m[1]), Number(m[2])];
  const ws = await workspace(page);
  const now = nowFrom(ws.settings);
  const rawOverdue = ws.cards.filter((c) => c.fsrs.state !== 'new' && isDue(c, now, ws.settings.timezone || 'UTC')).length;
  expect(gap >= 10, `gap shown as ${gap} days`);
  expect(load <= cap, `today’s load ${load} exceeds the cap ${cap}`);
  expect(rawOverdue > cap && load < rawOverdue, `load ${load} is not below the raw overdue total ${rawOverdue}`);
  note(`after ${gap} days: today ${load} reviews (cap ${cap}/day) instead of the raw ${rawOverdue} overdue, spread over ${spreadDays} days`);
  expect(!new RegExp(`\\b${rawOverdue}\\s+(overdue|cards|reviews)`).test(text), 'the banner shows the raw overdue total');
  await page.screenshot({ path: `${OUT}/05-recovery.png`, fullPage: true });
});

await criterion(6, 'The calibration chart updates after an assessment taken with a confidence rating', async (note) => {
  await resetToDemo(page);
  const before = await workspace(page);
  const http = byName(before, 'HTTP');
  const ptsBefore = calibrationPoints(before.evidence.filter((e) => e.conceptId === http.id)).length;
  await openConcept(page, 'HTTP', 'Mastery');
  const chart = page.getByRole('img', { name: /^Calibration: \d+ assessments/ });
  const countOnChart = async () => Number(/Calibration: (\d+)/.exec((await chart.getAttribute('aria-label')) ?? '')?.[1]);
  const shownBefore = await countOnChart();
  await page.getByText('Take the assessment (stage 11)').click();
  const panel = page.locator('details[open]').filter({ hasText: 'Take the assessment' });
  await panel.getByRole('group', { name: 'Confidence before' }).getByRole('button', { name: '5', exact: true }).click();
  for (const fs of await panel.locator('fieldset:has(input[type=radio])').all()) await fs.locator('input[type=radio]').first().check();
  await panel.getByRole('button', { name: 'Submit assessment' }).click();
  await page.waitForFunction((n) => {
    const el = document.querySelector('svg[aria-label^="Calibration:"]');
    return el && Number(/Calibration: (\d+)/.exec(el.getAttribute('aria-label') ?? '')?.[1]) === n + 1;
  }, shownBefore);
  const after = await workspace(page);
  const pts = calibrationPoints(after.evidence.filter((e) => e.conceptId === http.id));
  expect(pts.length === ptsBefore + 1, `calibration points ${ptsBefore} → ${pts.length}`);
  expect(pts.at(-1)!.confidence === 5, 'the new point does not carry the confidence rating');
  note(`chart went from ${shownBefore} to ${await countOnChart()} assessments; newest point: confidence 5, score ${Math.round(pts.at(-1)!.actual * 100)}%`);
  await page.screenshot({ path: `${OUT}/06-calibration.png`, fullPage: true });
});

await criterion(7, 'A failed 30-day delayed check lowers the effective level and creates a remediation task', async (note) => {
  await resetToDemo(page);
  const before = await workspace(page);
  const c0 = byName(before, 'Threads & the thread pool');
  const check = before.tasks.find((t) => t.kind === 'delayed-check' && t.conceptId === c0.id && !t.doneAt);
  expect(check, 'demo has no open delayed check for Threads & the thread pool');
  // Start where the learner would: the check listed on Today.
  await page.goto(`${BASE}/`);
  await page.locator('li').filter({ hasText: check.title }).getByRole('link', { name: 'Take the check' }).click();
  await page.getByRole('heading', { name: 'Threads & the thread pool', level: 1 }).waitFor();
  await page.getByLabel('Your answer (closed book)').fill('Pool threads are recycled; blocking them starves queued work.');
  await page.getByRole('button', { name: /didn.t hold/ }).click();
  await page.getByRole('button', { name: 'Record check' }).click();
  await page.getByText(/did not hold\. Effective level \d+ → \d+/).first().waitFor();
  const after = await workspace(page);
  const c1 = byName(after, 'Threads & the thread pool');
  expect(c1.effectiveLevel < c0.effectiveLevel, `effective level ${c0.effectiveLevel} → ${c1.effectiveLevel}`);
  expect(c1.levelHistory.length > c0.levelHistory.length, 'level history was not kept and extended');
  const remediation = after.tasks.find((t) => t.kind === 'remediation' && t.conceptId === c1.id && !t.doneAt);
  expect(remediation, 'no remediation task was created');
  await page.goto(`${BASE}/`);
  await page.locator('li').filter({ hasText: remediation.title }).first().waitFor();
  note(`effective level L${c0.effectiveLevel} → L${c1.effectiveLevel}, history kept (${c0.levelHistory.length} → ${c1.levelHistory.length} entries)`);
  note(`remediation task on Today: "${remediation.title}"`);
  await page.screenshot({ path: `${OUT}/07-remediation.png`, fullPage: true });
});

await criterion(8, 'Export, reset, then import restores the workspace exactly', async (note) => {
  await resetToDemo(page);
  await page.goto(`${BASE}/settings`);
  const file = `${OUT}/export.json`;
  const original = await exportThroughUi(page, file);
  await page.getByRole('button', { name: 'Reset to empty' }).click();
  await page.getByRole('button', { name: 'Erase and start empty' }).click();
  await waitForWorkspace(page, (w) => w.concepts.length === 0, 'the reset to finish');
  await page.locator('input[type=file][aria-label="Workspace JSON file"]').setInputFiles(file);
  await page.getByText('Workspace imported').waitFor();
  const again = await exportThroughUi(page, `${OUT}/export-again.json`);
  const strip = (w: Workspace) => ({ ...w, exportedAt: '' });
  deepStrictEqual(strip(again), strip(original));
  note(`round trip identical: ${original.concepts.length} concepts, ${original.cards.length} cards, ${original.reviewLogs.length} review logs, ${original.evidence.length} evidence`);
});

await criterion(9, 'The three demo concepts are browsable with stages, cards, exercises and sample progress', async (note) => {
  await resetToDemo(page);
  const ws = await workspace(page);
  for (const name of ['HTTP', 'Async programming in C#/.NET', 'Distributed systems architecture']) {
    const c = byName(ws, name);
    await openConcept(page, name, 'Stages');
    const steps = await page.getByRole('navigation', { name: 'Lifecycle stages' }).getByRole('link').count();
    expect(steps === 14, `${name}: ${steps} stages in the stepper`);
    const done = Object.values(c.stageStatus).filter((s) => s.state === 'complete').length;
    expect(done >= 1, `${name}: no completed stages`);
    await page.getByRole('navigation', { name: 'Concept sections' }).getByRole('link', { name: 'Cards', exact: true }).click();
    await page.locator('table tbody tr').first().waitFor();
    const cardRows = await page.locator('table tbody tr').count();
    expect(cardRows >= 5, `${name}: ${cardRows} cards`);
    await page.getByRole('navigation', { name: 'Concept sections' }).getByRole('link', { name: 'Practice', exact: true }).click();
    const ladder = page.locator('section[aria-labelledby="ladder-h"]');
    await ladder.getByRole('button', { name: 'Add an exercise' }).waitFor();
    const exercises = (await ladder.getByRole('button').allInnerTexts()).filter((t) => !/Add an exercise/.test(t)).length;
    expect(exercises >= 3, `${name}: ${exercises} exercises`);
    await page.getByRole('navigation', { name: 'Concept sections' }).getByRole('link', { name: 'Mastery', exact: true }).click();
    await page.getByRole('heading', { name: 'Evidence', exact: true }).waitFor();
    const evidence = ws.evidence.filter((e) => e.conceptId === c.id).length;
    expect(evidence >= 2, `${name}: ${evidence} evidence records`);
    expect(c.assessment, `${name}: no assessment`);
    note(`${name}: L${c.effectiveLevel}, ${done}/14 stages complete, ${cardRows} cards, ${exercises} exercises, ${evidence} evidence, assessment with ${c.assessment.questions.length} questions`);
  }
});

await criterion(10, 'No technique cites a non-seed source unless it is marked "citation to verify"', async (note) => {
  const seed = new Set(SEED_REFERENCES.map((r) => r.text));
  for (const t of TECHNIQUES) for (const r of t.references) expect(r.status === 'verify' || seed.has(r.text), `${t.name}: unmarked non-seed reference "${r.text.slice(0, 60)}"`);
  await page.goto(`${BASE}/science`);
  await page.locator('article details').first().waitFor();
  for (const d of await page.locator('article details').all()) await d.locator('summary').click();
  const items = await page.locator('article details li').all();
  let seedCount = 0;
  let verifyCount = 0;
  for (const li of items) {
    const marked = (await li.locator('.chip', { hasText: 'citation to verify' }).count()) > 0;
    const text = (await li.innerText()).replace(/\s*citation to verify$/, '').trim();
    if (marked) verifyCount++;
    else {
      expect(seed.has(text), `unmarked reference on screen: "${text.slice(0, 80)}"`);
      seedCount++;
    }
  }
  expect(items.length > 0, 'no references rendered');
  note(`${items.length} references across ${TECHNIQUES.length} techniques: ${seedCount} seed citations, ${verifyCount} marked "citation to verify"`);
});

await criterion(11, 'At 390px, Today, Review and the Workspace are fully usable', async (note) => {
  await resetToDemo(page);
  const mob = await openContext(browser, true);
  current = mob.page;
  const m = mob.page;
  await signIn(m, false);
  // Today: change the budget, start a session.
  expect((await horizontalOverflow(m)) <= 0, 'Today scrolls sideways');
  await m.getByRole('group', { name: 'Time available' }).getByRole('button', { name: '30 min' }).click();
  expect((await m.getByRole('group', { name: 'Time available' }).getByRole('button', { name: '30 min' }).getAttribute('aria-pressed')) === 'true', 'budget did not change');
  await m.getByRole('button', { name: 'Start session' }).click();
  await m.getByText('Session started').waitFor();
  await m.screenshot({ path: `${OUT}/11-today-390.png`, fullPage: false });
  // Review: reveal and rate through the bottom tab bar's Review tab.
  await m.getByRole('navigation', { name: 'Quick' }).getByRole('link', { name: /Review/ }).click();
  await m.getByRole('heading', { name: 'Review', level: 1 }).waitFor();
  expect((await horizontalOverflow(m)) <= 0, 'Review scrolls sideways');
  const before = (await m.locator('.flash-front').innerText()).trim();
  await revealCard(m);
  const ratings = m.getByRole('group', { name: 'How well did you recall it?' });
  const box = await ratings.boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 390, 'rating buttons do not fit the screen');
  await ratings.getByRole('button', { name: /Good/ }).click();
  await m.waitForFunction((b) => document.querySelector('.flash-front')?.textContent?.trim() !== b, before);
  await m.screenshot({ path: `${OUT}/11-review-390.png`, fullPage: false });
  // Workspace: switch stage, tick an activity, reach the exit criteria.
  await m.getByRole('navigation', { name: 'Quick' }).getByRole('link', { name: 'Concepts' }).click();
  await m.getByRole('link', { name: 'HTTP', exact: true }).click();
  await m.getByRole('heading', { name: 'HTTP', level: 1 }).waitFor();
  expect((await horizontalOverflow(m)) <= 0, 'Workspace scrolls sideways');
  const stepper = m.getByRole('navigation', { name: 'Lifecycle stages' });
  await stepper.getByRole('link').nth(7).click();
  await m.getByRole('heading', { name: /07\s*Guided Experimentation/ }).waitFor();
  await stepper.getByRole('link').nth(6).click();
  await m.getByRole('heading', { name: /06\s*Authoritative Study/ }).waitFor();
  // The checklist saves to the server, then re-renders: click, then wait for the stored state.
  const activity = m.locator('input[type=checkbox]:not(:checked)').first();
  await activity.click();
  await m.waitForFunction(() => document.querySelectorAll('input[type=checkbox]:checked').length >= 2);
  await m.getByText('Exit criteria').scrollIntoViewIfNeeded();
  await m.getByRole('button', { name: 'Complete stage' }).waitFor();
  await m.screenshot({ path: `${OUT}/11-workspace-390.png`, fullPage: false });
  await mob.ctx.close();
  current = page;
  note('no sideways scrolling; budget, session start, reveal and rating, stage switch, activity checkbox all operable at 390×844');
});

await browser.close();

// ---------- summary ----------
const passed = results.filter((r) => r.ok).length;
console.log(`\n${passed}/${results.length} acceptance criteria passed.`);
if (pageErrors.length) console.log(`Page errors:\n  ${pageErrors.join('\n  ')}`);
process.exit(passed === results.length && pageErrors.length === 0 ? 0 : 1);
