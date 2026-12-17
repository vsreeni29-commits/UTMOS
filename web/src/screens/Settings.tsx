import { useRef, useState, type ReactNode } from 'react';
import { MODE_INFO, type Settings, type SessionMode, type Workspace } from '@utmos/shared';
import { ApiError, api, download } from '../api';
import { BROWSER_ONLY } from '../mode';
import { useAction, useStore } from '../store';
import { ConfirmButton, CopyButton, ErrorBox, Field, Segmented, fmtDate } from '../components/ui';

const STRICTNESS: Record<Settings['aiStrictness'], string> = {
  strict: 'AI is locked at Stage 8 (implementation) and Stage 11 (assessment). Recommended.',
  balanced: 'AI is locked at Stage 8 only. Assessment practicals stay AI-free.',
  exploratory: 'AI is available everywhere except Stage 8, but AI-assisted work is tagged and never counts toward Level 4+.',
};

export function SettingsScreen() {
  const { ws, act, ai } = useStore();
  const s = ws.settings;
  const save = useAction();
  const put = (body: Partial<Settings>, msg = 'Saved') => save.run(() => act(api.put('/settings', body), msg));

  return (
    <div className="page stack-lg" style={{ maxWidth: 900 }}>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p>Changes save immediately.</p>
        </div>
      </div>
      <ErrorBox error={save.error} />

      <Section title="Study rhythm">
        <div className="cols-2">
          <Field label={`Daily time budget: ${s.dailyBudgetMin} min`}>
            <input type="range" min={15} max={240} step={15} value={s.dailyBudgetMin} onChange={(e) => put({ dailyBudgetMin: Number(e.target.value) })} />
          </Field>
          <Field label="Preferred session times" hint="HH:MM, separated by commas. Used for the calendar export.">
            <TimesInput value={s.preferredTimes} onSave={(preferredTimes) => put({ preferredTimes })} />
          </Field>
          <Field label="Default session mode">
            <select value={s.defaultMode} onChange={(e) => put({ defaultMode: e.target.value as SessionMode })}>
              {(Object.keys(MODE_INFO) as SessionMode[]).map((m) => (
                <option key={m} value={m}>
                  {MODE_INFO[m].label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Time zone">
            <BlurInput value={s.timezone} onSave={(timezone) => put({ timezone })} />
          </Field>
        </div>
      </Section>

      <Section title="Review scheduler">
        <div className="cols-2">
          <Field label={`Target retention: ${Math.round(s.targetRetention * 100)}%`} hint="Higher means more reviews. Important cards are nudged up, minor ones down.">
            <input type="range" min={0.7} max={0.97} step={0.01} value={s.targetRetention} onChange={(e) => put({ targetRetention: Number(e.target.value) })} />
          </Field>
          <Field label="Algorithm">
            <Segmented
              label="Scheduler"
              value={s.scheduler}
              onChange={(scheduler) => put({ scheduler })}
              options={[
                { value: 'fsrs' as const, label: 'FSRS (default)' },
                { value: 'sm2' as const, label: 'SM-2 fallback' },
              ]}
            />
          </Field>
          <Field label="Maximum reviews a day">
            <BlurInput type="number" value={String(s.maxReviewsPerDay)} onSave={(v) => put({ maxReviewsPerDay: Number(v) })} />
          </Field>
          <Field label="New cards a day">
            <BlurInput type="number" value={String(s.newCardsPerDay)} onSave={(v) => put({ newCardsPerDay: Number(v) })} />
          </Field>
        </div>
      </Section>

      <Section title="AI strictness">
        <Segmented
          label="AI strictness"
          value={s.aiStrictness}
          onChange={(aiStrictness) => put({ aiStrictness }, 'AI strictness updated')}
          options={[
            { value: 'strict' as const, label: 'Strict' },
            { value: 'balanced' as const, label: 'Balanced' },
            { value: 'exploratory' as const, label: 'Exploratory' },
          ]}
        />
        <p className="small muted">{STRICTNESS[s.aiStrictness]}</p>
        <div className="callout small">
          <strong>Run here:</strong>{' '}
          {ai.enabled ? `on: prompts can run on this server${ai.model ? ` (${ai.model})` : ''}.` : `off, because ${ai.reason}`}
        </div>
      </Section>

      <Section title="Appearance">
        <Segmented
          label="Theme"
          value={s.theme}
          onChange={(theme) => put({ theme })}
          options={[
            { value: 'system' as const, label: 'System' },
            { value: 'light' as const, label: 'Light' },
            { value: 'dark' as const, label: 'Dark' },
          ]}
        />
      </Section>

      <Section title="Simulated clock">
        <p className="small muted measure">
          Move the app’s clock forward to see what happens after a break: due reviews, the recovery plan and delayed checks. Nothing you record is backdated; set it back to 0 when done.
        </p>
        <div className="row">
          <span className="mono">Offset: {s.clockOffsetDays > 0 ? '+' : ''}{s.clockOffsetDays} days</span>
          <button type="button" className="btn small" onClick={() => put({ clockOffsetDays: s.clockOffsetDays + 1 }, 'Clock +1 day')}>
            +1 day
          </button>
          <button type="button" className="btn small" onClick={() => put({ clockOffsetDays: s.clockOffsetDays + 10 }, 'Clock +10 days')}>
            +10 days
          </button>
          <button type="button" className="btn small" onClick={() => put({ clockOffsetDays: s.clockOffsetDays + 30 }, 'Clock +30 days')}>
            +30 days
          </button>
          <button type="button" className="btn small quiet" disabled={s.clockOffsetDays === 0} onClick={() => put({ clockOffsetDays: 0 }, 'Clock reset')}>
            Reset to today
          </button>
        </div>
      </Section>

      <DataSection />
      {BROWSER_ONLY ? <BrowserOnlyAutomation /> : <WebhookSection />}
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = `s-${title.toLowerCase().replace(/[^a-z]+/g, '-')}`;
  return (
    <section className="sheet stack" aria-labelledby={id}>
      <h2 id={id} style={{ fontSize: 19 }}>
        {title}
      </h2>
      {children}
    </section>
  );
}

function BlurInput({ value, onSave, type = 'text' }: { value: string; onSave: (v: string) => void; type?: string }) {
  const [v, setV] = useState(value);
  return <input type={type} value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v !== value && onSave(v)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />;
}

function TimesInput({ value, onSave }: { value: string[]; onSave: (v: string[]) => void }) {
  return <BlurInput value={value.join(', ')} onSave={(v) => onSave(v.split(',').map((x) => x.trim()).filter(Boolean))} />;
}

function DataSection() {
  const { replace, toast } = useStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const imp = useAction();
  const reset = useAction();

  const onFile = (file: File) =>
    imp.run(async () => {
      let data: unknown;
      try {
        data = JSON.parse(await file.text());
      } catch {
        throw new ApiError(400, 'That file is not valid JSON. Nothing was changed.');
      }
      const r = await api.post<{ workspace: Workspace }>('/import', { workspace: data });
      replace(r.workspace);
      toast('Workspace imported');
    });

  return (
    <Section title="Your data">
      <div className="stack">
        <h3>Backup</h3>
        {BROWSER_ONLY && (
          <p className="small">
            Your notebook is stored only in this browser on this device. Clearing this site’s data in the browser deletes it, so export a copy now and then. Importing that file in another browser moves your notebook there.
          </p>
        )}
        <p className="small muted">The JSON export holds everything: concepts, evidence, cards, reviews, sessions, journal and settings. Importing it replaces the current workspace exactly.</p>
        <div className="row">
          <button type="button" className="btn primary" onClick={() => download('/export')}>
            Export JSON
          </button>
          <button type="button" className="btn" onClick={() => fileRef.current?.click()} disabled={imp.pending}>
            Import JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            aria-label="Workspace JSON file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void onFile(f);
              e.target.value = '';
            }}
          />
        </div>
        <ErrorBox error={imp.error} />
      </div>
      <div className="stack">
        <h3>Other formats</h3>
        <div className="row">
          <button type="button" className="btn small" onClick={() => download('/export/anki.csv')}>
            Anki cards (CSV)
          </button>
          <button type="button" className="btn small" onClick={() => download('/export/calendar.ics')}>
            Study calendar (.ics)
          </button>
          <button type="button" className="btn small" onClick={() => download('/export/obsidian.zip')}>
            Obsidian vault (.zip)
          </button>
        </div>
        <p className="tiny muted">The vault links concepts with [[wikilinks]]. The calendar covers the next 14 days of sessions and due delayed checks.</p>
      </div>
      <div className="stack">
        <h3>Reset</h3>
        <p className="small muted">Deletes every concept, card, review and journal entry. Export first if you might want them back.</p>
        <div className="row">
          <ConfirmButton
            confirmLabel="Erase and start empty"
            onConfirm={() =>
              reset.run(async () => {
                const r = await api.post<{ workspace: Workspace }>('/reset', { withDemo: false });
                replace(r.workspace);
                toast('Workspace reset');
              })
            }
          >
            Reset to empty
          </ConfirmButton>
          <ConfirmButton
            className="btn small"
            confirmLabel="Erase and load the demo"
            onConfirm={() =>
              reset.run(async () => {
                const r = await api.post<{ workspace: Workspace }>('/reset', { withDemo: true });
                replace(r.workspace);
                toast('Demo workspace loaded');
              })
            }
          >
            Reset to the demo
          </ConfirmButton>
        </div>
        <ErrorBox error={reset.error} />
      </div>
    </Section>
  );
}

function BrowserOnlyAutomation() {
  return (
    <Section title="Automation webhook">
      <p className="small muted measure">
        The webhook for n8n, Make or Zapier needs the server version of UTMOS, because a browser cannot receive requests from other services. The calendar and Anki exports above work here.
      </p>
    </Section>
  );
}

function WebhookSection() {
  const { ws, act } = useStore();
  const a = useAction();
  const token = ws.settings.webhookToken;
  const url = token ? `${location.origin}/api/hooks/${token}` : '';
  const example = `curl -X POST ${url || '<your webhook URL>'} \\\n  -H 'Content-Type: application/json' \\\n  -d '{"type":"session-log","title":"Morning session","text":"Reviewed 20 cards, finished stage 07"}'`;
  const events = [...ws.webhookEvents].reverse().slice(0, 8);
  return (
    <Section title="Automation webhook">
      <p className="small muted measure">
        For n8n, Make or Zapier: POST a session log or note to this address and it lands in your journal. Webhooks never create evidence and never change levels. Treat the address like a password.
      </p>
      {token ? (
        <div className="stack">
          <div className="row" style={{ flexWrap: 'nowrap' }}>
            <input type="text" readOnly value={url} aria-label="Webhook URL" className="mono" style={{ flex: 1 }} />
            <CopyButton text={url} />
          </div>
          <pre className="small">{example}</pre>
          <div className="row">
            <button type="button" className="btn small" onClick={() => a.run(() => act(api.post('/settings/webhook-token', { enabled: true }), 'New address created; the old one stops working'))}>
              Replace address
            </button>
            <ConfirmButton confirmLabel="Turn off webhook" onConfirm={() => a.run(() => act(api.post('/settings/webhook-token', { enabled: false }), 'Webhook turned off'))}>
              Turn off
            </ConfirmButton>
          </div>
        </div>
      ) : (
        <div>
          <button type="button" className="btn" onClick={() => a.run(() => act(api.post('/settings/webhook-token', { enabled: true }), 'Webhook turned on'))}>
            Turn on webhook
          </button>
        </div>
      )}
      <ErrorBox error={a.error} />
      {events.length > 0 && (
        <details>
          <summary className="small">Recent deliveries ({events.length})</summary>
          <ul className="plain stack small" style={{ marginTop: 6 }}>
            {events.map((e) => (
              <li key={e.id}>
                <span className={e.status === 'rejected' ? 'chip bad' : 'chip'}>{e.status}</span> {fmtDate(e.receivedAt)} {e.note && <span className="muted">· {e.note}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  );
}
