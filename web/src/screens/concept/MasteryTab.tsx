import { useMemo } from 'react';
import { LEVELS, calibrationPoints, calibrationSummary, effectiveLevel, type Concept } from '@utmos/shared';
import { useStore } from '../../store';
import { CalibrationChart } from '../../components/Charts';
import { EvidenceTimeline, LevelClaim, LevelsTable, RubricProfileView } from '../../components/MasteryParts';
import { LevelBadge, fmtDate, relDays } from '../../components/ui';
import { AssessmentPanel, DelayedCheckForm, ManualEvidenceForm, TeachbackForm } from './EvidenceForms';

export function MasteryTab({ concept }: { concept: Concept }) {
  const { ws, now } = useStore();
  const evidence = useMemo(() => ws.evidence.filter((e) => e.conceptId === concept.id), [ws.evidence, concept.id]);
  const points = useMemo(() => calibrationPoints(evidence), [evidence]);
  const cal = calibrationSummary(points);
  const eff = effectiveLevel(evidence);
  const names = useMemo(() => new Map(ws.concepts.map((c) => [c.id, c.name])), [ws.concepts]);
  const checks = ws.tasks.filter((t) => t.conceptId === concept.id && t.kind === 'delayed-check' && !t.doneAt).sort((a, b) => a.due.localeCompare(b.due));
  const remediation = ws.tasks.filter((t) => t.conceptId === concept.id && t.kind === 'remediation' && !t.doneAt);

  return (
    <div className="stack-lg">
      <section className="split">
        <div className="stack">
          <div className="row" style={{ gap: 16 }}>
            <div>
              <div className="tiny muted">Effective level</div>
              <div className="row" style={{ gap: 8 }}>
                <LevelBadge level={concept.effectiveLevel} />
                <strong>{LEVELS[concept.effectiveLevel].name}</strong>
              </div>
            </div>
            <div>
              <div className="tiny muted">Earned by evidence</div>
              <LevelBadge level={eff.earned} />
            </div>
            <div>
              <div className="tiny muted">Target</div>
              <LevelBadge level={concept.targetLevel} />
            </div>
          </div>
          {eff.decayedBy && (
            <div className="callout warn small">
              A delayed check on {fmtDate(eff.decayedBy.date)} did not hold, so the effective level is lowered to {eff.effective} until you pass a new check or record fresh evidence. Earned level {eff.earned} stays in your history.
            </div>
          )}
          <LevelClaim concept={concept} />
        </div>
        <div className="stack">
          <h3>Calibration</h3>
          <p className="small muted">
            {cal.verdict === 'insufficient'
              ? 'Rate your confidence before assessments to see how well it predicts your score.'
              : cal.verdict === 'overconfident'
                ? `Overconfident: on average your confidence is ${Math.round((cal.gap ?? 0) * 100)} points above your score.`
                : cal.verdict === 'underconfident'
                  ? 'Underconfident: you score better than you expect.'
                  : 'Well calibrated: confidence matches results.'}
          </p>
          <CalibrationChart points={points} names={names} />
        </div>
      </section>

      {(checks.length > 0 || remediation.length > 0) && (
        <section className="stack" aria-labelledby="checks-h">
          <h3 id="checks-h">Delayed checks and remediation</h3>
          {checks.map((t) => (
            <div key={t.id} className="sheet stack">
              <div className="row between">
                <strong>{t.title}</strong>
                <span className={Date.parse(t.due) <= now.getTime() ? 'chip warn' : 'chip'}>due {relDays(t.due, now)}</span>
              </div>
              {Date.parse(t.due) <= now.getTime() + 86_400_000 ? <DelayedCheckForm task={t} /> : <p className="small muted">Not due yet: the point is to check after a real delay.</p>}
            </div>
          ))}
          {remediation.map((t) => (
            <div key={t.id} className="callout warn small">
              <strong>{t.title}</strong> {t.detail}
            </div>
          ))}
        </section>
      )}

      <section className="stack" aria-labelledby="ev-h">
        <h3 id="ev-h">Evidence</h3>
        <EvidenceTimeline evidence={evidence} />
      </section>

      <div className="cols-2">
        <section className="stack" aria-labelledby="rub-h">
          <h3 id="rub-h">Rubric profile</h3>
          <RubricProfileView evidence={evidence} />
        </section>
        <section className="stack" aria-labelledby="hist-h">
          <h3 id="hist-h">Level history</h3>
          {concept.levelHistory.length === 0 ? (
            <p className="small muted">No level changes yet.</p>
          ) : (
            <ol className="plain stack">
              {[...concept.levelHistory].reverse().map((h, i) => (
                <li key={i} className="small">
                  <span className="mono muted">{h.at.slice(0, 10)}</span> <span className={h.kind === 'decay' || h.kind === 'claim-blocked' ? 'chip warn' : 'chip'}>{h.kind}</span> {h.reason}
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>

      <details className="sheet">
        <summary>Take the assessment (stage 11)</summary>
        <div style={{ marginTop: 12 }}>
          <AssessmentPanel concept={concept} />
        </div>
      </details>
      <details className="sheet">
        <summary>Record a teach-back (stage 10)</summary>
        <div style={{ marginTop: 12 }}>
          <TeachbackForm concept={concept} />
        </div>
      </details>
      <details className="sheet">
        <summary>Record other evidence</summary>
        <div style={{ marginTop: 12 }}>
          <ManualEvidenceForm concept={concept} />
        </div>
      </details>
      <details>
        <summary className="small">What each level requires</summary>
        <div style={{ marginTop: 8 }}>
          <LevelsTable current={concept.effectiveLevel} target={concept.targetLevel} />
        </div>
      </details>
    </div>
  );
}
