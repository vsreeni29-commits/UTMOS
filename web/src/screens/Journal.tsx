import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { JOURNAL_TEMPLATES, journalToMarkdown, safeFileName, templateById, type JournalEntry, type JournalTemplateId } from '@utmos/shared';
import { api } from '../api';
import { useAction, useStore } from '../store';
import { ConfirmButton, Empty, ErrorBox, Field, fmtDate } from '../components/ui';

function saveText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function JournalScreen() {
  const { ws } = useStore();
  const [params, setParams] = useSearchParams();
  const tpl = (params.get('template') as JournalTemplateId) || null;
  const [editing, setEditing] = useState<JournalEntry | null>(null);
  const [filter, setFilter] = useState<JournalTemplateId | ''>('');
  const entries = useMemo(
    () => [...ws.journal].filter((e) => !filter || e.template === filter).sort((a, b) => b.date.localeCompare(a.date)),
    [ws.journal, filter],
  );
  const conceptOf = (id: string | null) => (id ? ws.concepts.find((c) => c.id === id) ?? null : null);

  const exportAll = () =>
    saveText(
      `utmos-journal-${new Date().toISOString().slice(0, 10)}.md`,
      entries.map((e) => journalToMarkdown(e, conceptOf(e.conceptId))).join('\n\n---\n\n'),
    );

  return (
    <div className="page stack-lg">
      <div className="page-head">
        <div>
          <h1>Journal</h1>
          <p>Ten templates for notes, logs and reviews. Every entry exports as Markdown.</p>
        </div>
        {entries.length > 0 && (
          <button type="button" className="btn" onClick={exportAll}>
            Export {filter ? 'these' : 'all'} as Markdown
          </button>
        )}
      </div>

      {(tpl || editing) && (
        <EntryEditor
          key={editing?.id ?? tpl}
          template={editing?.template ?? tpl!}
          entry={editing}
          onDone={() => {
            setEditing(null);
            setParams({});
          }}
        />
      )}

      {!tpl && !editing && (
        <section className="stack" aria-labelledby="tpl-h">
          <h2 id="tpl-h">New entry</h2>
          <div className="cols-3">
            {JOURNAL_TEMPLATES.map((t) => (
              <button key={t.id} type="button" className="sheet tight" style={{ textAlign: 'left', cursor: 'pointer', font: 'inherit', color: 'inherit' }} onClick={() => setParams({ template: t.id })}>
                <strong>{t.name}</strong>
                <div className="small muted">{t.description}</div>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="stack" aria-labelledby="ent-h">
        <div className="row between">
          <h2 id="ent-h">Entries</h2>
          <select aria-label="Filter by template" value={filter} onChange={(e) => setFilter(e.target.value as JournalTemplateId | '')}>
            <option value="">All templates</option>
            {JOURNAL_TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        {entries.length === 0 ? (
          <Empty>No entries yet. A three-minute session log after each session is the easiest habit to start with.</Empty>
        ) : (
          <ul className="plain stack">
            {entries.map((e) => (
              <EntryCard key={e.id} entry={e} onEdit={() => setEditing(e)} onExport={() => saveText(`${safeFileName(`${templateById(e.template).name} ${e.date.slice(0, 10)}`)}.md`, journalToMarkdown(e, conceptOf(e.conceptId)))} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function EntryCard({ entry, onEdit, onExport }: { entry: JournalEntry; onEdit: () => void; onExport: () => void }) {
  const { ws, act } = useStore();
  const t = templateById(entry.template);
  const concept = entry.conceptId ? ws.concepts.find((c) => c.id === entry.conceptId) : null;
  const a = useAction();
  const filled = t.fields.filter((f) => (entry.fields[f.key] ?? '').trim());
  return (
    <li className="sheet stack">
      <div className="row between">
        <span>
          <strong>{t.name}</strong>
          {concept && <span className="muted"> · {concept.name}</span>}
        </span>
        <span className="row" style={{ gap: 4 }}>
          <span className="tiny muted">{fmtDate(entry.date)}</span>
          <button type="button" className="btn quiet small" onClick={onEdit}>
            Edit
          </button>
          <button type="button" className="btn quiet small" onClick={onExport}>
            Markdown
          </button>
          <ConfirmButton confirmLabel="Delete" onConfirm={() => a.run(() => act(api.del(`/journal/${entry.id}`), 'Entry deleted'))}>
            Delete
          </ConfirmButton>
        </span>
      </div>
      <dl className="small" style={{ margin: 0 }}>
        {filled.slice(0, 4).map((f) => (
          <div key={f.key} style={{ marginBottom: 4 }}>
            <dt className="muted">{f.label}</dt>
            <dd style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{entry.fields[f.key]}</dd>
          </div>
        ))}
      </dl>
      <ErrorBox error={a.error} />
    </li>
  );
}

function EntryEditor({ template, entry, onDone }: { template: JournalTemplateId; entry: JournalEntry | null; onDone: () => void }) {
  const { ws, act } = useStore();
  const t = templateById(template);
  const [fields, setFields] = useState<Record<string, string>>(entry?.fields ?? {});
  const [conceptId, setConceptId] = useState<string>(entry?.conceptId ?? '');
  const a = useAction();
  useEffect(() => window.scrollTo({ top: 0 }), []);
  const save = () =>
    a.run(async () => {
      if (entry) await act(api.patch(`/journal/${entry.id}`, { fields, conceptId: conceptId || null }), 'Entry saved');
      else await act(api.post('/journal', { template, fields, conceptId: conceptId || null }), 'Entry saved');
      onDone();
    });
  return (
    <section className="sheet stack" aria-labelledby="ed-h">
      <div className="row between">
        <h2 id="ed-h">{t.name}</h2>
        <span className="small muted">{t.description}</span>
      </div>
      <Field label="Concept (optional)">
        <select value={conceptId} onChange={(e) => setConceptId(e.target.value)}>
          <option value="">None</option>
          {ws.concepts.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </Field>
      {t.fields.map((f) => (
        <Field key={f.key} label={f.label}>
          {f.multiline ? (
            <textarea rows={3} value={fields[f.key] ?? ''} placeholder={f.placeholder} onChange={(e) => setFields({ ...fields, [f.key]: e.target.value })} />
          ) : (
            <input type="text" value={fields[f.key] ?? ''} placeholder={f.placeholder} onChange={(e) => setFields({ ...fields, [f.key]: e.target.value })} />
          )}
        </Field>
      ))}
      <ErrorBox error={a.error} />
      <div className="row">
        <button type="button" className="btn primary" onClick={save} disabled={a.pending}>
          Save entry
        </button>
        <button type="button" className="btn quiet" onClick={onDone}>
          Cancel
        </button>
      </div>
    </section>
  );
}
