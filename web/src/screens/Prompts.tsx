import { useMemo, useState } from 'react';
import { STAGE_IDS, stageDef, type OutputSchemaId, type PromptTemplate } from '@utmos/shared';
import { api } from '../api';
import { useAction, useStore } from '../store';
import { ConfirmButton, ErrorBox, Field } from '../components/ui';
import { PromptBridge } from '../components/PromptBridge';

const SCHEMAS: OutputSchemaId[] = ['decomposition', 'diagnostic', 'flashcards', 'teachback', 'quiz'];

export function PromptsScreen() {
  const { ws, act } = useStore();
  const [q, setQ] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(ws.prompts.find((p) => p.fullyWritten)?.id ?? ws.prompts[0]?.id ?? null);
  const [conceptId, setConceptId] = useState<string>(ws.concepts[0]?.id ?? '');
  const [editing, setEditing] = useState<PromptTemplate | 'new' | null>(null);
  const restore = useAction();

  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return [...ws.prompts]
      .filter((p) => !n || `${p.name} ${p.purpose} ${p.category ?? ''}`.toLowerCase().includes(n))
      .sort((a, b) => (a.stage ?? 99) - (b.stage ?? 99) || a.name.localeCompare(b.name));
  }, [ws.prompts, q]);
  const selected = ws.prompts.find((p) => p.id === selectedId) ?? null;
  const concept = ws.concepts.find((c) => c.id === conceptId) ?? null;

  return (
    <div className="page stack-lg" style={{ maxWidth: 1180 }}>
      <div className="page-head">
        <div>
          <h1>Prompt library</h1>
          <p>
            Each prompt fills its variables from a concept. Copy it into any AI tool (or run it here when the server has AI configured), paste the result back, and verify it before it is used. Prompts for AI-free stages stay locked.
          </p>
        </div>
        <span className="row">
          <button type="button" className="btn" onClick={() => setEditing('new')}>
            Add a prompt
          </button>
          <ConfirmButton className="btn quiet" confirmLabel="Restore built-in prompts" onConfirm={() => restore.run(() => act(api.post('/library/restore', { what: 'prompts' }), 'Built-in prompts restored'))}>
            Restore defaults
          </ConfirmButton>
        </span>
      </div>
      <ErrorBox error={restore.error} />

      {editing ? (
        <PromptEditor
          prompt={editing === 'new' ? null : editing}
          onDone={(id) => {
            setEditing(null);
            if (id) setSelectedId(id);
          }}
        />
      ) : (
        <div className="workspace" style={{ gridTemplateColumns: '280px minmax(0, 1fr)' }}>
          <nav className="stack" aria-label="Prompts">
            <input type="search" placeholder="Search prompts" aria-label="Search prompts" value={q} onChange={(e) => setQ(e.target.value)} />
            <ul className="plain" style={{ maxHeight: 640, overflowY: 'auto' }}>
              {list.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    className={p.id === selectedId ? 'navlink active' : 'navlink'}
                    style={{ width: '100%', border: 0, background: p.id === selectedId ? undefined : 'transparent', textAlign: 'left', cursor: 'pointer', font: 'inherit' }}
                    onClick={() => setSelectedId(p.id)}
                  >
                    <span>
                      <span className="mono tiny muted">{p.stage == null ? '--' : String(p.stage).padStart(2, '0')}</span> {p.name}
                    </span>
                    {p.fullyWritten && <span className="tiny muted">full</span>}
                  </button>
                </li>
              ))}
            </ul>
          </nav>
          {selected ? (
            <section className="sheet stack" aria-label={selected.name}>
              <div className="row between">
                <span className="small muted">
                  {selected.stage == null ? 'Any stage' : `Stage ${String(selected.stage).padStart(2, '0')} · ${stageDef(selected.stage).name}`}
                  {selected.category ? ` · ${selected.category}` : ''}
                  {selected.outputSchema ? ` · returns ${selected.outputSchema} JSON` : ''}
                </span>
                <span className="row">
                  <label className="field" style={{ minWidth: 200 }}>
                    <span>Fill variables from</span>
                    <select value={conceptId} onChange={(e) => setConceptId(e.target.value)}>
                      <option value="">No concept</option>
                      {ws.concepts.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="button" className="btn small" style={{ alignSelf: 'end' }} onClick={() => setEditing(selected)}>
                    Edit
                  </button>
                </span>
              </div>
              <PromptBridge key={`${selected.id}-${conceptId}`} template={selected} concept={concept} />
            </section>
          ) : (
            <div className="empty">Pick a prompt.</div>
          )}
        </div>
      )}
    </div>
  );
}

function PromptEditor({ prompt, onDone }: { prompt: PromptTemplate | null; onDone: (id: string | null) => void }) {
  const { act } = useStore();
  const [f, setF] = useState({
    id: prompt?.id ?? '',
    name: prompt?.name ?? '',
    stage: prompt?.stage ?? null,
    purpose: prompt?.purpose ?? '',
    recommendedTool: prompt?.recommendedTool ?? 'Any capable AI assistant',
    aiRole: prompt?.aiRole ?? 'Tutor',
    inputs: (prompt?.inputs ?? ['concept']).join(', '),
    template: prompt?.template ?? 'You are helping me learn {{concept}}.\n\n',
    expectedOutput: prompt?.expectedOutput ?? '',
    outputSchema: prompt?.outputSchema ?? null,
    verifyBy: prompt?.verifyBy ?? 'Check against the official documentation.',
    nextActivity: prompt?.nextActivity ?? '',
    category: prompt?.category ?? 'Custom',
  });
  const a = useAction();
  const del = useAction();
  const vars = [...new Set([...f.template.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]))];
  const id = prompt?.id ?? (f.id.trim() || f.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
  return (
    <section className="sheet stack" aria-labelledby="pe-h">
      <h2 id="pe-h">{prompt ? `Edit: ${prompt.name}` : 'Add a prompt'}</h2>
      <div className="cols-2">
        <Field label="Name">
          <input type="text" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="Stage">
          <select value={f.stage ?? ''} onChange={(e) => setF({ ...f, stage: e.target.value === '' ? null : (Number(e.target.value) as PromptTemplate['stage']) })}>
            <option value="">Any stage</option>
            {STAGE_IDS.map((s) => (
              <option key={s} value={s}>
                {String(s).padStart(2, '0')} {stageDef(s).name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Recommended tool">
          <input type="text" value={f.recommendedTool} onChange={(e) => setF({ ...f, recommendedTool: e.target.value })} />
        </Field>
        <Field label="AI role">
          <input type="text" value={f.aiRole} onChange={(e) => setF({ ...f, aiRole: e.target.value })} />
        </Field>
        <Field label="Output schema" hint="Pasted results are validated against it before import.">
          <select value={f.outputSchema ?? ''} onChange={(e) => setF({ ...f, outputSchema: (e.target.value || null) as OutputSchemaId | null })}>
            <option value="">Free text</option>
            {SCHEMAS.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="Category">
          <input type="text" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} />
        </Field>
      </div>
      <Field label="Purpose">
        <input type="text" value={f.purpose} onChange={(e) => setF({ ...f, purpose: e.target.value })} />
      </Field>
      <Field label="Template" hint={`Variables use {{name}}. Found: ${vars.join(', ') || 'none'}. Available from a concept: concept, level, targetLevel, prereqs, knownConcepts, weakPrereqs, intendedUse, domain, misconceptions, objective, learnerInput.`}>
        <textarea className="code" rows={12} value={f.template} onChange={(e) => setF({ ...f, template: e.target.value })} />
      </Field>
      <div className="cols-2">
        <Field label="Expected output">
          <input type="text" value={f.expectedOutput} onChange={(e) => setF({ ...f, expectedOutput: e.target.value })} />
        </Field>
        <Field label="Verify by">
          <input type="text" value={f.verifyBy} onChange={(e) => setF({ ...f, verifyBy: e.target.value })} />
        </Field>
        <Field label="Next activity">
          <input type="text" value={f.nextActivity} onChange={(e) => setF({ ...f, nextActivity: e.target.value })} />
        </Field>
      </div>
      <ErrorBox error={a.error} />
      <ErrorBox error={del.error} />
      <div className="row">
        <button
          type="button"
          className="btn primary"
          disabled={!f.name.trim() || !f.template.trim() || !id || a.pending}
          onClick={() =>
            a.run(async () => {
              const { id: _ignored, inputs, ...rest } = f;
              void _ignored;
              await act(api.put(`/prompts/${encodeURIComponent(id)}`, { ...rest, inputs: [...new Set([...inputs.split(',').map((s) => s.trim()).filter(Boolean), ...vars])] }), 'Prompt saved');
              onDone(id);
            })
          }
        >
          Save prompt
        </button>
        <button type="button" className="btn quiet" onClick={() => onDone(null)}>
          Cancel
        </button>
        {prompt && (
          <ConfirmButton confirmLabel="Delete prompt" onConfirm={() => del.run(async () => { await act(api.del(`/prompts/${encodeURIComponent(prompt.id)}`), 'Prompt deleted'); onDone(null); })}>
            Delete
          </ConfirmButton>
        )}
      </div>
    </section>
  );
}
