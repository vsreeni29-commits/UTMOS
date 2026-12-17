import { useMemo, useState } from 'react';
import { STAGE_IDS, aiPolicy, stageDef, type AiAllowed, type OrchestrationRow } from '@utmos/shared';
import { api } from '../api';
import { useAction, useStore } from '../store';
import { ConfirmButton, ErrorBox } from '../components/ui';

const ALLOWED: AiAllowed[] = ['yes', 'verify', 'hints-only', 'limited', 'after-attempt', 'practical-no', 'generation-only', 'no'];

export function ToolboxScreen() {
  const { ws, act } = useStore();
  const [stage, setStage] = useState<string>('');
  const [interactivity, setInteractivity] = useState('');
  const [q, setQ] = useState('');
  const a = useAction();
  const tools = useMemo(() => {
    const n = q.trim().toLowerCase();
    return ws.tools.filter(
      (t) =>
        (!stage || t.bestStages.includes(Number(stage) as never)) &&
        (!interactivity || t.interactivity === interactivity) &&
        (!n || `${t.name} ${t.purpose} ${t.alternatives.join(' ')}`.toLowerCase().includes(n)),
    );
  }, [ws.tools, stage, interactivity, q]);

  return (
    <div className="page stack-lg" style={{ maxWidth: 1180 }}>
      <div className="page-head">
        <div>
          <h1>Toolbox</h1>
          <p>Use the fewest tools that do the job. Prices, free tiers and features change often: each card says what to verify against the vendor’s current page.</p>
        </div>
      </div>

      <section className="stack" aria-labelledby="orch-h">
        <div className="row between">
          <h2 id="orch-h">Which tool, and what AI may do, at each stage</h2>
          <ConfirmButton className="btn quiet small" confirmLabel="Restore defaults" onConfirm={() => a.run(() => act(api.post('/library/restore', { what: 'orchestration' }), 'Stage table restored'))}>
            Restore defaults
          </ConfirmButton>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Stage</th>
                <th>Primary tool</th>
                <th>Second tool</th>
                <th>AI role</th>
                <th>AI allowed</th>
                <th>Risk</th>
              </tr>
            </thead>
            <tbody>
              {ws.orchestration.map((r) => (
                <OrchestrationRowView key={r.stage} row={r} />
              ))}
            </tbody>
          </table>
        </div>
        <ErrorBox error={a.error} />
      </section>

      <section className="stack" aria-labelledby="tools-h">
        <div className="row between">
          <h2 id="tools-h">Tools</h2>
          <ConfirmButton className="btn quiet small" confirmLabel="Restore built-in tools" onConfirm={() => a.run(() => act(api.post('/library/restore', { what: 'tools' }), 'Tools restored'))}>
            Restore defaults
          </ConfirmButton>
        </div>
        <div className="row" role="group" aria-label="Filters">
          <input type="search" placeholder="Search tools" aria-label="Search tools" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 220 }} />
          <select aria-label="Stage" value={stage} onChange={(e) => setStage(e.target.value)}>
            <option value="">Any stage</option>
            {STAGE_IDS.map((s) => (
              <option key={s} value={s}>
                {String(s).padStart(2, '0')} {stageDef(s).name}
              </option>
            ))}
          </select>
          <select aria-label="Interactivity" value={interactivity} onChange={(e) => setInteractivity(e.target.value)}>
            <option value="">Any interactivity</option>
            <option value="high">High interactivity</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <span className="small muted">{tools.length} tools</span>
        </div>
        <div className="cols-2">
          {tools.map((t) => (
            <article key={t.id} className="sheet stack" aria-labelledby={`t-${t.id}`}>
              <div className="row between">
                <h3 id={`t-${t.id}`}>{t.url ? <a href={t.url} target="_blank" rel="noreferrer noopener">{t.name}</a> : t.name}</h3>
                <span className="mono tiny muted">{t.bestStages.map((s) => String(s).padStart(2, '0')).join(' ')}</span>
              </div>
              <p className="small">{t.purpose}</p>
              <div className="cols-2 small">
                <div>
                  <div className="muted">Strengths</div>
                  <ul className="bullets">
                    {t.strengths.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <div className="muted">Limitations</div>
                  <ul className="bullets">
                    {t.limitations.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </div>
              </div>
              <dl className="small" style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '2px 12px', margin: 0 }}>
                <dt className="muted">Cost</dt>
                <dd style={{ margin: 0 }}>{t.cost}</dd>
                <dt className="muted">Free tier</dt>
                <dd style={{ margin: 0 }}>{t.freeTier}</dd>
                <dt className="muted">Interactivity</dt>
                <dd style={{ margin: 0 }}>{t.interactivity}</dd>
                {t.alternatives.length > 0 && (
                  <>
                    <dt className="muted">Alternatives</dt>
                    <dd style={{ margin: 0 }}>{t.alternatives.join(', ')}</dd>
                  </>
                )}
              </dl>
              <p className="tiny" style={{ color: 'var(--warn)' }}>
                Verify current docs: {t.verifyNote}
              </p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

function OrchestrationRowView({ row }: { row: OrchestrationRow }) {
  const { ws, act } = useStore();
  const [edit, setEdit] = useState(false);
  const [r, setR] = useState(row);
  const a = useAction();
  const policy = aiPolicy(row.stage, ws.settings, row);
  if (edit)
    return (
      <tr>
        <td className="mono">{String(row.stage).padStart(2, '0')}</td>
        <td>
          <input type="text" aria-label="Primary tool" value={r.primaryTool} onChange={(e) => setR({ ...r, primaryTool: e.target.value })} />
        </td>
        <td>
          <input type="text" aria-label="Second tool" value={r.secondTool ?? ''} onChange={(e) => setR({ ...r, secondTool: e.target.value || null })} />
        </td>
        <td>
          <input type="text" aria-label="AI role" value={r.aiRole} onChange={(e) => setR({ ...r, aiRole: e.target.value })} />
        </td>
        <td>
          <select aria-label="AI allowed" value={r.aiAllowed} onChange={(e) => setR({ ...r, aiAllowed: e.target.value as AiAllowed })}>
            {ALLOWED.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </td>
        <td>
          <span className="row" style={{ flexWrap: 'nowrap', gap: 4 }}>
            <button
              type="button"
              className="btn small primary"
              onClick={() =>
                a.run(async () => {
                  const { stage, ...body } = r;
                  await act(api.put(`/orchestration/${stage}`, { ...body, secondToolWhy: body.secondTool ? body.secondToolWhy ?? '' : null }), 'Saved');
                  setEdit(false);
                })
              }
            >
              Save
            </button>
            <button type="button" className="btn small quiet" onClick={() => { setR(row); setEdit(false); }}>
              Cancel
            </button>
          </span>
          <ErrorBox error={a.error} />
        </td>
      </tr>
    );
  return (
    <tr>
      <td>
        <span className="mono">{String(row.stage).padStart(2, '0')}</span> <span className="small">{row.activity}</span>
      </td>
      <td className="small">{row.primaryTool}</td>
      <td className="small">
        {row.secondTool ?? '—'}
        {row.secondToolWhy && <div className="tiny muted">{row.secondToolWhy}</div>}
      </td>
      <td className="small">{row.aiRole}</td>
      <td>{policy.locked ? <span className="chip warn lock">AI-free</span> : <span className="chip">{policy.label}</span>}</td>
      <td className="small">
        <span className="tiny muted">
          made-up facts {row.hallucinationRisk}, passive {row.passiveRisk}
        </span>{' '}
        <button type="button" className="btn quiet small" onClick={() => setEdit(true)}>
          Edit
        </button>
      </td>
    </tr>
  );
}
