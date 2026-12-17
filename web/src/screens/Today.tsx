import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BUDGETS,
  MODE_INFO,
  dayKey,
  detectAnomalies,
  dueTasks,
  generatePlan,
  type PlanStep,
  type Session,
  type SessionMode,
} from '@utmos/shared';
import { api } from '../api';
import { useAction, useStore } from '../store';
import { ErrorBox, Segmented, fmtDay, relDays } from '../components/ui';

const nearestBudget = (m: number) => BUDGETS.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a), BUDGETS[0]);

export function TodayScreen() {
  const { ws, now, act } = useStore();
  const tz = ws.settings.timezone || 'UTC';
  const [budget, setBudget] = useState<number>(nearestBudget(ws.settings.dailyBudgetMin));
  const [mode, setMode] = useState<SessionMode>(ws.settings.defaultMode);
  const plan = useMemo(() => generatePlan({ ws, now, budgetMin: budget, mode }), [ws, now, budget, mode]);
  const tasks = useMemo(() => dueTasks(ws.tasks, now, tz), [ws.tasks, now, tz]);
  const anomalies = useMemo(() => detectAnomalies(ws, now), [ws, now]);
  const today = dayKey(now, tz);
  const session = [...ws.sessions].reverse().find((s) => dayKey(s.date, tz) === today && !s.endedAt) ?? null;
  const conceptName = (id?: string | null) => ws.concepts.find((c) => c.id === id)?.name;
  const start = useAction();
  const recovery = useAction();
  const taskAct = useAction();

  const startSession = () =>
    start.run(() =>
      act(api.post('/sessions', { budgetMin: budget, mode, plannedSteps: plan.steps, recovery: plan.recovery.active }), 'Session started'),
    );

  const acceptRecovery = () => recovery.run(() => act(api.post('/recovery/accept'), 'Re-entry plan accepted. The backlog is spread out.'));

  const rec = plan.recovery;
  const backlog = rec.schedule.reduce((a, b) => a + b.load, 0);

  return (
    <div className="page stack-lg">
      <div className="page-head">
        <div>
          <h1>Today</h1>
          <p>
            {now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}.{' '}
            {plan.dueCount > 0 ? `${plan.dueCount} review${plan.dueCount === 1 ? '' : 's'} due today.` : 'No reviews due.'}
            {tasks.length > 0 && ` ${tasks.length} task${tasks.length === 1 ? '' : 's'} waiting.`}
          </p>
        </div>
      </div>

      {rec.active && (
        <section className="callout info stack" aria-labelledby="rec-h">
          <h2 id="rec-h" style={{ fontSize: 19 }}>
            Welcome back after {rec.gapDays} days
          </h2>
          <p className="measure">{rec.message}</p>
          <div className="row" style={{ alignItems: 'flex-start', gap: 24 }}>
            <div>
              <div className="tiny muted">Today’s load</div>
              <div style={{ fontSize: 26, fontWeight: 600 }}>
                {plan.dueCount} <span className="small muted">of up to {rec.dailyCap} a day</span>
              </div>
            </div>
            {rec.schedule.length > 1 && (
              <div className="table-wrap" style={{ minWidth: 220 }}>
                <table aria-label="Recovery schedule">
                  <thead>
                    <tr>
                      <th>Day</th>
                      <th className="num">Reviews</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rec.schedule.slice(0, 7).map((d) => (
                      <tr key={d.day}>
                        <td>{d.day === today ? 'Today' : fmtDay(d.day)}</td>
                        <td className="num">{d.load}</td>
                      </tr>
                    ))}
                    {rec.schedule.length > 7 && (
                      <tr>
                        <td colSpan={2} className="muted small">
                          + {rec.schedule.length - 7} more days
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
          <p className="small muted">
            {backlog} overdue card{backlog === 1 ? '' : 's'} in total. Nothing is lost; the most important cards closest to being forgotten come first.
          </p>
          <div className="row">
            <button type="button" className="btn primary" onClick={acceptRecovery} disabled={recovery.pending}>
              Accept re-entry plan
            </button>
          </div>
          <ErrorBox error={recovery.error} />
        </section>
      )}

      {plan.nextBest && <NextBest step={plan.nextBest} conceptName={conceptName(plan.nextBest.conceptId)} />}

      <div className="split">
        <section className="sheet stack" aria-labelledby="plan-h">
          <div className="row between">
            <h2 id="plan-h">Session plan</h2>
            <span className="mono small muted">{plan.totalMinutes} min</span>
          </div>
          {!session && (
            <>
              <div className="stack">
                <div>
                  <div className="label">Time available</div>
                  <Segmented
                    label="Time available"
                    value={budget}
                    onChange={setBudget}
                    options={BUDGETS.map((b) => ({ value: b as number, label: `${b} min` }))}
                  />
                </div>
                <div>
                  <div className="label">Mode</div>
                  <Segmented
                    label="Session mode"
                    value={mode}
                    onChange={setMode}
                    options={(Object.keys(MODE_INFO) as SessionMode[]).map((m) => ({ value: m, label: MODE_INFO[m].label }))}
                  />
                  <p className="small muted" style={{ marginTop: 4 }}>
                    {MODE_INFO[mode].description}
                  </p>
                </div>
              </div>
              <PlanList steps={plan.steps} />
              {plan.steps.length === 0 && (
                <p className="muted">
                  Nothing to plan yet. <Link to="/concepts/new">Add a concept</Link> to get a plan.
                </p>
              )}
              <div className="row">
                <button type="button" className="btn primary" disabled={!plan.steps.length || start.pending} onClick={startSession}>
                  Start session
                </button>
              </div>
              <ErrorBox error={start.error} />
            </>
          )}
          {session && <ActiveSession session={session} />}
        </section>

        <aside className="stack">
          <section className="sheet stack" aria-labelledby="tasks-h">
            <h3 id="tasks-h">Checks and remediation</h3>
            {tasks.length === 0 && <p className="small muted">No delayed checks or remediation tasks are due.</p>}
            <ul className="plain stack">
              {tasks.map((t) => (
                <li key={t.id} className="stack" style={{ gap: 4 }}>
                  <div className="row between">
                    <span className={t.kind === 'delayed-check' ? 'chip info' : 'chip warn'}>{t.kind === 'delayed-check' ? 'Delayed check' : 'Remediation'}</span>
                    <span className="tiny muted">due {relDays(t.due, now)}</span>
                  </div>
                  <strong className="small">{t.title}</strong>
                  <span className="small muted">{t.detail}</span>
                  <div className="row">
                    {t.conceptId && (
                      <Link
                        className="btn small"
                        to={
                          t.kind === 'delayed-check'
                            ? `/concepts/${t.conceptId}?tab=mastery`
                            : `/concepts/${t.conceptId}${t.stage != null ? `?stage=${t.stage}` : ''}`
                        }
                      >
                        {t.kind === 'delayed-check' ? 'Take the check' : 'Open the stage'}
                      </Link>
                    )}
                    {t.kind === 'remediation' && (
                      <button
                        type="button"
                        className="btn quiet small"
                        onClick={() => taskAct.run(() => act(api.post(`/tasks/${t.id}/done`, { done: true }), 'Marked done'))}
                      >
                        Mark done
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            <ErrorBox error={taskAct.error} />
          </section>

          {anomalies.length > 0 && (
            <section className="sheet stack" aria-labelledby="anom-h">
              <h3 id="anom-h">Worth a look</h3>
              <ul className="plain stack">
                {anomalies.slice(0, 5).map((a) => (
                  <li key={a.id} className="stack" style={{ gap: 2 }}>
                    <strong className="small">{a.title}</strong>
                    <span className="small muted">{a.detail}</span>
                    <Link className="small" to={a.href}>
                      {a.action}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}

function NextBest({ step, conceptName }: { step: PlanStep; conceptName?: string }) {
  return (
    <section className="next-best" aria-labelledby="nb-h">
      <div className="small muted">Next best action{conceptName ? ` · ${conceptName}` : ''}</div>
      <h2 id="nb-h">{step.title}</h2>
      <p className="small muted measure">{step.why}</p>
      {step.href && (
        <Link className="btn primary" to={step.href} style={{ marginTop: 10 }}>
          Do it now
        </Link>
      )}
    </section>
  );
}

function PlanList({ steps, done, onToggle }: { steps: PlanStep[]; done?: Set<string>; onToggle?: (id: string) => void }) {
  return (
    <ol className="plain plan">
      {steps.map((s, i) => (
        <li key={s.id} className={done?.has(s.id) ? 'done' : ''}>
          {onToggle ? (
            <input type="checkbox" aria-label={`Done: ${s.title}`} checked={done?.has(s.id) ?? false} onChange={() => onToggle(s.id)} style={{ marginTop: 4 }} />
          ) : (
            <span className="mono small muted">{String(i + 1).padStart(2, '0')}</span>
          )}
          <div>
            <div className="title">{s.href ? <Link to={s.href}>{s.title}</Link> : s.title}</div>
            <div className="small muted">{s.why}</div>
          </div>
          <span className="min">{s.minutes} min</span>
        </li>
      ))}
    </ol>
  );
}

function ActiveSession({ session }: { session: Session }) {
  const { act } = useStore();
  const [notes, setNotes] = useState(session.notes);
  const a = useAction();
  const done = new Set(session.completedSteps);
  const toggle = (id: string) => {
    const next = done.has(id) ? session.completedSteps.filter((x) => x !== id) : [...session.completedSteps, id];
    void a.run(() => act(api.patch(`/sessions/${session.id}`, { completedSteps: next })));
  };
  const end = () => a.run(() => act(api.patch(`/sessions/${session.id}`, { notes, end: true }), 'Session ended'));
  return (
    <div className="stack">
      <p className="small muted">
        {MODE_INFO[session.mode].label} session, {session.budgetMin} min. Tick steps as you finish them.
      </p>
      <PlanList steps={session.plannedSteps} done={done} onToggle={toggle} />
      <label className="field">
        <span>Session notes</span>
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What surprised you? What is the next first step?" />
      </label>
      <div className="row">
        <button type="button" className="btn primary" onClick={end} disabled={a.pending}>
          End session
        </button>
        <span className="small muted">
          {done.size} of {session.plannedSteps.length} steps done
        </span>
      </div>
      <ErrorBox error={a.error} />
    </div>
  );
}
