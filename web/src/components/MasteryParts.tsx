import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  LEVELS,
  RUBRIC_DIMENSIONS,
  checkLevelClaim,
  evidenceCountsFor,
  rubricProfile,
  type Concept,
  type Evidence,
  type Level,
  type LevelClaimResult,
} from '@utmos/shared';
import { api } from '../api';
import { useAction, useStore } from '../store';
import { ErrorBox, LevelBadge, fmtDate, pct } from './ui';

export function LevelsTable({ current, target }: { current?: Level; target?: Level }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Level</th>
            <th>Name</th>
            <th>Evidence required</th>
          </tr>
        </thead>
        <tbody>
          {LEVELS.map((l) => (
            <tr key={l.level} aria-current={l.level === current ? 'true' : undefined} style={l.level === current ? { background: 'var(--accent-soft)' } : undefined}>
              <td>
                <LevelBadge level={l.level} />
              </td>
              <td>
                {l.name}
                {l.level === current && <span className="chip info"> you are here</span>}
                {l.level === target && l.level !== current && <span className="chip"> target</span>}
              </td>
              <td className="small">{l.evidence}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Ask the engine whether a level can be marked. It explains exactly what is missing. */
export function LevelClaim({ concept }: { concept: Concept }) {
  const { ws, act } = useStore();
  const [level, setLevel] = useState<Level>(Math.min(7, Math.max(1, concept.effectiveLevel + 1)) as Level);
  const [result, setResult] = useState<LevelClaimResult | null>(null);
  const a = useAction();
  const preview = checkLevelClaim(
    ws.evidence.filter((e) => e.conceptId === concept.id),
    level,
  );
  return (
    <div className="stack">
      <div className="row">
        <label className="field" style={{ minWidth: 220 }}>
          <span>Mark this concept as</span>
          <select value={level} onChange={(e) => { setLevel(Number(e.target.value) as Level); setResult(null); }}>
            {LEVELS.slice(1).map((l) => (
              <option key={l.level} value={l.level}>
                L{l.level} {l.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn primary"
          style={{ alignSelf: 'end' }}
          disabled={a.pending}
          onClick={() => a.run(async () => setResult((await act(api.post<{ result: LevelClaimResult }>(`/concepts/${concept.id}/level-claim`, { level }))).result))}
        >
          Mark level {level}
        </button>
      </div>
      {result && !result.ok && (
        <div className="errorbox" role="alert">
          <strong>
            Level {result.level} can’t be marked yet: the evidence isn’t there. Earned level: {result.earned}.
          </strong>
          <ul>
            {result.reasons.map((r, i) => (
              <li key={i} style={{ whiteSpace: 'pre-wrap', listStyle: r.startsWith('  •') ? 'none' : undefined }}>
                {r.trim()}
              </li>
            ))}
          </ul>
        </div>
      )}
      {result?.ok && (
        <div className="callout good" role="status">
          Level {result.level} confirmed by your evidence.
        </div>
      )}
      {!result && (
        <p className="small muted">
          {preview.ok ? `Your evidence supports Level ${level}.` : `Missing evidence for level${preview.missingLevels.length > 1 ? 's' : ''} ${preview.missingLevels.join(', ')}.`} Levels are never self-declared: the claim is checked against recorded evidence.
        </p>
      )}
      <ErrorBox error={a.error} />
    </div>
  );
}

const TYPE_NAME: Record<Evidence['type'], string> = {
  quiz: 'Quiz',
  teachback: 'Teach-back',
  lab: 'Guided lab',
  implementation: 'Implementation',
  debug: 'Debugging',
  optimization: 'Optimization',
  adr: 'Decision record',
  transfer: 'Transfer',
  retention: 'Delayed check',
};

/** Evidence timeline: the motivation surface. AI-assisted entries are hatched, never hidden. */
export function EvidenceTimeline({ evidence, showConcept = false, limit = 40 }: { evidence: Evidence[]; showConcept?: boolean; limit?: number }) {
  const { ws } = useStore();
  const name = (id: string) => ws.concepts.find((c) => c.id === id)?.name ?? 'Deleted concept';
  const rows = [...evidence].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, limit);
  if (!rows.length) return <p className="small muted">No evidence yet. Evidence comes from quizzes, teach-backs, labs, implementations, debugging and delayed checks.</p>;
  return (
    <ol className="plain" style={{ borderLeft: '2px solid var(--rule)', paddingLeft: 0 }}>
      {rows.map((e) => {
        const counts = evidenceCountsFor(e);
        return (
          <li key={e.id} className={e.aiAssisted ? 'hatched' : ''} style={{ padding: '8px 0 8px 14px', position: 'relative' }}>
            <div className="row between">
              <span className="row" style={{ gap: 8 }}>
                {e.type === 'retention' && e.checksLevel != null ? (
                  <LevelBadge level={e.checksLevel} title={`Re-checks level ${e.checksLevel}`} />
                ) : (
                  <LevelBadge level={e.level} title={`Toward level ${e.level}`} />
                )}
                <strong className="small">
                  {TYPE_NAME[e.type]}
                  {showConcept && (
                    <>
                      {' · '}
                      <Link to={`/concepts/${e.conceptId}?tab=mastery`}>{name(e.conceptId)}</Link>
                    </>
                  )}
                </strong>
                <span className={e.passed ? 'chip good' : 'chip bad'}>{e.passed ? 'passed' : 'not passed'}</span>
                <span className="mono small">{pct(e.score)}</span>
              </span>
              <span className="tiny muted">{fmtDate(e.date)}</span>
            </div>
            <div className="tiny muted">
              {counts.note}
              {e.hintMax > 0 && ` · highest hint H${e.hintMax}`}
              {e.confidenceBefore != null && ` · confidence ${e.confidenceBefore}/5`}
              {e.type === 'retention' && e.checksLevel != null && ` · re-checks L${e.checksLevel}${e.delayDays ? ` after ${Math.round(e.delayDays)} days` : ''}`}
              {e.notes ? ` · ${e.notes}` : ''}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function RubricProfileView({ evidence }: { evidence: Evidence[] }) {
  const profile = rubricProfile(evidence);
  return (
    <div className="table-wrap">
      <table aria-label="Rubric profile">
        <thead>
          <tr>
            <th>Dimension</th>
            <th>Score (0–4)</th>
            <th>From</th>
          </tr>
        </thead>
        <tbody>
          {RUBRIC_DIMENSIONS.map((d) => {
            const p = profile[d];
            return (
              <tr key={d}>
                <td className="small">{d}</td>
                <td style={{ minWidth: 140 }}>
                  {p.score == null ? (
                    <span className="small muted">no evidence</span>
                  ) : (
                    <span className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
                      <span className="bar-track" style={{ flex: 1, minWidth: 60 }}>
                        <span className="bar-fill" style={{ display: 'block', width: `${(p.score / 4) * 100}%`, background: 'var(--l4)' }} />
                      </span>
                      <span className="mono small">{p.score.toFixed(1)}</span>
                    </span>
                  )}
                </td>
                <td className="tiny muted">{p.date ? fmtDate(p.date) : ''}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
