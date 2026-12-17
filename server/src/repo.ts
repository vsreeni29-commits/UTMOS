/**
 * Workspace repository: reads and writes a user's workspace. Every write derives the typed
 * columns from the entity document, so the relational columns and `doc` always agree.
 */
import type {
  Attempt,
  Card,
  CollectionKey,
  Concept,
  Delta,
  Evidence,
  JournalEntry,
  OrchestrationRow,
  PromptTemplate,
  ReviewLog,
  Session,
  Settings,
  Task,
  Tool,
  WebhookEvent,
  Workspace,
} from '@utmos/shared';
import type { Queryable } from './db/index';

type Cols = Record<string, unknown>;

interface TableSpec<T> {
  table: string;
  cols: (e: T) => Cols;
}

const iso = (s: string | null | undefined) => (s ? new Date(s).toISOString() : null);

export const TABLES = {
  concepts: {
    table: 'concepts',
    cols: (c: Concept) => ({
      name: c.name,
      domain: c.domain,
      parent_id: c.parentId,
      target_level: c.targetLevel,
      effective_level: c.effectiveLevel,
      importance: c.importance,
      time_invested: Math.round(c.timeInvested || 0),
      created_at: iso(c.createdAt),
    }),
  } satisfies TableSpec<Concept>,
  evidence: {
    table: 'evidence',
    cols: (e: Evidence) => ({
      concept_id: e.conceptId,
      level: e.level,
      type: e.type,
      artifact_ref: e.artifactRef,
      score: e.score,
      hint_max: e.hintMax,
      ai_assisted: e.aiAssisted,
      confidence_before: e.confidenceBefore,
      date: iso(e.date),
    }),
  } satisfies TableSpec<Evidence>,
  cards: {
    table: 'cards',
    cols: (c: Card) => ({
      concept_id: c.conceptId,
      type: c.type,
      importance: c.importance,
      due: iso(c.fsrs.due),
      state: c.fsrs.state,
      suspended: Boolean(c.suspended),
    }),
  } satisfies TableSpec<Card>,
  reviewLogs: {
    table: 'review_logs',
    cols: (l: ReviewLog) => ({ card_id: l.cardId, concept_id: l.conceptId, rating: l.rating, reviewed_at: iso(l.reviewedAt) }),
  } satisfies TableSpec<ReviewLog>,
  sessions: {
    table: 'study_sessions',
    cols: (s: Session) => ({ date: iso(s.date), budget_min: s.budgetMin, mode: s.mode }),
  } satisfies TableSpec<Session>,
  journal: {
    table: 'journal_entries',
    cols: (j: JournalEntry) => ({ template: j.template, concept_id: j.conceptId, date: iso(j.date) }),
  } satisfies TableSpec<JournalEntry>,
  attempts: {
    table: 'attempts',
    cols: (a: Attempt) => ({
      concept_id: a.conceptId,
      exercise_id: a.exerciseId,
      rung: a.rung,
      hint_max: a.hintMax,
      ai_assisted: a.aiAssisted,
      passed: a.passed,
      date: iso(a.date),
    }),
  } satisfies TableSpec<Attempt>,
  tasks: {
    table: 'tasks',
    cols: (t: Task) => ({ concept_id: t.conceptId, kind: t.kind, due: iso(t.due), done_at: iso(t.doneAt) }),
  } satisfies TableSpec<Task>,
  prompts: {
    table: 'prompt_templates',
    cols: (p: PromptTemplate) => ({ stage: p.stage }),
  } satisfies TableSpec<PromptTemplate>,
  tools: { table: 'tools', cols: (_t: Tool) => ({}) } satisfies TableSpec<Tool>,
  webhookEvents: {
    table: 'webhook_events',
    cols: (w: WebhookEvent) => ({ received_at: iso(w.receivedAt), status: w.status }),
  } satisfies TableSpec<WebhookEvent>,
};

type EntityKey = keyof typeof TABLES;

/** Order in which collections are written, so foreign keys are always satisfied. */
const WRITE_ORDER: EntityKey[] = ['concepts', 'evidence', 'cards', 'reviewLogs', 'sessions', 'journal', 'attempts', 'tasks', 'prompts', 'tools', 'webhookEvents'];

async function upsert<T extends { id: string }>(tx: Queryable, userId: string, key: EntityKey, items: T[]): Promise<void> {
  const spec = TABLES[key] as unknown as TableSpec<T>;
  for (const item of items) {
    const cols = spec.cols(item);
    const names = Object.keys(cols);
    const values = Object.values(cols);
    const colList = ['user_id', 'id', ...names, 'doc'];
    const params = [userId, item.id, ...values, JSON.stringify(item)];
    const placeholders = colList.map((_, i) => (i === colList.length - 1 ? `$${i + 1}::jsonb` : `$${i + 1}`));
    const updates = [...names, 'doc'].map((n) => `${n} = excluded.${n}`).join(', ');
    await tx.query(
      `insert into ${spec.table} (${colList.join(', ')}) values (${placeholders.join(', ')})
       on conflict (user_id, id) do update set ${updates}`,
      params,
    );
  }
}

async function readDocs<T>(q: Queryable, table: string, userId: string): Promise<T[]> {
  const { rows } = await q.query<{ doc: T | string }>(`select doc from ${table} where user_id = $1 order by seq`, [userId]);
  return rows.map((r) => (typeof r.doc === 'string' ? (JSON.parse(r.doc) as T) : r.doc));
}

export async function loadSettings(q: Queryable, userId: string): Promise<Settings> {
  const { rows } = await q.query<{ doc: Settings | string }>('select doc from user_settings where user_id = $1', [userId]);
  if (!rows[0]) throw new Error('Workspace not initialised for this user.');
  const d = rows[0].doc;
  return typeof d === 'string' ? (JSON.parse(d) as Settings) : d;
}

export async function saveSettings(q: Queryable, userId: string, s: Settings): Promise<void> {
  await q.query(
    `insert into user_settings (user_id, webhook_token, doc, updated_at) values ($1, $2, $3::jsonb, now())
     on conflict (user_id) do update set webhook_token = excluded.webhook_token, doc = excluded.doc, updated_at = now()`,
    [userId, s.webhookToken ?? null, JSON.stringify(s)],
  );
}

export async function loadWorkspace(q: Queryable, userId: string): Promise<Workspace> {
  const settings = await loadSettings(q, userId);
  // Sequential on purpose: inside a transaction all queries share one connection.
  const concepts = await readDocs<Concept>(q, 'concepts', userId);
  const evidence = await readDocs<Evidence>(q, 'evidence', userId);
  const cards = await readDocs<Card>(q, 'cards', userId);
  const reviewLogs = await readDocs<ReviewLog>(q, 'review_logs', userId);
  const sessions = await readDocs<Session>(q, 'study_sessions', userId);
  const journal = await readDocs<JournalEntry>(q, 'journal_entries', userId);
  const attempts = await readDocs<Attempt>(q, 'attempts', userId);
  const tasks = await readDocs<Task>(q, 'tasks', userId);
  const prompts = await readDocs<PromptTemplate>(q, 'prompt_templates', userId);
  const tools = await readDocs<Tool>(q, 'tools', userId);
  const webhookEvents = await readDocs<WebhookEvent>(q, 'webhook_events', userId);
  const { rows: orch } = await q.query<{ doc: OrchestrationRow | string }>('select doc from orchestration where user_id = $1 order by stage', [userId]);
  const orchestration = orch.map((r) => (typeof r.doc === 'string' ? (JSON.parse(r.doc) as OrchestrationRow) : r.doc));
  return {
    format: 'utmos-workspace',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    concepts,
    evidence,
    cards,
    reviewLogs,
    sessions,
    journal,
    attempts,
    tasks,
    prompts,
    tools,
    orchestration,
    webhookEvents,
  };
}

async function saveOrchestration(tx: Queryable, userId: string, rows: OrchestrationRow[]): Promise<void> {
  for (const r of rows) {
    await tx.query(
      `insert into orchestration (user_id, stage, doc) values ($1, $2, $3::jsonb)
       on conflict (user_id, stage) do update set doc = excluded.doc`,
      [userId, r.stage, JSON.stringify(r)],
    );
  }
}

const REMOVE_ORDER: CollectionKey[] = ['reviewLogs', 'attempts', 'evidence', 'tasks', 'cards', 'journal', 'sessions', 'prompts', 'tools', 'concepts'];

/** Persist a delta. Upserts run parents-first; removals run children-first. */
export async function saveDelta(tx: Queryable, userId: string, delta: Delta): Promise<void> {
  if (delta.settings) await saveSettings(tx, userId, delta.settings);
  for (const key of WRITE_ORDER) {
    const items = (delta as Record<string, unknown>)[key] as { id: string }[] | undefined;
    if (items?.length) await upsert(tx, userId, key, items);
  }
  if (delta.orchestration?.length) await saveOrchestration(tx, userId, delta.orchestration);
  if (delta.removed) {
    for (const key of REMOVE_ORDER) {
      const ids = delta.removed[key];
      if (!ids?.length) continue;
      const table = TABLES[key as EntityKey].table;
      await tx.query(`delete from ${table} where user_id = $1 and id = any($2::text[])`, [userId, ids]);
    }
  }
}

/** Delete everything the user owns except the account itself. */
export async function clearWorkspace(tx: Queryable, userId: string): Promise<void> {
  for (const t of ['review_logs', 'attempts', 'evidence', 'tasks', 'cards', 'journal_entries', 'study_sessions', 'prompt_templates', 'tools', 'orchestration', 'webhook_events', 'concepts', 'user_settings']) {
    await tx.query(`delete from ${t} where user_id = $1`, [userId]);
  }
}

/** Replace the whole workspace (reset, import, seeding). */
export async function replaceWorkspace(tx: Queryable, userId: string, ws: Workspace): Promise<void> {
  await clearWorkspace(tx, userId);
  // Concepts may reference parents that appear later in the array; parent_id has no FK, so order is free.
  await saveDelta(tx, userId, {
    settings: ws.settings,
    concepts: ws.concepts,
    evidence: ws.evidence,
    cards: ws.cards,
    reviewLogs: ws.reviewLogs,
    sessions: ws.sessions,
    journal: ws.journal,
    attempts: ws.attempts,
    tasks: ws.tasks,
    prompts: ws.prompts,
    tools: ws.tools,
    orchestration: ws.orchestration,
  });
  if (ws.webhookEvents?.length) await upsert(tx, userId, 'webhookEvents', ws.webhookEvents);
}

export async function appendWebhookEvent(q: Queryable, userId: string, ev: WebhookEvent): Promise<void> {
  await upsert(q, userId, 'webhookEvents', [ev]);
}
