import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { calibrationPoints, calibrationSummary, type Level } from '@utmos/shared';
import { useStore } from '../store';
import { CalibrationChart } from '../components/Charts';
import { EvidenceTimeline, LevelsTable } from '../components/MasteryParts';
import { LevelBadge, pct, relDays } from '../components/ui';

export function MasteryScreen() {
  const { ws, now } = useStore();
  const points = useMemo(() => calibrationPoints(ws.evidence), [ws.evidence]);
  const cal = calibrationSummary(points);
  const names = useMemo(() => new Map(ws.concepts.map((c) => [c.id, c.name])), [ws.concepts]);
  const checks = ws.tasks.filter((t) => t.kind === 'delayed-check' && !t.doneAt).sort((a, b) => a.due.localeCompare(b.due));
  const assisted = ws.evidence.filter((e) => e.aiAssisted).length;

  return (
    <div className="page stack-lg">
      <div className="page-head">
        <div>
          <h1>Mastery & evidence</h1>
          <p>Levels move only on evidence. Time spent, pages read and videos watched never raise a level.</p>
        </div>
      </div>

      <div className="split">
        <section className="sheet stack" aria-labelledby="cal-h">
          <h2 id="cal-h">Confidence vs. results</h2>
          <p className="small muted">
            {cal.verdict === 'insufficient'
              ? 'No confidence ratings yet.'
              : `Calibration gap over the last ${cal.n}: ${cal.gap! > 0 ? '+' : ''}${Math.round(cal.gap! * 100)} points (${cal.verdict}).`}
            {cal.verdict === 'overconfident' && ' Your confidence runs ahead of your results: schedule an extra delayed check before trusting it.'}
          </p>
          <CalibrationChart points={points} names={names} />
        </section>
        <section className="sheet stack" aria-labelledby="dc-h">
          <h2 id="dc-h">Delayed checks</h2>
          {checks.length === 0 ? (
            <p className="small muted">None scheduled. A check is booked 30 days after level-qualifying evidence.</p>
          ) : (
            <ul className="plain stack">
              {checks.map((t) => (
                <li key={t.id} className="row between">
                  <span className="small">
                    {t.conceptId ? <Link to={`/concepts/${t.conceptId}?tab=mastery`}>{names.get(t.conceptId) ?? 'Concept'}</Link> : 'Concept'}
                    {t.checksLevel != null && <> · L{t.checksLevel}</>}
                  </span>
                  <span className={Date.parse(t.due) <= now.getTime() ? 'chip warn' : 'chip'}>due {relDays(t.due, now)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="stack" aria-labelledby="lv-h">
        <h2 id="lv-h">Concepts by level</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Concept</th>
                <th>Effective</th>
                <th>Target</th>
                <th className="num">Evidence</th>
                <th className="num">Mean score</th>
              </tr>
            </thead>
            <tbody>
              {[...ws.concepts]
                .sort((a, b) => b.effectiveLevel - a.effectiveLevel || a.name.localeCompare(b.name))
                .map((c) => {
                  const ev = ws.evidence.filter((e) => e.conceptId === c.id);
                  const mean = ev.length ? ev.reduce((s, e) => s + e.score, 0) / ev.length : null;
                  return (
                    <tr key={c.id}>
                      <td>
                        <Link to={`/concepts/${c.id}?tab=mastery`}>{c.name}</Link>
                      </td>
                      <td>
                        <LevelBadge level={c.effectiveLevel} />
                      </td>
                      <td>
                        <LevelBadge level={c.targetLevel as Level} />
                      </td>
                      <td className="num">{ev.length}</td>
                      <td className="num">{pct(mean)}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="stack" aria-labelledby="tl-h">
        <div className="row between">
          <h2 id="tl-h">Evidence timeline</h2>
          {assisted > 0 && <span className="small muted">Hatched entries were AI-assisted ({assisted}).</span>}
        </div>
        <EvidenceTimeline evidence={ws.evidence} showConcept limit={60} />
      </section>

      <section className="stack" aria-labelledby="lt-h">
        <h2 id="lt-h">The levels</h2>
        <LevelsTable />
      </section>
    </div>
  );
}
