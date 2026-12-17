import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  TEACHBACK_RUBRIC,
  promptById,
  stageDef,
  validateOutput,
  type Concept,
  type EvidenceType,
  type StageId,
  type Task,
} from '@utmos/shared';
import { api } from '../../api';
import { useAction, useStore } from '../../store';
import { ErrorBox, Field, Segmented, pct, usePasteFlag, InlineCode, RichText } from '../../components/ui';
import { PromptBridge } from '../../components/PromptBridge';

const CONFIDENCE = [
  { value: 1, label: '1' },
  { value: 2, label: '2' },
  { value: 3, label: '3' },
  { value: 4, label: '4' },
  { value: 5, label: '5' },
];

export function ConfidencePicker({ value, onChange }: { value: number | null; onChange: (v: number) => void }) {
  return (
    <div className="stack" style={{ gap: 4 }}>
      <div className="label">How confident are you, before seeing the result? (1 = guessing, 5 = certain)</div>
      <Segmented label="Confidence before" value={value ?? 0} onChange={onChange} options={CONFIDENCE} />
    </div>
  );
}

/** Stage 8: AI-free implementation evidence. AI use and pasting are recorded honestly, not hidden. */
export function ImplementationForm({ concept }: { concept: Concept }) {
  const { act } = useStore();
  const [repo, setRepo] = useState('');
  const [passesOwnTests, setPassesOwnTests] = useState(true);
  const [passed, setPassed] = useState(true);
  const [aiUsed, setAiUsed] = useState(false);
  const [pastedCode, setPastedCode] = useState(false);
  const [notes, setNotes] = useState('');
  const a = useAction();
  const [result, setResult] = useState<string | null>(null);
  const submit = () =>
    a.run(async () => {
      await act(
        api.post(`/concepts/${concept.id}/evidence`, {
          type: 'implementation',
          score: passed ? 1 : 0,
          passed,
          passesOwnTests,
          aiAssisted: aiUsed,
          pasted: pastedCode,
          hintMax: 0,
          artifactRef: repo.trim(),
          notes,
        }),
        'Implementation recorded',
      );
      setResult(
        aiUsed || pastedCode
          ? 'Recorded as assisted. It counts as practice, but not toward Level 4 or above.'
          : passed && passesOwnTests
            ? 'Recorded as independent evidence. Stage 8 can now be completed.'
            : 'Recorded. Level 4 needs an implementation that passes your own tests.',
      );
    });
  return (
    <div className="stack">
      <Field label="Repository or test output link" hint="Required: the evidence must point at the work.">
        <input type="text" value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="https://github.com/you/tcp-handshake-sim" />
      </Field>
      <label className="check">
        <input type="checkbox" checked={passed} onChange={(e) => setPassed(e.target.checked)} />
        <span>It works</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={passesOwnTests} onChange={(e) => setPassesOwnTests(e.target.checked)} />
        <span>It passes tests I wrote myself</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={aiUsed} onChange={(e) => setAiUsed(e.target.checked)} />
        <span>I used AI (chat, completions or generated code)</span>
      </label>
      <label className="check">
        <input type="checkbox" checked={pastedCode} onChange={(e) => setPastedCode(e.target.checked)} />
        <span>Some code was pasted from elsewhere</span>
      </label>
      <Field label="Notes (optional)">
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <div>
        <button type="button" className="btn primary" onClick={submit} disabled={a.pending || !repo.trim()}>
          Record implementation
        </button>
      </div>
      {result && <p className="callout info small">{result}</p>}
      <ErrorBox error={a.error} />
    </div>
  );
}

const TYPE_LABEL: Record<Exclude<EvidenceType, 'retention'>, string> = {
  quiz: 'Quiz (Level 1)',
  teachback: 'Teach-back (Level 2)',
  lab: 'Guided lab (Level 3)',
  implementation: 'Implementation (Level 4)',
  debug: 'Debugging (Level 5)',
  optimization: 'Optimization (Level 5)',
  adr: 'Decision record (Level 6)',
  transfer: 'Transfer (Level 7)',
};

/** Evidence for work done outside the app. Practical types must link to the artifact. */
export function ManualEvidenceForm({ concept, initialType = 'lab' }: { concept: Concept; initialType?: Exclude<EvidenceType, 'retention'> }) {
  const { act } = useStore();
  const [type, setType] = useState<Exclude<EvidenceType, 'retention'>>(initialType);
  const [score, setScore] = useState(80);
  const [passed, setPassed] = useState(true);
  const [hintMax, setHintMax] = useState(0);
  const [aiAssisted, setAiAssisted] = useState(false);
  const [passesOwnTests, setPassesOwnTests] = useState(false);
  const [withinTimeBox, setWithinTimeBox] = useState(false);
  const [improvementPct, setImprovementPct] = useState('');
  const [alternatives, setAlternatives] = useState(0);
  const [artifactRef, setArtifactRef] = useState('');
  const [notes, setNotes] = useState('');
  const [confidence, setConfidence] = useState<number | null>(null);
  const a = useAction();

  const submit = () =>
    a.run(() =>
      act(
        api.post(`/concepts/${concept.id}/evidence`, {
          type,
          score: score / 100,
          passed,
          hintMax,
          aiAssisted,
          passesOwnTests,
          withinTimeBox,
          improvementPct: improvementPct.trim() ? Number(improvementPct) : null,
          alternativesConsidered: alternatives,
          artifactRef: artifactRef.trim() || null,
          confidenceBefore: confidence,
          notes,
        }),
        'Evidence recorded',
      ),
    );

  return (
    <div className="stack">
      <div className="cols-2">
        <Field label="Evidence type">
          <select value={type} onChange={(e) => setType(e.target.value as typeof type)}>
            {(Object.keys(TYPE_LABEL) as (keyof typeof TYPE_LABEL)[]).map((t) => (
              <option key={t} value={t}>
                {TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label={`Score: ${score}%`}>
          <input type="range" min={0} max={100} step={5} value={score} onChange={(e) => setScore(Number(e.target.value))} />
        </Field>
        <Field label="Artifact (link or reference)" hint="Required for lab, implementation, debugging, optimization, ADR and transfer.">
          <input type="text" value={artifactRef} onChange={(e) => setArtifactRef(e.target.value)} />
        </Field>
        <Field label="Highest hint used">
          <select value={hintMax} onChange={(e) => setHintMax(Number(e.target.value))}>
            {[0, 1, 2, 3, 4, 5].map((h) => (
              <option key={h} value={h}>
                H{h}
                {h >= 4 ? ' (assisted)' : ''}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="row">
        <label className="check">
          <input type="checkbox" checked={passed} onChange={(e) => setPassed(e.target.checked)} />
          <span>Passed</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={aiAssisted} onChange={(e) => setAiAssisted(e.target.checked)} />
          <span>AI-assisted</span>
        </label>
        {(type === 'implementation' || type === 'transfer') && (
          <label className="check">
            <input type="checkbox" checked={passesOwnTests} onChange={(e) => setPassesOwnTests(e.target.checked)} />
            <span>Passes my own tests</span>
          </label>
        )}
        {type === 'debug' && (
          <label className="check">
            <input type="checkbox" checked={withinTimeBox} onChange={(e) => setWithinTimeBox(e.target.checked)} />
            <span>Diagnosed within the time box</span>
          </label>
        )}
      </div>
      {type === 'optimization' && (
        <Field label="Measured improvement (%)">
          <input type="number" value={improvementPct} onChange={(e) => setImprovementPct(e.target.value)} />
        </Field>
      )}
      {type === 'adr' && (
        <Field label="Alternatives considered">
          <input type="number" min={0} max={20} value={alternatives} onChange={(e) => setAlternatives(Number(e.target.value))} />
        </Field>
      )}
      <ConfidencePicker value={confidence} onChange={setConfidence} />
      <Field label="Notes (optional)">
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <div>
        <button type="button" className="btn primary" onClick={submit} disabled={a.pending}>
          Record evidence
        </button>
      </div>
      <ErrorBox error={a.error} />
    </div>
  );
}

/** Stage 10: explain without notes, self-score on the rubric (or import an AI examiner's scores after the attempt). */
export function TeachbackForm({ concept }: { concept: Concept }) {
  const { act, ws } = useStore();
  const [text, setText] = useState('');
  const [recordingUrl, setRecordingUrl] = useState('');
  const [notesUsed, setNotesUsed] = useState(false);
  const [confidence, setConfidence] = useState<number | null>(null);
  const [rubric, setRubric] = useState<Record<string, number>>(Object.fromEntries(TEACHBACK_RUBRIC.map((k) => [k, 2])));
  const [aiScored, setAiScored] = useState(false);
  const [pasted, pasteProps] = usePasteFlag();
  const [feedback, setFeedback] = useState<{ weakSentence: string; followUpQuestion: string; misconceptionsFound: string[] } | null>(null);
  const a = useAction();
  const examiner = ws.prompts.find((p) => p.id === 'teachback-examiner') ?? promptById('teachback-examiner');

  const submit = () =>
    a.run(async () => {
      const r = await act(
        api.post<{ passed: boolean }>(`/concepts/${concept.id}/teachback`, {
          text,
          recordingUrl: recordingUrl.trim() || null,
          notesUsed,
          rubric,
          aiScored,
          confidenceBefore: confidence,
          pasted,
        }),
      );
      setText('');
      setFeedback(null);
      setAiScored(false);
      return r;
    });

  return (
    <div className="stack">
      <ConfidencePicker value={confidence} onChange={setConfidence} />
      <Field label="Your explanation" hint="Explain it to a smart colleague who doesn't know it. No notes. Type or transcribe what you said.">
        <textarea rows={8} value={text} onChange={(e) => setText(e.target.value)} {...pasteProps} />
      </Field>
      {pasted && <div className="callout warn small">Pasted text detected: a teach-back must be your own words. It will be marked unverified.</div>}
      <Field label="Recording link (optional)">
        <input type="url" value={recordingUrl} onChange={(e) => setRecordingUrl(e.target.value)} />
      </Field>
      <label className="check">
        <input type="checkbox" checked={notesUsed} onChange={(e) => setNotesUsed(e.target.checked)} />
        <span>I looked at notes while explaining (it won’t count for Level 2)</span>
      </label>
      {examiner && text.trim() && (
        <details className="sheet">
          <summary>Score it with the teach-back examiner (after your attempt)</summary>
          <div style={{ marginTop: 10 }}>
            <PromptBridge
              template={examiner}
              concept={concept}
              stage={10}
              compact
              importLabel="Use these scores"
              onImport={async (raw) => {
                const v = validateOutput('teachback', raw);
                if (!v.ok) throw new Error(v.errors.join('; '));
                setRubric(v.data.scores);
                setAiScored(true);
                setFeedback({ weakSentence: v.data.weakSentence, followUpQuestion: v.data.followUpQuestion, misconceptionsFound: v.data.misconceptionsFound });
              }}
            />
            <p className="tiny muted">Tip: open Inputs and paste your explanation into {'{{learnerInput}}'}.</p>
          </div>
        </details>
      )}
      {feedback && (
        <div className="callout small">
          {feedback.weakSentence && (
            <div>
              <strong>Weakest sentence:</strong> {feedback.weakSentence}
            </div>
          )}
          {feedback.followUpQuestion && (
            <div>
              <strong>Follow-up:</strong> {feedback.followUpQuestion}
            </div>
          )}
          {feedback.misconceptionsFound.length > 0 && (
            <div>
              <strong>Misconceptions:</strong> {feedback.misconceptionsFound.join('; ')}
            </div>
          )}
        </div>
      )}
      <fieldset className="sheet tight" style={{ border: '1px solid var(--rule)' }}>
        <legend className="small" style={{ fontWeight: 600, padding: '0 4px' }}>
          Rubric (0–4){aiScored ? ' · from the examiner' : ' · self-scored'}
        </legend>
        <div className="cols-2">
          {TEACHBACK_RUBRIC.map((k) => (
            <label key={k} className="field">
              <span>
                {k}: <span className="mono">{rubric[k]}</span>
              </span>
              <input type="range" min={0} max={4} step={1} value={rubric[k]} onChange={(e) => setRubric({ ...rubric, [k]: Number(e.target.value) })} />
            </label>
          ))}
        </div>
      </fieldset>
      <div>
        <button type="button" className="btn primary" onClick={submit} disabled={a.pending || !text.trim()}>
          Record teach-back
        </button>
      </div>
      <ErrorBox error={a.error} />
    </div>
  );
}

interface AssessmentResult {
  score: number;
  passed: boolean;
  wrong: { questionId: string; errorType: string }[];
  routes: { errorType: string; stage: StageId }[];
}

/** Stage 11: confidence first, then the questions, then an AI-free practical. */
export function AssessmentPanel({ concept }: { concept: Concept }) {
  const { act, ws } = useStore();
  const [confidence, setConfidence] = useState<number | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [practical, setPractical] = useState({ attempted: false, passed: false, passesOwnTests: false, pasted: false, minutes: 0, artifactRef: '' });
  const [result, setResult] = useState<AssessmentResult | null>(null);
  const a = useAction();
  const assessment = concept.assessment;
  const generator = ws.prompts.find((p) => p.id === 'mastery-assessment') ?? promptById('mastery-assessment');

  if (!assessment) {
    return (
      <div className="stack">
        <p className="small muted measure">
          This concept has no assessment yet. Preparing the questions happens before Stage 11, so the prompt below runs under Stage 10’s AI rules; taking the assessment stays AI-free. Verify the answer key, then import it.
        </p>
        {generator && (
          <PromptBridge
            template={generator}
            concept={concept}
            stage={10}
            compact
            importLabel="Import assessment"
            onImport={async (raw) => {
              await act(api.post(`/concepts/${concept.id}/assessment/import`, { raw }), 'Assessment imported');
            }}
          />
        )}
      </div>
    );
  }

  if (result) {
    return (
      <div className="stack">
        <div className={result.passed ? 'callout good' : 'callout warn'}>
          <h4>
            {result.passed ? 'Passed' : 'Not yet'}: {pct(result.score)} (pass mark {pct(assessment.passMark)})
          </h4>
          <p className="small">Your confidence and score are now on the calibration chart.</p>
        </div>
        {result.routes.length > 0 && (
          <div className="stack">
            <h4>Routed back for remediation</h4>
            <ul className="bullets small">
              {result.routes.map((r) => (
                <li key={r.errorType}>
                  {r.errorType} errors → <Link to={`/concepts/${concept.id}?stage=${r.stage}`}>stage {String(r.stage).padStart(2, '0')} ({stageDef(r.stage).name})</Link>
                </li>
              ))}
            </ul>
          </div>
        )}
        {result.wrong.length > 0 && (
          <details>
            <summary className="small">Review the questions you missed</summary>
            <ul className="bullets small">
              {result.wrong.map((w) => {
                const q = assessment.questions.find((x) => x.id === w.questionId);
                return q ? (
                  <li key={q.id}>
                    <strong>
                      <InlineCode text={q.prompt} />
                    </strong> Answer: {q.options[q.correctIndex]}. {q.explanation}
                  </li>
                ) : null;
              })}
            </ul>
          </details>
        )}
        <div>
          <button type="button" className="btn" onClick={() => { setResult(null); setAnswers({}); setConfidence(null); }}>
            Take it again later
          </button>
        </div>
      </div>
    );
  }

  const ready = confidence != null;
  const allAnswered = assessment.questions.every((q) => answers[q.id] != null);
  const submit = () =>
    a.run(async () => {
      const r = await act(
        api.post<AssessmentResult>(`/concepts/${concept.id}/assessment`, {
          answers,
          confidence,
          practical: practical.attempted
            ? { passed: practical.passed, passesOwnTests: practical.passesOwnTests, pasted: practical.pasted, minutes: practical.minutes, artifactRef: practical.artifactRef.trim() || null }
            : undefined,
        }),
        'Assessment recorded',
      );
      setResult(r);
    });

  return (
    <div className="stack">
      <div className="callout info small">
        <span className="lock">AI-free</span> Closed book, no AI. Rate your confidence first — the questions appear once you have.
      </div>
      <ConfidencePicker value={confidence} onChange={setConfidence} />
      {ready && (
        <>
          <ol className="stack" style={{ paddingLeft: 20 }}>
            {assessment.questions.map((q) => (
              <li key={q.id}>
                <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
                  <legend style={{ fontWeight: 500, marginBottom: 4 }}>
                    <InlineCode text={q.prompt} />
                  </legend>
                  {q.options.map((o, i) => (
                    <label key={i} className="check">
                      <input type="radio" name={`aq-${q.id}`} checked={answers[q.id] === i} onChange={() => setAnswers({ ...answers, [q.id]: i })} />
                      <span>
                      <InlineCode text={o} />
                    </span>
                    </label>
                  ))}
                </fieldset>
              </li>
            ))}
          </ol>
          <fieldset className="sheet tight" style={{ border: '1px solid var(--rule)' }}>
            <legend className="small" style={{ fontWeight: 600, padding: '0 4px' }}>
              Practical: {assessment.practical.title} ({assessment.practical.timeBoxMin} min)
            </legend>
            <RichText className="small" text={assessment.practical.prompt} />
            <label className="check">
              <input type="checkbox" checked={practical.attempted} onChange={(e) => setPractical({ ...practical, attempted: e.target.checked })} />
              <span>I did the practical</span>
            </label>
            {practical.attempted && (
              <div className="stack">
                <div className="row">
                  <label className="check">
                    <input type="checkbox" checked={practical.passed} onChange={(e) => setPractical({ ...practical, passed: e.target.checked })} />
                    <span>It works</span>
                  </label>
                  <label className="check">
                    <input type="checkbox" checked={practical.passesOwnTests} onChange={(e) => setPractical({ ...practical, passesOwnTests: e.target.checked })} />
                    <span>Passes my own tests</span>
                  </label>
                  <label className="check">
                    <input type="checkbox" checked={practical.pasted} onChange={(e) => setPractical({ ...practical, pasted: e.target.checked })} />
                    <span>Some code was pasted</span>
                  </label>
                </div>
                <div className="cols-2">
                  <Field label="Minutes taken">
                    <input type="number" min={0} max={600} value={practical.minutes} onChange={(e) => setPractical({ ...practical, minutes: Number(e.target.value) })} />
                  </Field>
                  <Field label="Link to the work (optional)">
                    <input type="text" value={practical.artifactRef} onChange={(e) => setPractical({ ...practical, artifactRef: e.target.value })} />
                  </Field>
                </div>
              </div>
            )}
          </fieldset>
          <div className="row">
            <button type="button" className="btn primary" disabled={!allAnswered || a.pending} onClick={submit}>
              Submit assessment
            </button>
            {!allAnswered && (
              <span className="small muted">
                {Object.keys(answers).length} of {assessment.questions.length} answered
              </span>
            )}
          </div>
        </>
      )}
      <ErrorBox error={a.error} />
    </div>
  );
}

/** A delayed retention check: answer closed-book, then record honestly whether it held. */
export function DelayedCheckForm({ task }: { task: Task }) {
  const { act, toast } = useStore();
  const [answer, setAnswer] = useState('');
  const [score, setScore] = useState(80);
  const [passed, setPassed] = useState<boolean | null>(null);
  const [result, setResult] = useState<{ passed: boolean; effectiveLevel: number; previousLevel: number } | null>(null);
  const a = useAction();
  if (result)
    return (
      <div className={result.passed ? 'callout good small' : 'callout warn small'}>
        {result.passed
          ? `Held after the delay. Level ${result.effectiveLevel} confirmed.`
          : `Did not hold. Effective level ${result.previousLevel} → ${result.effectiveLevel}; a remediation task has been added. Your history is kept.`}
      </div>
    );
  return (
    <div className="stack">
      <p className="small">{task.detail}</p>
      <Field label="Your answer (closed book)">
        <textarea rows={4} value={answer} onChange={(e) => setAnswer(e.target.value)} />
      </Field>
      {answer.trim() && (
        <>
          <p className="small muted">Now check it against your own notes or the source. Did it hold?</p>
          <Field label={`How much was right: ${score}%`}>
            <input type="range" min={0} max={100} step={5} value={score} onChange={(e) => setScore(Number(e.target.value))} />
          </Field>
          <Segmented
            label="Result"
            value={passed === null ? 'unset' : passed ? 'pass' : 'fail'}
            onChange={(v) => setPassed(v === 'pass')}
            options={[
              { value: 'pass', label: 'It held' },
              { value: 'fail', label: 'It didn’t hold' },
            ]}
          />
          <div>
            <button
              type="button"
              className="btn primary"
              disabled={passed === null || a.pending}
              onClick={() =>
                a.run(async () => {
                  const r = await act(api.post<{ passed: boolean; effectiveLevel: number; previousLevel: number }>(`/tasks/${task.id}/delayed-check`, { passed, score: score / 100 }));
                  // The check closes, so this form leaves the page: say what happened in a toast as well.
                  toast(
                    r.passed
                      ? `Delayed check held. Level ${r.effectiveLevel} confirmed.`
                      : `Delayed check did not hold. Effective level ${r.previousLevel} → ${r.effectiveLevel}; a remediation task was added.`,
                  );
                  setResult(r);
                })
              }
            >
              Record check
            </button>
          </div>
        </>
      )}
      <ErrorBox error={a.error} />
    </div>
  );
}
