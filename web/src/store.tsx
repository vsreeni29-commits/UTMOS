/**
 * Client state: the whole workspace is loaded once and kept in sync by applying the `delta`
 * every mutating endpoint returns. Derived views (plans, queues, dashboards) are computed here
 * with the same shared engines the server uses, so what you see is what the server enforces.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { nowFrom, type CollectionKey, type Delta, type OrchestrationRow, type Workspace } from '@utmos/shared';
import { ApiError, api } from './api';

export interface AiStatus {
  enabled: boolean;
  reason: string;
  model: string | null;
}

interface Store {
  ws: Workspace;
  ai: AiStatus;
  now: Date;
  apply: (d: Delta) => void;
  replace: (ws: Workspace) => void;
  reload: () => Promise<void>;
  /** Run a mutation: applies its delta, optionally toasts, rethrows errors for inline display. */
  act: <T extends { delta?: Delta }>(p: Promise<T>, success?: string) => Promise<T>;
  toast: (msg: string, kind?: ToastKind) => void;
}

type ToastKind = 'info' | 'error';
interface Toast {
  id: number;
  msg: string;
  kind: ToastKind;
}

const Ctx = createContext<Store | null>(null);

const KEYS: CollectionKey[] = ['concepts', 'evidence', 'cards', 'reviewLogs', 'sessions', 'journal', 'attempts', 'tasks', 'prompts', 'tools'];

export function applyDelta(ws: Workspace, d: Delta): Workspace {
  const next: Workspace = { ...ws };
  for (const k of KEYS) {
    const items = d[k] as { id: string }[] | undefined;
    if (!items?.length) continue;
    const list = [...(next[k] as { id: string }[])];
    for (const item of items) {
      const i = list.findIndex((x) => x.id === item.id);
      if (i >= 0) list[i] = item;
      else list.push(item);
    }
    (next as unknown as Record<string, unknown>)[k] = list;
  }
  if (d.orchestration?.length) {
    const rows: OrchestrationRow[] = [...next.orchestration];
    for (const r of d.orchestration) {
      const i = rows.findIndex((x) => x.stage === r.stage);
      if (i >= 0) rows[i] = r;
      else rows.push(r);
    }
    next.orchestration = rows.sort((a, b) => a.stage - b.stage);
  }
  if (d.settings) next.settings = d.settings;
  if (d.removed) {
    for (const k of KEYS) {
      const ids = d.removed[k];
      if (!ids?.length) continue;
      const drop = new Set(ids);
      (next as unknown as Record<string, unknown>)[k] = (next[k] as { id: string }[]).filter((x) => !drop.has(x.id));
    }
  }
  return next;
}

export function WorkspaceProvider({ initial, ai, children }: { initial: Workspace; ai: AiStatus; children: ReactNode }) {
  const [ws, setWs] = useState(initial);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [tick, setTick] = useState(0);
  const seq = useRef(0);

  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 60_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const theme = ws.settings.theme;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
  }, [ws.settings.theme]);

  const toast = useCallback((msg: string, kind: ToastKind = 'info') => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-3), { id, msg, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 7000 : 3500);
  }, []);

  const apply = useCallback((d: Delta) => setWs((w) => applyDelta(w, d)), []);
  const replace = useCallback((w: Workspace) => setWs(w), []);
  const reload = useCallback(async () => {
    const r = await api.get<{ workspace: Workspace }>('/workspace');
    setWs(r.workspace);
  }, []);
  const act = useCallback(
    async <T extends { delta?: Delta }>(p: Promise<T>, success?: string) => {
      const r = await p;
      if (r.delta) apply(r.delta);
      if (success) toast(success);
      return r;
    },
    [apply, toast],
  );

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const now = useMemo(() => nowFrom(ws.settings), [ws.settings.clockOffsetDays, tick, ws]);

  const value = useMemo(() => ({ ws, ai, now, apply, replace, reload, act, toast }), [ws, ai, now, apply, replace, reload, act, toast]);
  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.kind}`}>
            {t.msg}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore outside provider');
  return s;
}

/** Inline error state for forms and actions: shows the server's explanation and reasons. */
export function useAction() {
  const [error, setError] = useState<ApiError | Error | null>(null);
  const [pending, setPending] = useState(false);
  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T | undefined> => {
    setPending(true);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError(e as Error);
      return undefined;
    } finally {
      setPending(false);
    }
  }, []);
  return { run, error, pending, clear: () => setError(null) };
}
