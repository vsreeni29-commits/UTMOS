import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force';
import { LEVELS, dashboardSummary, isDue, levelGap, type Concept } from '@utmos/shared';
import { useStore } from '../store';
import { LevelBars, ReviewTrend } from '../components/Charts';
import { LevelBadge, Segmented, pct } from '../components/ui';

interface N extends SimulationNodeDatum {
  id: string;
  c: Concept;
}
interface E extends SimulationLinkDatum<N> {
  type: 'prereq' | 'related';
}

function closure(goal: Concept, all: Map<string, Concept>): Set<string> {
  const seen = new Set<string>([goal.id]);
  const stack = [...goal.prereqIds];
  while (stack.length) {
    const id = stack.pop()!;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...(all.get(id)?.prereqIds ?? []));
  }
  return seen;
}

export function GraphScreen() {
  const { ws, now } = useStore();
  const tz = ws.settings.timezone || 'UTC';
  const nav = useNavigate();
  const summary = useMemo(() => dashboardSummary(ws, now), [ws, now]);
  const [view, setView] = useState<'graph' | 'list'>(ws.concepts.length > 150 ? 'list' : 'graph');
  const [domain, setDomain] = useState('');
  const [minLevel, setMinLevel] = useState(0);
  const [dueOnly, setDueOnly] = useState(false);
  const [goal, setGoal] = useState('');
  const [hover, setHover] = useState<string | null>(null);

  const byId = useMemo(() => new Map(ws.concepts.map((c) => [c.id, c])), [ws.concepts]);
  const dueBy = useMemo(() => {
    const m = new Map<string, number>();
    for (const k of ws.cards) if (isDue(k, now, tz)) m.set(k.conceptId, (m.get(k.conceptId) ?? 0) + 1);
    return m;
  }, [ws.cards, now, tz]);
  const domains = useMemo(() => [...new Set(ws.concepts.map((c) => c.domain))].sort(), [ws.concepts]);

  const visible = useMemo(() => {
    const goalSet = goal && byId.get(goal) ? closure(byId.get(goal)!, byId) : null;
    return ws.concepts.filter(
      (c) =>
        c.status !== 'archived' &&
        (!domain || c.domain === domain) &&
        c.effectiveLevel >= minLevel &&
        (!dueOnly || (dueBy.get(c.id) ?? 0) > 0) &&
        (!goalSet || goalSet.has(c.id)),
    );
  }, [ws.concepts, domain, minLevel, dueOnly, goal, byId, dueBy]);

  // Layout is computed once per visible set (300 ticks off-screen), so it stays still while you read it.
  const layout = useMemo(() => {
    const ids = new Set(visible.map((c) => c.id));
    const nodes: N[] = visible.map((c) => ({ id: c.id, c }));
    const links: E[] = [];
    for (const c of visible) {
      for (const p of c.prereqIds) if (ids.has(p)) links.push({ source: p, target: c.id, type: 'prereq' });
      for (const r of c.relatedIds) if (ids.has(r) && c.id < r) links.push({ source: c.id, target: r, type: 'related' });
      if (c.parentId && ids.has(c.parentId) && !c.prereqIds.includes(c.parentId)) links.push({ source: c.parentId, target: c.id, type: 'related' });
    }
    // Small graphs get room for their labels; large ones pack tighter and hide labels until hover.
    const dense = nodes.length > 60;
    const sim = forceSimulation(nodes)
      .force('link', forceLink<N, E>(links).id((d) => d.id).distance((l) => (dense ? 50 : l.type === 'prereq' ? 120 : 150)).strength(0.5))
      .force('charge', forceManyBody().strength(nodes.length > 120 ? -60 : dense ? -160 : -520))
      .force('x', forceX(0).strength(dense ? 0.05 : 0.03))
      .force('y', forceY(0).strength(dense ? 0.07 : 0.06))
      .force('collide', forceCollide<N>((n) => (dense ? 12 : Math.min(90, 20 + Math.min(n.c.name.length, 28) * 2.6))).strength(0.9))
      .stop();
    for (let i = 0; i < 300; i++) sim.tick();
    const xs = nodes.map((n) => n.x ?? 0);
    const ys = nodes.map((n) => n.y ?? 0);
    const pad = 90;
    let minX = Math.min(...xs) - pad;
    let minY = Math.min(...ys) - pad;
    let w = Math.max(...xs) - minX + pad;
    let h = Math.max(...ys) - minY + pad;
    // Keep a small graph close to 1:1 so labels stay at their real size instead of being scaled up.
    const minW = 900;
    const minH = 460;
    if (w < minW) {
      minX -= (minW - w) / 2;
      w = minW;
    }
    if (h < minH) {
      minY -= (minH - h) / 2;
      h = minH;
    }
    return { nodes, links, box: `${minX} ${minY} ${w} ${h}` };
  }, [visible]);

  const showLabels = layout.nodes.length <= 60;
  const radius = (c: Concept) => 7 + c.importance * 1.6;
  const hovered = hover ? byId.get(hover) : null;

  return (
    <div className="page stack-lg" style={{ maxWidth: 1180 }}>
      <div className="page-head">
        <div>
          <h1>Graph & dashboard</h1>
          <p>Fill shows effective level; a thicker border means further from target; a ring means reviews are due. Solid arrows are prerequisites, dashed lines are related.</p>
        </div>
      </div>

      <div className="tiles">
        <div className="tile">
          <div className="v">{pct(summary.retentionRate)}</div>
          <div className="k">Retention, last 30 days</div>
        </div>
        <div className="tile">
          <div className="v">{summary.calibrationGap == null ? '—' : `${summary.calibrationGap > 0 ? '+' : ''}${Math.round(summary.calibrationGap * 100)} pts`}</div>
          <div className="k">Calibration gap: confidence minus score ({summary.calibrationVerdict})</div>
        </div>
        <div className="tile">
          <div className="v">{summary.evidenceThisWeek}</div>
          <div className="k">Evidence this week</div>
        </div>
        <div className="tile">
          <div className="v">{summary.stalled.length}</div>
          <div className="k">Stalled 14+ days</div>
        </div>
        <div className="tile">
          <div className="v">{summary.blocking.length}</div>
          <div className="k">Prerequisites blocking goals</div>
        </div>
      </div>

      <section className="stack" aria-labelledby="g-h">
        <div className="row between">
          <h2 id="g-h">Knowledge graph</h2>
          <Segmented
            label="View"
            value={view}
            onChange={setView}
            options={[
              { value: 'graph' as const, label: 'Graph' },
              { value: 'list' as const, label: 'List' },
            ]}
          />
        </div>
        <div className="row" role="group" aria-label="Filters">
          <select aria-label="Domain" value={domain} onChange={(e) => setDomain(e.target.value)}>
            <option value="">All domains</option>
            {domains.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
          <select aria-label="Minimum level" value={minLevel} onChange={(e) => setMinLevel(Number(e.target.value))}>
            {LEVELS.map((l) => (
              <option key={l.level} value={l.level}>
                {l.level === 0 ? 'Any level' : `L${l.level} and above`}
              </option>
            ))}
          </select>
          <select aria-label="Goal" value={goal} onChange={(e) => setGoal(e.target.value)}>
            <option value="">Any goal</option>
            {ws.concepts.map((c) => (
              <option key={c.id} value={c.id}>
                Path to {c.name}
              </option>
            ))}
          </select>
          <label className="check">
            <input type="checkbox" checked={dueOnly} onChange={(e) => setDueOnly(e.target.checked)} />
            <span>Reviews due</span>
          </label>
          <span className="small muted">{visible.length} shown</span>
        </div>

        {view === 'graph' ? (
          <div className="graph-box" onMouseLeave={() => setHover(null)}>
            {visible.length === 0 ? (
              <div className="empty">No concepts match these filters.</div>
            ) : (
              <svg viewBox={layout.box} role="img" aria-label={`Knowledge graph of ${visible.length} concepts. Use the list view for a readable table.`} style={{ maxHeight: 620 }}>
                <defs>
                  <marker id="arrow" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                    <path d="M0,0 L10,5 L0,10 z" fill="var(--ink-2)" />
                  </marker>
                </defs>
                {layout.links.map((l, i) => {
                  const s = l.source as N;
                  const t = l.target as N;
                  const dx = (t.x ?? 0) - (s.x ?? 0);
                  const dy = (t.y ?? 0) - (s.y ?? 0);
                  const d = Math.hypot(dx, dy) || 1;
                  const rt = radius(t.c) + 4;
                  return (
                    <line
                      key={i}
                      x1={s.x}
                      y1={s.y}
                      x2={(t.x ?? 0) - (dx / d) * rt}
                      y2={(t.y ?? 0) - (dy / d) * rt}
                      stroke={l.type === 'prereq' ? 'var(--ink-2)' : 'var(--ink-3)'}
                      strokeWidth={l.type === 'prereq' ? 1.5 : 1}
                      strokeDasharray={l.type === 'related' ? '4 4' : undefined}
                      markerEnd={l.type === 'prereq' ? 'url(#arrow)' : undefined}
                      opacity={hover && s.id !== hover && t.id !== hover ? 0.25 : 1}
                    />
                  );
                })}
                {layout.nodes.map((n) => {
                  const r = radius(n.c);
                  const gap = levelGap(n.c);
                  const due = dueBy.get(n.id) ?? 0;
                  return (
                    <g
                      key={n.id}
                      transform={`translate(${n.x},${n.y})`}
                      style={{ cursor: 'pointer' }}
                      onMouseEnter={() => setHover(n.id)}
                      onClick={() => nav(`/concepts/${n.id}`)}
                      opacity={hover && hover !== n.id ? 0.75 : 1}
                    >
                      <circle r={r + 10} fill="transparent" />
                      {due > 0 && <circle r={r + 5} fill="none" stroke="var(--warn)" strokeWidth={2} strokeDasharray="3 2" />}
                      <circle r={r} fill={`var(--l${n.c.effectiveLevel})`} stroke="var(--ink)" strokeWidth={gap === 0 ? 1 : 1 + gap * 0.7} />
                      {(showLabels || hover === n.id) && (
                        <text y={r + 16} textAnchor="middle" fontSize={13} fill="var(--ink)" stroke="var(--sheet)" strokeWidth={4} strokeLinejoin="round" paintOrder="stroke">
                          {n.c.name.length > 28 ? `${n.c.name.slice(0, 27)}…` : n.c.name}
                        </text>
                      )}
                    </g>
                  );
                })}
              </svg>
            )}
            {hovered && (
              <div className="sheet tight small" style={{ position: 'absolute', top: 8, left: 8, maxWidth: 280, pointerEvents: 'none' }}>
                <strong>{hovered.name}</strong>
                <div>
                  L{hovered.effectiveLevel} {LEVELS[hovered.effectiveLevel].name} · target L{hovered.targetLevel}
                </div>
                <div className="muted">{dueBy.get(hovered.id) ?? 0} review(s) due · {hovered.domain}</div>
              </div>
            )}
          </div>
        ) : (
          <div className="table-wrap" style={{ maxHeight: 620, overflow: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Concept</th>
                  <th>Level</th>
                  <th className="num">Gap</th>
                  <th className="num">Due</th>
                  <th>Prerequisites</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link to={`/concepts/${c.id}`}>{c.name}</Link>
                      <div className="tiny muted">{c.domain}</div>
                    </td>
                    <td>
                      <LevelBadge level={c.effectiveLevel} />
                    </td>
                    <td className="num">{levelGap(c) || '—'}</td>
                    <td className="num">{dueBy.get(c.id) ?? '—'}</td>
                    <td className="small">{c.prereqIds.map((p) => byId.get(p)?.name).filter(Boolean).join(', ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="legend" aria-label="Legend">
          {LEVELS.map((l) => (
            <span key={l.level}>
              <span className="sw" style={{ background: `var(--l${l.level})`, border: '1px solid var(--rule)' }} />L{l.level}
            </span>
          ))}
          <span>thick border = below target</span>
          <span>dashed ring = reviews due</span>
          <span>→ prerequisite, - - related</span>
        </div>
      </section>

      <div className="cols-2">
        <section className="sheet stack" aria-labelledby="lvl-h">
          <h3 id="lvl-h">Concepts by level</h3>
          <LevelBars counts={summary.byLevel} />
        </section>
        <section className="sheet stack" aria-labelledby="rv-h">
          <h3 id="rv-h">Reviews due vs. completed, 30 days</h3>
          <ReviewTrend data={summary.dueVsCompleted} />
        </section>
      </div>

      <div className="cols-2">
        <section className="sheet stack" aria-labelledby="st-h">
          <h3 id="st-h">Stalled concepts</h3>
          {summary.stalled.length === 0 ? (
            <p className="small muted">Nothing stalled: every active concept below target has evidence from the last 14 days.</p>
          ) : (
            <ul className="bullets small">
              {summary.stalled.map((c) => (
                <li key={c.id}>
                  <Link to={`/concepts/${c.id}`}>{c.name}</Link> — no new evidence for 14+ days. Pick the smallest next stage or pause it.
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="sheet stack" aria-labelledby="bl-h">
          <h3 id="bl-h">Prerequisites blocking goals</h3>
          {summary.blocking.length === 0 ? (
            <p className="small muted">No weak prerequisites under a goal right now.</p>
          ) : (
            <ul className="bullets small">
              {summary.blocking.map((b) => (
                <li key={`${b.goal.id}-${b.prereq.id}`}>
                  <Link to={`/concepts/${b.prereq.id}`}>{b.prereq.name}</Link> (L{b.prereq.effectiveLevel}) blocks <Link to={`/concepts/${b.goal.id}`}>{b.goal.name}</Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
