import { useMemo, useState } from 'react';
import { HINT_LEVELS, PRACTICE_RUNGS, predictionAccuracy, type Concept, type Exercise } from '@utmos/shared';
import { api } from '../../api';
import { useAction, useStore } from '../../store';
import { ErrorBox, Field, fmtDate, usePasteFlag, RichText } from '../../components/ui';

export function PracticeTab({ concept, exerciseId, onExercise }: { concept: Concept; exerciseId: string | null; onExercise: (id: string | null) => void }) {
  const { ws } = useStore();
  const attempts = ws.attempts.filter((a) => a.conceptId === concept.id);
  const acc = predictionAccuracy(attempts);
  const selected = concept.exercises.find((e) => e.id === exerciseId) ?? null;
  const [adding, setAdding] = useState(false);

  return (
    <div className="split">
      <section className="stack" aria-labelledby="ladder-h">
        <h3 id="ladder-h">Practice ladder</h3>
        <p className="small muted">Support fades as you climb: worked examples first, then partial code, then a blank file.</p>
        <ol className="plain" style={{ borderLeft: '2px solid var(--rule)' }}>
          {PRACTICE_RUNGS.map((r) => {
            const exs = concept.exercises.filter((e) => e.rung === r.index);
            return (
              <li key={r.index} style={{ padding: '6px 0 6px 10px' }}>
                <div className="row between" style={{ flexWrap: 'nowrap' }}>
                  <span className="small">
                    <span className="mono muted">{String(r.index).padStart(2, '0')}</span> {r.name}
                  </span>
                  <span className="tiny muted">{r.support === 'full' ? 'full support' : r.support === 'partial' ? 'partial' : 'none'}</span>
                </div>
                {exs.map((e) => {
                  const done = attempts.some((a) => a.exerciseId === e.id && a.passed);
                  return (
                    <button
                      key={e.id}
                      type="button"
                      className={e.id === exerciseId ? 'btn small primary' : 'btn small quiet'}
                      style={{ marginTop: 4, textAlign: 'left' }}
                      onClick={() => onExercise(e.id)}
                    >
                      {e.title}
                      {done ? ' ✓' : ''}
                    </button>
                  );
                })}
              </li>
            );
          })}
        </ol>
        <div>
          <button type="button" className="btn small" onClick={() => setAdding(true)}>
            Add an exercise
          </button>
        </div>
        {acc.n > 0 && (
          <p className="small muted">
            Prediction accuracy: {acc.correct} of {acc.n} correct.
          </p>
        )}
      </section>

      <section className="stack" aria-label="Exercise">
        {adding ? (
          <ExerciseForm concept={concept} onDone={(id) => { setAdding(false); if (id) onExercise(id); }} />
        ) : selected ? (
          <ExerciseRunner key={selected.id} concept={concept} exercise={selected} />
        ) : (
          <div className="empty">Pick an exercise from the ladder{concept.exercises.length === 0 ? ', or add one' : ''}.</div>
        )}
        <AttemptHistory concept={concept} />
      </section>
    </div>
  );
}

function ExerciseRunner({ concept, exercise }: { concept: Concept; exercise: Exercise }) {
  const { act } = useStore();
  const rung = PRACTICE_RUNGS[exercise.rung];
  const [hint, setHint] = useState(0);
  const [prediction, setPrediction] = useState('');
  const [locked, setLocked] = useState(false); // prediction committed
  const [predictionCorrect, setPredictionCorrect] = useState<boolean | null>(null);
  const [work, setWork] = useState(exercise.starter ?? '');
  const [pasted, pasteProps] = usePasteFlag();
  const [aiUsed, setAiUsed] = useState(false);
  const [passed, setPassed] = useState(false);
  const [passesOwnTests, setPassesOwnTests] = useState(false);
  const [minutes, setMinutes] = useState(exercise.timeBoxMin);
  const [improvementPct, setImprovementPct] = useState('');
  const [alternatives, setAlternatives] = useState(0);
  const [selfScore, setSelfScore] = useState(2);
  const [artifactRef, setArtifactRef] = useState('');
  const [result, setResult] = useState<{ aiAssisted: boolean; evidenceId: string | null; countsTowardL4: boolean } | null>(null);
  const a = useAction();
  const needsPrediction = Boolean(exercise.predictionPrompt);
  const showExample = rung.support === 'full' && exercise.workedExample;
  const showStarter = rung.support !== 'none' && exercise.starter;

  const submit = () =>
    a.run(async () => {
      const r = await act(
        api.post<{ aiAssisted: boolean; evidenceId: string | null; countsTowardL4: boolean }>(`/concepts/${concept.id}/attempts`, {
          exerciseId: exercise.id,
          hintMax: hint,
          prediction,
          predictionCorrect,
          pasted,
          passed,
          minutes,
          aiUsed,
          passesOwnTests,
          improvementPct: improvementPct.trim() ? Number(improvementPct) : null,
          alternativesConsidered: alternatives,
          selfScore,
          artifactRef: artifactRef.trim() || null,
          notes: work.slice(0, 10_000),
        }),
      );
      setResult(r);
    });

  if (result) {
    return (
      <div className="sheet stack">
        <h3>{exercise.title}: recorded</h3>
        {result.aiAssisted ? (
          <div className="callout warn hatched">
            <strong>Saved as AI-assisted.</strong> You reached H{hint}
            {aiUsed ? ' or used AI' : ''}, so this attempt is practice: it cannot count toward Level 4 or above.
          </div>
        ) : result.evidenceId ? (
          <div className={result.countsTowardL4 ? 'callout good' : 'callout'}>
            Evidence recorded{result.countsTowardL4 ? ' as independent work.' : ' (pasted content keeps it out of Level 4+).'}
          </div>
        ) : (
          <div className="callout">Practice recorded. This rung builds skill; the evidence rungs are 3–8 and 10–12.</div>
        )}
      </div>
    );
  }

  return (
    <div className="sheet stack">
      <div className="row between">
        <h3>{exercise.title}</h3>
        <span className="row" style={{ gap: 6 }}>
          <span className="chip">
            Rung {exercise.rung}: {rung.name}
          </span>
          <span className="chip mono">{exercise.timeBoxMin} min</span>
          {(exercise.aiFree || rung.support === 'none') && <span className="chip warn">AI-free</span>}
        </span>
      </div>
      <RichText text={exercise.prompt} />
      {showExample && (
        <details open>
          <summary className="small">Worked example</summary>
          <pre style={{ whiteSpace: 'pre-wrap' }}>{exercise.workedExample}</pre>
        </details>
      )}

      {needsPrediction && (
        <div className="stack">
          <Field label={`Predict first: ${exercise.predictionPrompt}`}>
            <textarea rows={3} value={prediction} disabled={locked} onChange={(e) => setPrediction(e.target.value)} />
          </Field>
          {!locked ? (
            <div>
              <button type="button" className="btn" disabled={!prediction.trim()} onClick={() => setLocked(true)}>
                Commit prediction
              </button>
            </div>
          ) : (
            exercise.expectedOutput && (
              <div className="stack">
                <div className="small muted">Actual result</div>
                <pre style={{ whiteSpace: 'pre-wrap' }}>{exercise.expectedOutput}</pre>
                <div className="row">
                  <span className="small">Was your prediction right?</span>
                  <button type="button" className={predictionCorrect === true ? 'btn small primary' : 'btn small'} onClick={() => setPredictionCorrect(true)}>
                    Yes
                  </button>
                  <button type="button" className={predictionCorrect === false ? 'btn small primary' : 'btn small'} onClick={() => setPredictionCorrect(false)}>
                    No
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      )}

      {(!needsPrediction || locked) && (
        <>
          <Field label="Your work" hint={showStarter ? 'Starter code is filled in; complete or modify it.' : 'Blank file. Write it yourself.'}>
            <textarea className="code" rows={10} value={work} onChange={(e) => setWork(e.target.value)} {...pasteProps} />
          </Field>
          {pasted && (
            <div className="callout warn small">
              Pasted code detected. The attempt is saved as <strong>unverified</strong>: it can count as practice, not as independent evidence.
            </div>
          )}

          <section className="stack" aria-labelledby="hints-h">
            <div className="row between">
              <h4 id="hints-h">Hint ladder</h4>
              <span className="mono small">Highest used: H{hint}</span>
            </div>
            {exercise.hints.slice(0, hint).map((h, i) => (
              <div key={i} className={i + 1 >= 4 ? 'callout warn hatched small' : 'callout small'}>
                <strong>
                  {HINT_LEVELS[i + 1].code} {HINT_LEVELS[i + 1].name}:
                </strong>{' '}
                <span style={{ whiteSpace: 'pre-wrap' }}>{h}</span>
              </div>
            ))}
            {hint < 5 && (
              <div className="row">
                <button type="button" className="btn small" onClick={() => setHint(hint + 1)}>
                  Show {HINT_LEVELS[hint + 1].code}: {HINT_LEVELS[hint + 1].name}
                </button>
                {hint + 1 >= 4 && <span className="small" style={{ color: 'var(--warn)' }}>Opening this marks the attempt AI-assisted; it won’t count for Level 4+.</span>}
              </div>
            )}
          </section>

          <fieldset className="sheet tight" style={{ border: '1px solid var(--rule)' }}>
            <legend className="small" style={{ fontWeight: 600, padding: '0 4px' }}>
              Outcome
            </legend>
            <div className="row">
              <label className="check">
                <input type="checkbox" checked={passed} onChange={(e) => setPassed(e.target.checked)} />
                <span>{rung.evidenceType === 'debug' ? 'Found and fixed the fault' : 'It works'}</span>
              </label>
              {(rung.evidenceType === 'implementation' || rung.evidenceType === 'transfer') && (
                <label className="check">
                  <input type="checkbox" checked={passesOwnTests} onChange={(e) => setPassesOwnTests(e.target.checked)} />
                  <span>Passes tests I wrote</span>
                </label>
              )}
              <label className="check">
                <input type="checkbox" checked={aiUsed} onChange={(e) => setAiUsed(e.target.checked)} />
                <span>I used AI</span>
              </label>
            </div>
            <div className="cols-2">
              <Field label="Minutes">
                <input type="number" min={0} max={600} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} />
              </Field>
              <Field label="Link to the work (optional)">
                <input type="text" value={artifactRef} onChange={(e) => setArtifactRef(e.target.value)} />
              </Field>
              {rung.evidenceType === 'optimization' && (
                <Field label="Measured improvement (%)">
                  <input type="number" value={improvementPct} onChange={(e) => setImprovementPct(e.target.value)} />
                </Field>
              )}
              {(rung.index === 9 || rung.evidenceType === 'adr') && (
                <Field label="Alternatives considered">
                  <input type="number" min={0} max={20} value={alternatives} onChange={(e) => setAlternatives(Number(e.target.value))} />
                </Field>
              )}
              {rung.evidenceType === 'adr' && (
                <Field label={`Rubric self-score: ${selfScore}/4`}>
                  <input type="range" min={0} max={4} value={selfScore} onChange={(e) => setSelfScore(Number(e.target.value))} />
                </Field>
              )}
            </div>
          </fieldset>
          <div>
            <button type="button" className="btn primary" disabled={a.pending || (needsPrediction && !prediction.trim())} onClick={submit}>
              Record attempt
            </button>
          </div>
          <ErrorBox error={a.error} />
        </>
      )}
    </div>
  );
}

function AttemptHistory({ concept }: { concept: Concept }) {
  const { ws } = useStore();
  const rows = ws.attempts.filter((a) => a.conceptId === concept.id).slice(-10).reverse();
  if (!rows.length) return null;
  const title = (id: string) => concept.exercises.find((e) => e.id === id)?.title ?? 'Exercise';
  return (
    <details>
      <summary className="small">Recent attempts ({rows.length})</summary>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Exercise</th>
              <th>Hint</th>
              <th>Result</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id} className={a.aiAssisted ? 'hatched' : ''}>
                <td>{fmtDate(a.date)}</td>
                <td>{title(a.exerciseId)}</td>
                <td className="mono">H{a.hintMax}</td>
                <td>
                  {a.passed ? 'Passed' : 'Not yet'}
                  {a.aiAssisted && <span className="chip"> assisted</span>}
                  {a.pasted && <span className="chip warn"> pasted</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function ExerciseForm({ concept, onDone }: { concept: Concept; onDone: (id: string | null) => void }) {
  const { act } = useStore();
  const [f, setF] = useState({ rung: 5, title: '', prompt: '', workedExample: '', starter: '', predictionPrompt: '', expectedOutput: '', timeBoxMin: 30, aiFree: true });
  const [hints, setHints] = useState(['', '', '', '', '']);
  const a = useAction();
  const rung = PRACTICE_RUNGS[f.rung];
  const valid = useMemo(() => f.title.trim() && f.prompt.trim(), [f]);
  return (
    <div className="sheet stack">
      <h3>Add an exercise</h3>
      <div className="cols-2">
        <Field label="Rung" hint={rung.description}>
          <select value={f.rung} onChange={(e) => setF({ ...f, rung: Number(e.target.value) })}>
            {PRACTICE_RUNGS.map((r) => (
              <option key={r.index} value={r.index}>
                {r.index}. {r.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Title">
          <input type="text" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        </Field>
        <Field label="Time box (minutes)">
          <input type="number" min={1} max={600} value={f.timeBoxMin} onChange={(e) => setF({ ...f, timeBoxMin: Number(e.target.value) })} />
        </Field>
        <label className="check" style={{ alignSelf: 'end' }}>
          <input type="checkbox" checked={f.aiFree} onChange={(e) => setF({ ...f, aiFree: e.target.checked })} />
          <span>AI-free exercise</span>
        </label>
      </div>
      <Field label="Task">
        <textarea rows={3} value={f.prompt} onChange={(e) => setF({ ...f, prompt: e.target.value })} />
      </Field>
      {rung.support === 'full' && (
        <Field label="Worked example">
          <textarea className="code" rows={4} value={f.workedExample} onChange={(e) => setF({ ...f, workedExample: e.target.value })} />
        </Field>
      )}
      {rung.support !== 'none' && (
        <Field label="Starter code">
          <textarea className="code" rows={4} value={f.starter} onChange={(e) => setF({ ...f, starter: e.target.value })} />
        </Field>
      )}
      <div className="cols-2">
        <Field label="Prediction question (optional)" hint="If set, the learner must predict before working.">
          <input type="text" value={f.predictionPrompt} onChange={(e) => setF({ ...f, predictionPrompt: e.target.value })} />
        </Field>
        <Field label="Expected output">
          <input type="text" value={f.expectedOutput} onChange={(e) => setF({ ...f, expectedOutput: e.target.value })} />
        </Field>
      </div>
      <fieldset className="stack" style={{ border: 0, padding: 0 }}>
        <legend className="label">Hints H1–H5 (H5 is the full solution)</legend>
        {hints.map((h, i) => (
          <input key={i} type="text" aria-label={`Hint H${i + 1}`} placeholder={`H${i + 1} ${HINT_LEVELS[i + 1].name}`} value={h} onChange={(e) => setHints(hints.map((x, j) => (j === i ? e.target.value : x)))} />
        ))}
      </fieldset>
      <ErrorBox error={a.error} />
      <div className="row">
        <button
          type="button"
          className="btn primary"
          disabled={!valid || a.pending}
          onClick={() =>
            a.run(async () => {
              const r = await act(
                api.post<{ id: string }>(`/concepts/${concept.id}/exercises`, {
                  ...f,
                  workedExample: f.workedExample || undefined,
                  starter: f.starter || undefined,
                  predictionPrompt: f.predictionPrompt || undefined,
                  expectedOutput: f.expectedOutput || undefined,
                  hints: hints.map((h, i) => h.trim() || `(No H${i + 1} hint written.)`),
                }),
                'Exercise added',
              );
              onDone(r.id);
            })
          }
        >
          Add exercise
        </button>
        <button type="button" className="btn quiet" onClick={() => onDone(null)}>
          Cancel
        </button>
      </div>
    </div>
  );
}
