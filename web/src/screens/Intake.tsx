import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CONCEPT_TYPE_LABEL, LEVELS, stageDef, type ConceptType, type IntendedUse } from '@utmos/shared';
import { api } from '../api';
import { useAction, useStore } from '../store';
import { ErrorBox, Field } from '../components/ui';
import { DiagnosticPanel } from './concept/DiagnosticPanel';
import { MapPanel } from './concept/MapPanel';

const FAMILIARITY = ['Never heard of it', 'Heard of it', 'Used it a little', 'Use it regularly', 'Could teach it'];
const USES: { value: IntendedUse; label: string }[] = [
  { value: 'production', label: 'Production work' },
  { value: 'interview', label: 'Interviews' },
  { value: 'architecture', label: 'Architecture decisions' },
  { value: 'curiosity', label: 'Curiosity' },
];

export function IntakeScreen() {
  const { ws, act } = useStore();
  const [params, setParams] = useSearchParams();
  const id = params.get('id');
  const concept = id ? ws.concepts.find((c) => c.id === id) : null;
  const [form, setForm] = useState({
    name: '',
    domain: '',
    conceptType: 'general' as ConceptType,
    familiarity: 1,
    intendedUse: 'production' as IntendedUse,
    targetLevel: 4,
    importance: 3,
    objective: '',
    parentId: '',
  });
  const create = useAction();
  const domains = [...new Set(ws.concepts.map((c) => c.domain))].sort();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void create.run(async () => {
      const r = await act(
        api.post<{ id: string }>('/concepts', {
          ...form,
          domain: form.domain || 'General',
          objective: form.objective || undefined,
          parentId: form.parentId || null,
        }),
        'Concept added',
      );
      setParams({ id: r.id });
    });
  };

  return (
    <div className="page stack-lg" style={{ maxWidth: 900 }}>
      <div className="page-head">
        <div>
          <h1>Add a concept</h1>
          <p>Three steps: describe it, take a short diagnostic to find your starting depth, then decompose it into a dependency-aware map.</p>
        </div>
      </div>
      <ol className="plain row" aria-label="Progress" style={{ gap: 16 }}>
        {['Describe', 'Diagnose', 'Decompose'].map((s, i) => {
          const step = !concept ? 0 : !concept.diagnostic ? 1 : 2;
          return (
            <li key={s} className={i === step ? 'chip info' : i < step ? 'chip good' : 'chip'} aria-current={i === step ? 'step' : undefined}>
              <span className="mono">{i + 1}</span> {s}
            </li>
          );
        })}
      </ol>

      {!concept && (
        <form className="sheet stack" onSubmit={submit}>
          <div className="cols-2">
            <Field label="Concept name">
              <input type="text" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. TCP handshake" autoFocus />
            </Field>
            <Field label="Domain">
              <input type="text" list="domains" value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} placeholder="e.g. Networking" />
              <datalist id="domains">
                {domains.map((d) => (
                  <option key={d} value={d} />
                ))}
              </datalist>
            </Field>
            <Field label="What kind of concept is it?" hint="Used to filter the coverage checklist.">
              <select value={form.conceptType} onChange={(e) => setForm({ ...form, conceptType: e.target.value as ConceptType })}>
                {(Object.keys(CONCEPT_TYPE_LABEL) as ConceptType[]).map((t) => (
                  <option key={t} value={t}>
                    {CONCEPT_TYPE_LABEL[t]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="How familiar are you?">
              <select value={form.familiarity} onChange={(e) => setForm({ ...form, familiarity: Number(e.target.value) })}>
                {FAMILIARITY.map((f, i) => (
                  <option key={f} value={i}>
                    {f}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="What is it for?">
              <select value={form.intendedUse} onChange={(e) => setForm({ ...form, intendedUse: e.target.value as IntendedUse })}>
                {USES.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Target level" hint={LEVELS[form.targetLevel].evidence}>
              <select value={form.targetLevel} onChange={(e) => setForm({ ...form, targetLevel: Number(e.target.value) })}>
                {LEVELS.slice(1).map((l) => (
                  <option key={l.level} value={l.level}>
                    L{l.level} {l.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Importance" hint="Weights review priority and the recovery plan.">
              <select value={form.importance} onChange={(e) => setForm({ ...form, importance: Number(e.target.value) })}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n} {n === 5 ? '(critical)' : n === 1 ? '(nice to have)' : ''}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Part of another concept (optional)">
              <select value={form.parentId} onChange={(e) => setForm({ ...form, parentId: e.target.value })}>
                <option value="">None</option>
                {ws.concepts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label="Objective (optional)" hint="One sentence: what you will be able to do.">
            <input type="text" value={form.objective} onChange={(e) => setForm({ ...form, objective: e.target.value })} />
          </Field>
          <ErrorBox error={create.error} />
          <div>
            <button type="submit" className="btn primary" disabled={!form.name.trim() || create.pending}>
              Add and diagnose
            </button>
          </div>
        </form>
      )}

      {concept && (
        <>
          <section className="sheet stack" aria-labelledby="diag-h">
            <h2 id="diag-h">Diagnostic: {concept.name}</h2>
            <DiagnosticPanel concept={concept} />
          </section>
          {concept.diagnostic && (
            <section className="sheet stack" aria-labelledby="dec-h">
              <h2 id="dec-h">Decompose</h2>
              <MapPanel concept={concept} />
            </section>
          )}
          <div className="row">
            <Link className="btn primary" to={`/concepts/${concept.id}${concept.diagnostic ? `?stage=${concept.diagnostic.startStage}` : ''}`}>
              {concept.diagnostic ? `Open the workspace at stage ${String(concept.diagnostic.startStage).padStart(2, '0')} (${stageDef(concept.diagnostic.startStage).name})` : 'Open the workspace'}
            </Link>
            <Link className="btn quiet" to="/concepts/new" onClick={() => setParams({})}>
              Add another concept
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
