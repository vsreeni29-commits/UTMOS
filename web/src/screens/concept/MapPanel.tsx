import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { COVERAGE_DIMENSIONS, CONCEPT_TYPE_LABEL, coverageProgress, promptById, type Concept, type CoverageState } from '@utmos/shared';
import { api } from '../../api';
import { useAction, useStore } from '../../store';
import { ErrorBox, InlineCode } from '../../components/ui';
import { KnowledgeMap } from '../../components/KnowledgeMap';
import { PromptBridge, verificationScore } from '../../components/PromptBridge';

const NEXT_STATE: Record<CoverageState, CoverageState> = { todo: 'covered', covered: 'na', na: 'todo' };
const STATE_LABEL: Record<CoverageState, string> = { todo: 'To cover', covered: 'Covered', na: 'Not relevant' };

export function MapPanel({ concept, showBridge = true }: { concept: Concept; showBridge?: boolean }) {
  const { act, toast } = useStore();
  const nav = useNavigate();
  const map = concept.knowledgeMap;
  const expand = useAction();
  const [expanding, setExpanding] = useState<string | null>(null);
  const template = promptById('decomposition');

  const onExpand = (nodeId: string) => {
    setExpanding(nodeId);
    void expand
      .run(async () => {
        const r = await act(api.post<{ id: string }>(`/concepts/${concept.id}/expand`, { nodeId }), 'Expanded into its own concept');
        nav(`/concepts/${r.id}`);
      })
      .finally(() => setExpanding(null));
  };

  return (
    <div className="stack-lg">
      {map ? (
        <section className="stack" aria-labelledby="map-h">
          <div className="row between">
            <h3 id="map-h">Knowledge map</h3>
            <span className="row" style={{ gap: 6 }}>
              {map.aiAssisted && <span className="chip hatched">AI-drafted</span>}
              <span className={verificationScore(map.verification) >= 2 ? 'chip good' : 'chip warn'}>
                Verified {verificationScore(map.verification)}/4
              </span>
            </span>
          </div>
          {map.summary && <p className="measure">{map.summary}</p>}
          {map.warnings && map.warnings.length > 0 && (
            <div className="callout warn small">
              {map.warnings.map((w, i) => (
                <div key={i}>{w}</div>
              ))}
            </div>
          )}
          <KnowledgeMap map={map} onExpand={onExpand} expanding={expanding} />
          <ErrorBox error={expand.error} />
          <div className="cols-2">
            {map.prerequisites.length > 0 && (
              <div className="stack">
                <h4>Prerequisites</h4>
                <ul className="bullets small">
                  {map.prerequisites.map((p) => (
                    <li key={p.name}>
                      <strong>{p.name}</strong> {p.essential ? <span className="chip">essential</span> : <span className="chip">optional</span>} {p.why}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {map.misconceptions.length > 0 && (
              <div className="stack">
                <h4>Misconceptions to test</h4>
                <ul className="bullets small">
                  {map.misconceptions.map((m) => (
                    <li key={m}>
                      <InlineCode text={m} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {map.experiments.length > 0 && (
              <div className="stack">
                <h4>Experiments</h4>
                <ul className="bullets small">
                  {map.experiments.map((m) => (
                    <li key={m}>
                      <InlineCode text={m} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {map.sources.length > 0 && (
              <div className="stack">
                <h4>Sources</h4>
                <ul className="bullets small">
                  {map.sources.map((s, i) => (
                    <li key={i}>
                      {s.url ? (
                        <a href={s.url} target="_blank" rel="noreferrer noopener">
                          {s.title}
                        </a>
                      ) : (
                        s.title
                      )}{' '}
                      <span className="muted">({s.authority})</span>
                      {(!s.url || s.authority === 'unverified' || map.aiAssisted) && <span className="chip warn">verify</span>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      ) : (
        <div className="callout">
          <h4>No knowledge map yet</h4>
          <p className="small">Run the decomposition prompt below in any AI tool, paste the JSON back, verify it, and import it. The map then shows essential and optional nodes with their prerequisite edges.</p>
        </div>
      )}

      {showBridge && template && (
        <details className="sheet" open={!map}>
          <summary>{map ? 'Re-import the decomposition' : 'Decompose with the Prompt Bridge'}</summary>
          <div style={{ marginTop: 12 }}>
            <PromptBridge
              template={template}
              concept={concept}
              stage={2}
              importLabel="Import into the knowledge map"
              onImport={async (raw, verification) => {
                const r = await act(api.post<{ warnings: string[] }>(`/concepts/${concept.id}/decomposition`, { raw, verification }), 'Knowledge map imported');
                if (r.warnings?.length) toast(r.warnings[0]);
              }}
            />
          </div>
        </details>
      )}

      <Coverage concept={concept} />
      <ConceptLinks concept={concept} />
    </div>
  );
}

function Coverage({ concept }: { concept: Concept }) {
  const { act } = useStore();
  const a = useAction();
  const prog = coverageProgress(concept.coverage);
  const set = (dim: string) => {
    const cur = concept.coverage[dim] ?? 'todo';
    void a.run(() => act(api.patch(`/concepts/${concept.id}`, { coverage: { ...concept.coverage, [dim]: NEXT_STATE[cur] } })));
  };
  return (
    <section className="stack" aria-labelledby="cov-h">
      <div className="row between">
        <h3 id="cov-h">Coverage checklist</h3>
        <span className="small muted">
          {prog.covered} of {prog.relevant} relevant dimensions covered
        </span>
      </div>
      <p className="small muted measure">
        Filtered for a {CONCEPT_TYPE_LABEL[concept.conceptType].toLowerCase()}: dimensions that rarely apply start as not relevant. Click a dimension to cycle To cover → Covered → Not relevant.
      </p>
      <div className="row" style={{ gap: 6 }}>
        {COVERAGE_DIMENSIONS.map((d) => {
          const st = concept.coverage[d] ?? 'todo';
          return (
            <button
              key={d}
              type="button"
              className={st === 'covered' ? 'chip good' : st === 'na' ? 'chip' : 'chip info'}
              style={{ cursor: 'pointer', border: 0, textDecoration: st === 'na' ? 'line-through' : 'none', opacity: st === 'na' ? 0.7 : 1 }}
              onClick={() => set(d)}
              aria-label={`${d}: ${STATE_LABEL[st]}`}
              title={STATE_LABEL[st]}
            >
              {d}
            </button>
          );
        })}
      </div>
      <ErrorBox error={a.error} />
    </section>
  );
}

function ConceptLinks({ concept }: { concept: Concept }) {
  const { ws, act } = useStore();
  const a = useAction();
  const others = ws.concepts.filter((c) => c.id !== concept.id).sort((x, y) => x.name.localeCompare(y.name));
  const toggle = (key: 'prereqIds' | 'relatedIds', id: string) => {
    const list = concept[key].includes(id) ? concept[key].filter((x) => x !== id) : [...concept[key], id];
    void a.run(() => act(api.patch(`/concepts/${concept.id}`, { [key]: list })));
  };
  if (!others.length) return null;
  return (
    <section className="stack" aria-labelledby="links-h">
      <h3 id="links-h">Links to your other concepts</h3>
      <p className="small muted">Prerequisites appear as solid edges in the graph; related concepts as dashed edges.</p>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Concept</th>
              <th>Prerequisite</th>
              <th>Related</th>
            </tr>
          </thead>
          <tbody>
            {others.map((o) => (
              <tr key={o.id}>
                <td>{o.name}</td>
                <td>
                  <input type="checkbox" aria-label={`${o.name} is a prerequisite`} checked={concept.prereqIds.includes(o.id)} onChange={() => toggle('prereqIds', o.id)} />
                </td>
                <td>
                  <input type="checkbox" aria-label={`${o.name} is related`} checked={concept.relatedIds.includes(o.id)} onChange={() => toggle('relatedIds', o.id)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ErrorBox error={a.error} />
    </section>
  );
}
