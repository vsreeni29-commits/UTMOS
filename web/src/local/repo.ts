/**
 * Browser stand-in for server/src/repo.ts (swapped in by vite.config.ts in pages mode).
 * Same functions and the same semantics, over the IndexedDB record in ./store.ts:
 *  - documents are stored as JSON, as Postgres jsonb would store them;
 *  - an upsert keeps an entity's position (the server orders by insertion sequence);
 *  - orchestration rows are ordered by stage.
 */
import type { CollectionKey, Delta, OrchestrationRow, Settings, WebhookEvent, Workspace } from '@utmos/shared';
import type { Tx } from './store';

type Entity = { id: string };
type EntityKey = Exclude<keyof Delta, 'settings' | 'orchestration' | 'removed'>;

const ENTITY_KEYS: EntityKey[] = ['concepts', 'evidence', 'cards', 'reviewLogs', 'sessions', 'journal', 'attempts', 'tasks', 'prompts', 'tools'];

const json = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

function current(tx: Tx): Workspace {
  if (!tx.ws) throw new Error('Workspace not initialised for this user.');
  return tx.ws;
}

function upsertInto<T extends Entity>(list: T[], items: T[]): T[] {
  const index = new Map(list.map((e, i) => [e.id, i]));
  const out = list.slice();
  for (const item of items) {
    const copy = json(item);
    const at = index.get(item.id);
    if (at === undefined) {
      index.set(item.id, out.length);
      out.push(copy);
    } else out[at] = copy;
  }
  return out;
}

export async function loadSettings(tx: Tx, _userId?: string): Promise<Settings> {
  return json(current(tx).settings);
}

export async function saveSettings(tx: Tx, _userId: string, s: Settings): Promise<void> {
  current(tx).settings = json(s);
  tx.dirty = true;
}

export async function loadWorkspace(tx: Tx, _userId?: string): Promise<Workspace> {
  const ws = json(current(tx));
  return {
    ...ws,
    format: 'utmos-workspace',
    version: 1,
    exportedAt: new Date().toISOString(),
    orchestration: [...ws.orchestration].sort((a, b) => a.stage - b.stage),
    webhookEvents: ws.webhookEvents ?? [],
  };
}

export async function saveDelta(tx: Tx, _userId: string, delta: Delta): Promise<void> {
  const ws = current(tx);
  if (delta.settings) ws.settings = json(delta.settings);
  const target = ws as unknown as Record<EntityKey, Entity[]>;
  for (const key of ENTITY_KEYS) {
    const items = delta[key] as Entity[] | undefined;
    if (items?.length) target[key] = upsertInto(target[key] ?? [], items);
  }
  if (delta.orchestration?.length) {
    const byStage = new Map<number, OrchestrationRow>(ws.orchestration.map((r) => [r.stage, r]));
    for (const r of delta.orchestration) byStage.set(r.stage, json(r));
    ws.orchestration = [...byStage.values()].sort((a, b) => a.stage - b.stage);
  }
  if (delta.removed) {
    for (const [key, ids] of Object.entries(delta.removed) as [CollectionKey, string[]][]) {
      if (!ids?.length) continue;
      const drop = new Set(ids);
      const list = (ws as unknown as Record<string, Entity[]>)[key];
      if (list) (ws as unknown as Record<string, Entity[]>)[key] = list.filter((e) => !drop.has(e.id));
    }
  }
  tx.dirty = true;
}

export async function clearWorkspace(tx: Tx, _userId?: string): Promise<void> {
  tx.ws = null;
  tx.dirty = true;
}

export async function replaceWorkspace(tx: Tx, _userId: string, ws: Workspace): Promise<void> {
  const copy = json(ws);
  tx.ws = {
    ...copy,
    format: 'utmos-workspace',
    version: 1,
    orchestration: [...(copy.orchestration ?? [])].sort((a, b) => a.stage - b.stage),
    webhookEvents: copy.webhookEvents ?? [],
  };
  tx.dirty = true;
}

export async function appendWebhookEvent(tx: Tx, _userId: string, ev: WebhookEvent): Promise<void> {
  const ws = current(tx);
  ws.webhookEvents = upsertInto(ws.webhookEvents ?? [], [ev]);
  tx.dirty = true;
}
