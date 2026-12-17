import { useState } from 'react';
import { promptById, stageDef, type Concept } from '@utmos/shared';
import { api } from '../../api';
import { useAction, useStore } from '../../store';
import { ErrorBox, pct, InlineCode } from '../../components/ui';
import { PromptBridge } from '../../components/PromptBridge';

/** Stage 0: answer closed-book, get a starting depth and a list of weak prerequisites. */
export function DiagnosticPanel({ concept }: { concept: Concept }) {
  const { act } = useStore();
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [retake, setRetake] = useState(false);
  const submit = useAction();
  const qs = concept.diagnosticQuestions;
  const result = concept.diagnostic;
  const template = promptById('diagnostic');

  if (result && !retake) {
    return (
      <div className="stack">
        <div className="callout good">
          <h4>Diagnostic recorded</h4>
          <p className="small">
            Score {pct(result.score)} · starting depth <strong>{result.depth}</strong> · start at stage{' '}
            <span className="mono">{String(result.startStage).padStart(2, '0')}</span> ({stageDef(result.startStage).name}).
          </p>
          {result.weakPrereqs.length > 0 && (
            <div className="small">
              Weak prerequisites to shore up first:
              <ul className="bullets">
                {result.weakPrereqs.map((w) => (
                  <li key={w}>
                    <InlineCode text={w} />
                  </li>
                ))}
              </ul>
            </div>
          )}
          {result.misconceptionsHit.length > 0 && (
            <div className="small">
              Misconceptions to address:
              <ul className="bullets">
                {result.misconceptionsHit.map((m) => (
                  <li key={m}>
                    <InlineCode text={m} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <div>
          <button type="button" className="btn quiet small" onClick={() => { setAnswers({}); setRetake(true); }}>
            Retake the diagnostic
          </button>
        </div>
      </div>
    );
  }

  const complete = qs.length > 0 && qs.every((q) => answers[q.id] != null);
  return (
    <div className="stack">
      <p className="small muted measure">
        Answer without looking anything up. A low score is useful: it shortens nothing that shouldn’t be shortened.
        {qs.some((q) => q.optionScores) && ' These are self-probe questions until you import a concept-specific diagnostic.'}
      </p>
      <ol className="stack" style={{ paddingLeft: 20 }}>
        {qs.map((q) => (
          <li key={q.id}>
            <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
              <legend style={{ fontWeight: 500, marginBottom: 4 }}>
                <InlineCode text={q.prompt} />
              </legend>
              <div className="stack" style={{ gap: 2 }}>
                {q.options.map((o, i) => (
                  <label key={i} className="check">
                    <input type="radio" name={`dq-${concept.id}-${q.id}`} checked={answers[q.id] === i} onChange={() => setAnswers({ ...answers, [q.id]: i })} />
                    <span>
                      <InlineCode text={o} />
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
          </li>
        ))}
      </ol>
      <div className="row">
        <button
          type="button"
          className="btn primary"
          disabled={!complete || submit.pending}
          onClick={() => submit.run(async () => {
            await act(api.post(`/concepts/${concept.id}/diagnostic`, { answers }), 'Diagnostic recorded');
            setRetake(false);
          })}
        >
          Record diagnostic
        </button>
        {!complete && <span className="small muted">{qs.filter((q) => answers[q.id] != null).length} of {qs.length} answered</span>}
      </div>
      <ErrorBox error={submit.error} />
      {template && (
        <details>
          <summary className="small">Use a concept-specific diagnostic (Prompt Bridge)</summary>
          <div style={{ marginTop: 10 }}>
            <PromptBridge
              template={template}
              concept={concept}
              stage={0}
              compact
              importLabel="Use these questions"
              onImport={async (raw) => {
                await act(api.post(`/concepts/${concept.id}/diagnostic/import`, { raw }), 'Diagnostic questions replaced');
                setAnswers({});
                setRetake(true);
              }}
            />
          </div>
        </details>
      )}
    </div>
  );
}
