import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  STAGE_IDS,
  TECHNIQUES,
  aiPolicy,
  canComplete,
  canEnter,
  fillTemplate,
  promptById,
  stageDef,
  stageStatusOf,
  type ArtifactKind,
  type Concept,
  type StageId,
  type VerificationState,
} from '@utmos/shared';
import { api } from '../../api';
import { useAction, useStore } from '../../store';
import { ConfirmButton, ErrorBox, Field, fmtDate, usePasteFlag } from '../../components/ui';
import { EMPTY_VERIFICATION, PromptBridge, VerifyChecklist, verificationScore } from '../../components/PromptBridge';
import { Mermaid, isMermaid } from '../../components/Mermaid';
import { DiagnosticPanel } from './DiagnosticPanel';
import { AssessmentPanel, ImplementationForm, ManualEvidenceForm, TeachbackForm } from './EvidenceForms';

const pad = (n: number) => String(n).padStart(2, '0');

export function StagesTab({ concept, stage, onStage }: { concept: Concept; stage: StageId; onStage: (s: StageId) => void }) {
  const stepperRef = useRef<HTMLElement>(null);
  // On narrow screens the stepper scrolls sideways: keep the current stage in view.
  useEffect(() => {
    const nav = stepperRef.current;
    const el = nav?.querySelector<HTMLElement>('[aria-current="step"]');
    if (!nav || !el || nav.scrollWidth <= nav.clientWidth) return;
    nav.scrollLeft = el.offsetLeft - nav.offsetLeft - (nav.clientWidth - el.offsetWidth) / 2;
  }, [stage]);
  const { ws } = useStore();
  return (
    <div className="workspace">
      <nav className="stepper" aria-label="Lifecycle stages" ref={stepperRef}>
        {STAGE_IDS.map((s) => {
          const st = stageStatusOf(concept, s);
          const def = stageDef(s);
          const locked = aiPolicy(s, ws.settings, ws.orchestration.find((o) => o.stage === s)).locked;
          const entry = canEnter(concept, s);
          const cls = ['step', s === stage ? 'current' : '', st.state === 'complete' ? 'complete' : '', !entry.ok ? 'locked' : ''].join(' ');
          return (
            <a
              key={s}
              href={`?stage=${s}`}
              className={cls}
              aria-current={s === stage ? 'step' : undefined}
              onClick={(e) => {
                e.preventDefault();
                onStage(s);
              }}
              title={`${def.name}${st.state === 'complete' ? ' (complete)' : st.state === 'in_progress' ? ' (in progress)' : ''}${locked ? ' · AI-free' : ''}`}
            >
              <span className="n">{pad(s)}</span>
              <span className="name">{def.name}</span>
              <span className="mark" aria-hidden="true">
                {st.state === 'complete' ? '✓' : locked ? 'AI-free' : st.state === 'in_progress' ? '…' : ''}
              </span>
            </a>
          );
        })}
      </nav>
      <StagePanel key={`${concept.id}-${stage}`} concept={concept} stage={stage} onStage={onStage} />
    </div>
  );
}

function StagePanel({ concept, stage, onStage }: { concept: Concept; stage: StageId; onStage: (s: StageId) => void }) {
  const { ws, act } = useStore();
  const def = stageDef(stage);
  const st = stageStatusOf(concept, stage);
  const row = ws.orchestration.find((o) => o.stage === stage);
  const policy = aiPolicy(stage, ws.settings, row);
  const entry = canEnter(concept, stage);
  const gate = useMemo(() => canComplete(concept, stage, { evidence: ws.evidence, cards: ws.cards, reviewLogs: ws.reviewLogs }), [concept, stage, ws.evidence, ws.cards, ws.reviewLogs]);
  const plan = concept.stagePlans[String(stage)];
  const activities = (plan?.activities?.length ? plan.activities : def.activities).map((a) => fillTemplate(a, { concept: concept.name }));
  const startAct = useAction();
  const completeAct = useAction();
  const checkAct = useAction();
  const reopenAct = useAction();
  const [notes, setNotes] = useState(st.notes ?? '');
  const [reopenReason, setReopenReason] = useState('');
  useEffect(() => setNotes(st.notes ?? ''), [st.notes]);
  const techniques = def.techniques.map((id) => TECHNIQUES.find((t) => t.id === id)).filter(Boolean);
  const nextId = STAGE_IDS.find((s) => s > stage && stageStatusOf(concept, s).state !== 'complete');

  return (
    <article className="stack-lg" aria-labelledby="stage-h">
      <header className="stack">
        <div className="row between">
          <h2 id="stage-h">
            <span className="mono muted">{pad(stage)}</span> {def.name}
          </h2>
          <span className="row" style={{ gap: 6 }}>
            <span className={st.state === 'complete' ? 'chip good' : st.state === 'in_progress' ? 'chip info' : 'chip'}>
              {st.state === 'complete' ? `Complete ${fmtDate(st.completedAt)}` : st.state === 'in_progress' ? 'In progress' : 'Not started'}
            </span>
            <span className={policy.locked ? 'chip warn' : 'chip'}>{policy.locked ? <span className="lock">AI-free</span> : policy.label}</span>
          </span>
        </div>
        <p className="measure">{fillTemplate(def.objective, { concept: concept.name })}</p>
        {st.reopenedReason && (
          <div className="callout warn small">
            <strong>Reopened:</strong> {st.reopenedReason}
          </div>
        )}
      </header>

      <dl className="sheet tight small" style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '6px 16px', margin: 0 }}>
        <dt className="muted">Entry</dt>
        <dd style={{ margin: 0 }}>
          {def.entry.text}
          {!entry.ok && (
            <div className="errorbox" style={{ marginTop: 6 }}>
              <strong>Locked until earlier stages are complete</strong>
              <ul>
                {entry.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          )}
          {entry.ok && entry.reasons.length > 0 && <div className="muted">Recommended first: {entry.reasons.join(' ')}</div>}
        </dd>
        <dt className="muted">Time</dt>
        <dd style={{ margin: 0 }} className="mono">
          {def.suggestedMin[0]}–{def.suggestedMin[1]} min
        </dd>
        <dt className="muted">Tool</dt>
        <dd style={{ margin: 0 }}>
          {row?.primaryTool ?? '—'}
          {row?.secondTool && (
            <span className="muted">
              {' '}
              (second: {row.secondTool} — {row.secondToolWhy})
            </span>
          )}
        </dd>
        <dt className="muted">AI role</dt>
        <dd style={{ margin: 0 }}>
          {row?.aiRole ?? '—'}. {policy.explanation}
        </dd>
      </dl>

      {st.state === 'not_started' && entry.ok && (
        <div>
          <button type="button" className="btn primary" disabled={startAct.pending} onClick={() => startAct.run(() => act(api.post(`/concepts/${concept.id}/stages/${stage}/start`)))}>
            Start this stage
          </button>
          <ErrorBox error={startAct.error} />
        </div>
      )}

      <section className="stack" aria-labelledby="act-h">
        <h3 id="act-h">Activities</h3>
        <div className="stack" style={{ gap: 4 }}>
          {activities.map((a, i) => (
            <label key={i} className="check">
              <input
                type="checkbox"
                checked={Boolean(st.checklist[String(i)])}
                disabled={!entry.ok}
                onChange={(e) => checkAct.run(() => act(api.post(`/concepts/${concept.id}/stages/${stage}/checklist`, { index: i, value: e.target.checked })))}
              />
              <span>{a}</span>
            </label>
          ))}
        </div>
        {plan?.lab && (
          <div className="callout">
            <h4>Lab</h4>
            <p className="small" style={{ whiteSpace: 'pre-wrap' }}>
              {plan.lab}
            </p>
          </div>
        )}
        {plan?.notes && <p className="small muted">{plan.notes}</p>}
        <ErrorBox error={checkAct.error} />
      </section>

      <StageWork concept={concept} stage={stage} />

      {def.promptIds.length > 0 && (
        <section className="stack" aria-labelledby="pr-h">
          <h3 id="pr-h">Prompts</h3>
          {policy.locked ? (
            <div className="callout warn">
              <span className="lock">AI-free stage</span>
              <p className="small">{policy.explanation}</p>
            </div>
          ) : (
            def.promptIds.map((id) => {
              const t = ws.prompts.find((p) => p.id === id) ?? promptById(id);
              if (!t) return null;
              return (
                <details key={id} className="sheet">
                  <summary>{t.name}</summary>
                  <div style={{ marginTop: 12 }}>
                    <PromptBridge
                      template={t}
                      concept={concept}
                      stage={stage}
                      compact
                      importLabel={t.outputSchema ? undefined : 'Save as a stage note'}
                      onImport={
                        t.outputSchema
                          ? undefined
                          : async (raw, verification) => {
                              await act(
                                api.post(`/concepts/${concept.id}/stages/${stage}/artifacts`, {
                                  kind: 'note',
                                  title: `${t.name} (AI output)`,
                                  content: raw,
                                  aiAssisted: true,
                                  pasted: true,
                                  verification,
                                }),
                                'Saved as an AI-assisted note',
                              );
                            }
                      }
                    />
                  </div>
                </details>
              );
            })
          )}
        </section>
      )}

      <Artifacts concept={concept} stage={stage} />

      <section className="stack" aria-labelledby="notes-h">
        <h3 id="notes-h">Notes</h3>
        <textarea
          rows={4}
          value={notes}
          aria-labelledby="notes-h"
          onChange={(e) => setNotes(e.target.value)}
          onBlur={() => notes !== (st.notes ?? '') && act(api.post(`/concepts/${concept.id}/stages/${stage}/notes`, { notes }))}
          placeholder="Working notes for this stage (saved when you leave the box)"
        />
      </section>

      <section className="sheet stack" aria-labelledby="exit-h">
        <h3 id="exit-h">Exit criteria</h3>
        <p className="small">{def.exit.description}</p>
        {st.state !== 'complete' && !gate.ok && (
          <ul className="bullets small muted">
            {gate.reasons.map((r) => (
              <li key={r} style={{ whiteSpace: 'pre-wrap' }}>
                {r}
              </li>
            ))}
          </ul>
        )}
        {st.state !== 'complete' ? (
          <div className="row">
            <button
              type="button"
              className="btn primary"
              disabled={completeAct.pending}
              aria-disabled={!gate.ok}
              onClick={() => completeAct.run(() => act(api.post(`/concepts/${concept.id}/stages/${stage}/complete`), `Stage ${pad(stage)} complete`))}
            >
              Complete stage
            </button>
            {gate.ok && <span className="chip good">Ready to complete</span>}
          </div>
        ) : (
          <div className="row">
            {nextId != null && (
              <button type="button" className="btn primary" onClick={() => onStage(nextId)}>
                Go to stage {pad(nextId)}
              </button>
            )}
            <input type="text" placeholder="Why reopen?" aria-label="Reason to reopen" value={reopenReason} onChange={(e) => setReopenReason(e.target.value)} style={{ maxWidth: 260 }} />
            <button
              type="button"
              className="btn small"
              disabled={!reopenReason.trim()}
              onClick={() => reopenAct.run(() => act(api.post(`/concepts/${concept.id}/stages/${stage}/reopen`, { reason: reopenReason }), 'Stage reopened'))}
            >
              Reopen
            </button>
          </div>
        )}
        <ErrorBox error={completeAct.error} />
        <ErrorBox error={reopenAct.error} />
      </section>

      <section className="stack" aria-labelledby="fail-h">
        <h3 id="fail-h">Failure modes</h3>
        <ul className="bullets small">
          {def.failureModes.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
        <p className="small muted">Remediation: {def.remediation}</p>
        {techniques.length > 0 && (
          <p className="small muted">
            Why this works:{' '}
            {techniques.map((t, i) => (
              <span key={t!.id}>
                {i > 0 && ', '}
                <Link to={`/science#${t!.id}`}>{t!.name}</Link> ({t!.label})
              </span>
            ))}
          </p>
        )}
      </section>
    </article>
  );
}

/** The interactive work for stages that have it, so the evidence is produced where the stage is. */
function StageWork({ concept, stage }: { concept: Concept; stage: StageId }) {
  const link = (tab: string, label: string) => (
    <Link className="btn" to={`/concepts/${concept.id}?tab=${tab}`}>
      {label}
    </Link>
  );
  switch (stage) {
    case 0:
      return (
        <section className="sheet stack">
          <h3>Diagnostic</h3>
          <DiagnosticPanel concept={concept} />
        </section>
      );
    case 2:
      return <div className="row">{link('map', concept.knowledgeMap ? 'Open the knowledge map' : 'Build the knowledge map')}</div>;
    case 7:
      return (
        <div className="row">
          {link('practice', 'Open the practice ladder')}
          <span className="small muted">Prediction-first: commit to what will happen before you run anything.</span>
        </div>
      );
    case 8:
      return (
        <section className="sheet stack">
          <h3>Record your AI-free implementation</h3>
          <p className="small muted measure">Blank file, completions off, no pasted code. This is the evidence Level 4 needs.</p>
          <ImplementationForm concept={concept} />
        </section>
      );
    case 9:
      return <div className="row">{link('practice', 'Open debugging exercises')}</div>;
    case 10:
      return (
        <section className="sheet stack">
          <h3>Teach-back</h3>
          <TeachbackForm concept={concept} />
        </section>
      );
    case 11:
      return (
        <section className="sheet stack">
          <h3>Assessment</h3>
          <AssessmentPanel concept={concept} />
        </section>
      );
    case 12:
      return (
        <div className="row">
          {link('cards', 'Manage cards')}
          <Link className="btn" to={`/review?concept=${concept.id}`}>
            Review this concept
          </Link>
        </div>
      );
    case 13:
      return (
        <section className="sheet stack">
          <h3>Record transfer or design evidence</h3>
          <ManualEvidenceForm concept={concept} initialType="transfer" />
        </section>
      );
    default:
      return null;
  }
}

const KIND_LABEL: Record<ArtifactKind, string> = {
  note: 'Note',
  diagram: 'Diagram',
  repo: 'Repository',
  experiment: 'Experiment log',
  debug: 'Debugging journal',
  teachback: 'Teach-back',
  test: 'Test output',
  adr: 'Decision record (ADR)',
  link: 'Link',
};

function Artifacts({ concept, stage }: { concept: Concept; stage: StageId }) {
  const { act } = useStore();
  const def = stageDef(stage);
  const st = stageStatusOf(concept, stage);
  const kinds = (def.artifact.kinds.length ? def.artifact.kinds : (['note', 'link'] as ArtifactKind[])).concat(
    (['note', 'link'] as ArtifactKind[]).filter((k) => !def.artifact.kinds.includes(k)),
  );
  const [kind, setKind] = useState<ArtifactKind>(kinds[0]);
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [url, setUrl] = useState('');
  const [aiAssisted, setAiAssisted] = useState(false);
  const [verification, setVerification] = useState<VerificationState>(EMPTY_VERIFICATION);
  const [pasted, pasteProps, resetPaste] = usePasteFlag();
  const add = useAction();
  const del = useAction();

  const submit = () =>
    add.run(async () => {
      await act(
        api.post(`/concepts/${concept.id}/stages/${stage}/artifacts`, {
          kind,
          title: title || KIND_LABEL[kind],
          content: content || undefined,
          url: url.trim() || null,
          pasted,
          aiAssisted,
          verification: aiAssisted ? verification : undefined,
        }),
        'Artifact attached',
      );
      setTitle('');
      setContent('');
      setUrl('');
      setAiAssisted(false);
      setVerification(EMPTY_VERIFICATION);
      resetPaste();
    });

  return (
    <section className="stack" aria-labelledby="art-h">
      <h3 id="art-h">Required artifact</h3>
      <p className="small">{def.artifact.description}</p>
      {st.artifacts.length > 0 && (
        <ul className="plain stack">
          {st.artifacts.map((a) => (
            <li key={a.id} className={a.aiAssisted ? 'sheet tight hatched' : 'sheet tight'}>
              <div className="row between">
                <strong className="small">
                  {KIND_LABEL[a.kind]}: {a.title}
                </strong>
                <span className="row" style={{ gap: 6 }}>
                  {a.pasted && <span className="chip warn">Pasted · unverified</span>}
                  {a.aiAssisted && <span className="chip">AI-assisted · verified {verificationScore(a.verification)}/4</span>}
                  <span className="tiny muted">{fmtDate(a.createdAt)}</span>
                  <ConfirmButton confirmLabel="Remove" onConfirm={() => del.run(() => act(api.del(`/concepts/${concept.id}/stages/${stage}/artifacts/${a.id}`)))}>
                    Remove
                  </ConfirmButton>
                </span>
              </div>
              {a.url && (
                <a className="small" href={a.url} target="_blank" rel="noreferrer noopener">
                  {a.url}
                </a>
              )}
              {a.content &&
                (a.kind === 'diagram' && isMermaid(a.content) ? (
                  <Mermaid code={a.content} label={a.title} />
                ) : (
                  <details>
                    <summary className="small">Show content</summary>
                    <pre style={{ whiteSpace: 'pre-wrap', maxHeight: 320 }}>{a.content}</pre>
                  </details>
                ))}
            </li>
          ))}
        </ul>
      )}
      <ErrorBox error={del.error} />
      <details className="sheet" open={st.artifacts.length === 0 && def.artifact.kinds.length > 0}>
        <summary>Attach an artifact</summary>
        <div className="stack" style={{ marginTop: 10 }}>
          <div className="cols-2">
            <Field label="Kind">
              <select value={kind} onChange={(e) => setKind(e.target.value as ArtifactKind)}>
                {kinds.map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABEL[k]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Title">
              <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={KIND_LABEL[kind]} />
            </Field>
          </div>
          <Field label={kind === 'diagram' ? 'Mermaid text or description' : 'Content'} hint="Type it yourself. Pasted content is kept but marked unverified.">
            <textarea className={kind === 'diagram' || kind === 'test' || kind === 'debug' ? 'code' : ''} rows={6} value={content} onChange={(e) => setContent(e.target.value)} {...pasteProps} />
          </Field>
          {pasted && (
            <div className="callout warn small">
              Pasted content detected. It is saved as <strong>unverified</strong> and cannot count as independent evidence until you have reproduced it yourself.
            </div>
          )}
          {kind === 'diagram' && isMermaid(content) && <Mermaid code={content} label="Diagram preview" />}
          <Field label="Link (optional)">
            <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://github.com/you/repo" />
          </Field>
          <label className="check">
            <input type="checkbox" checked={aiAssisted} onChange={(e) => setAiAssisted(e.target.checked)} />
            <span>AI helped produce this</span>
          </label>
          {aiAssisted && <VerifyChecklist value={verification} onChange={setVerification} text={content} />}
          <div>
            <button type="button" className="btn primary" disabled={add.pending || (!content.trim() && !url.trim())} onClick={submit}>
              Attach
            </button>
          </div>
          <ErrorBox error={add.error} />
        </div>
      </details>
    </section>
  );
}

