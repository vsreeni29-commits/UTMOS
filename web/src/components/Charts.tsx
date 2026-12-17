/**
 * Charts, drawn as plain SVG. Each has a hover/focus tooltip and a table view.
 * Calibration: one series against a dashed "perfect calibration" reference line.
 * Review trend: two series (due, completed) with a legend and direct end labels.
 * Levels: a single series coloured by the sequential mastery ramp.
 */
import { useMemo, useState, type ReactNode } from 'react';
import { LEVELS, type CalibrationPoint } from '@utmos/shared';

function TableToggle({ children, label }: { children: ReactNode; label: string }) {
  return (
    <details style={{ marginTop: 8 }}>
      <summary className="tiny muted">{label}</summary>
      <div className="table-wrap" style={{ maxHeight: 260, overflow: 'auto' }}>
        {children}
      </div>
    </details>
  );
}

interface Tip {
  x: number;
  y: number;
  content: ReactNode;
}

// ---------------- Calibration ----------------

export function CalibrationChart({ points, names }: { points: CalibrationPoint[]; names: Map<string, string> }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const w = 360;
  const h = 240;
  const m = { l: 40, r: 16, t: 12, b: 36 };
  const iw = w - m.l - m.r;
  const ih = h - m.t - m.b;
  const x = (conf: number) => m.l + ((conf - 1) / 4) * iw;
  const y = (v: number) => m.t + (1 - v) * ih;
  const jitter = (i: number) => ((i % 5) - 2) * 4;

  if (!points.length)
    return <p className="muted small">No calibration data yet. Rate your confidence before each assessment; the chart compares it with your score.</p>;

  return (
    <div className="viz" onMouseLeave={() => setTip(null)}>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Calibration: ${points.length} assessments, confidence versus score`}>
        <g className="axis">
          {[0, 0.25, 0.5, 0.75, 1].map((v) => (
            <g key={v}>
              <line className="gridline" x1={m.l} x2={w - m.r} y1={y(v)} y2={y(v)} />
              <text x={m.l - 6} y={y(v) + 4} textAnchor="end">
                {Math.round(v * 100)}%
              </text>
            </g>
          ))}
          {[1, 2, 3, 4, 5].map((c) => (
            <text key={c} x={x(c)} y={h - m.b + 16} textAnchor="middle">
              {c}
            </text>
          ))}
          <text x={m.l + iw / 2} y={h - 4} textAnchor="middle">
            Confidence before (1–5)
          </text>
        </g>
        <line x1={x(1)} y1={y(0)} x2={x(5)} y2={y(1)} stroke="var(--ink-2)" strokeWidth={1.5} strokeDasharray="6 4" />
        {/* Label sits on the lower-left of the diagonal, where points are least likely to land. */}
        <text
          className="lbl"
          x={x(1.35)}
          y={y(0.0875) - 6}
          transform={`rotate(${(Math.atan2(y(1) - y(0), x(5) - x(1)) * 180) / Math.PI} ${x(1.35)} ${y(0.0875) - 6})`}
          paintOrder="stroke"
          stroke="var(--sheet)"
          strokeWidth={3}
        >
          perfect calibration
        </text>
        <text className="lbl" x={x(4.9)} y={y(0.06)} textAnchor="end">
          below the line: overconfident
        </text>
        {points.map((p, i) => {
          const cx = x(p.confidence) + jitter(i);
          const cy = y(p.actual);
          const show = () =>
            setTip({
              x: (cx / w) * 100,
              y: (cy / h) * 100,
              content: (
                <>
                  <strong>{names.get(p.conceptId) ?? 'Concept'}</strong>
                  <div>
                    Confidence {p.confidence}/5, score {Math.round(p.actual * 100)}%
                  </div>
                  <div className="muted">{p.date.slice(0, 10)}</div>
                </>
              ),
            });
          return (
            <g key={p.evidenceId} tabIndex={0} onMouseEnter={show} onFocus={show} onBlur={() => setTip(null)}>
              <circle cx={cx} cy={cy} r={14} fill="transparent" />
              <circle cx={cx} cy={cy} r={5} fill="var(--series-1)" stroke="var(--sheet)" strokeWidth={2} />
            </g>
          );
        })}
      </svg>
      {tip && (
        <div className="tip" style={{ left: `${tip.x}%`, top: `${tip.y}%` }}>
          {tip.content}
        </div>
      )}
      <TableToggle label="Show as table">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Concept</th>
              <th className="num">Confidence</th>
              <th className="num">Expected</th>
              <th className="num">Score</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.evidenceId}>
                <td>{p.date.slice(0, 10)}</td>
                <td>{names.get(p.conceptId) ?? '—'}</td>
                <td className="num">{p.confidence}</td>
                <td className="num">{Math.round(p.expected * 100)}%</td>
                <td className="num">{Math.round(p.actual * 100)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableToggle>
    </div>
  );
}

// ---------------- Reviews due vs completed (30 days) ----------------

export function ReviewTrend({ data }: { data: { day: string; due: number; completed: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const w = 560;
  const h = 200;
  const m = { l: 34, r: 78, t: 12, b: 28 };
  const iw = w - m.l - m.r;
  const ih = h - m.t - m.b;
  const max = Math.max(4, ...data.map((d) => Math.max(d.due, d.completed)));
  const nice = Math.ceil(max / 4) * 4;
  const x = (i: number) => m.l + (data.length <= 1 ? 0 : (i / (data.length - 1)) * iw);
  const y = (v: number) => m.t + (1 - v / nice) * ih;
  const path = (k: 'due' | 'completed') => data.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d[k]).toFixed(1)}`).join(' ');
  const last = data.length - 1;
  const endGap = Math.abs(y(data[last]?.due ?? 0) - y(data[last]?.completed ?? 0));
  const dueY = y(data[last]?.due ?? 0);
  const compY = y(data[last]?.completed ?? 0) + (endGap < 14 ? (y(data[last]?.completed ?? 0) >= dueY ? 14 - endGap : -(14 - endGap)) : 0);

  return (
    <div className="viz" onMouseLeave={() => setHover(null)}>
      <div className="legend" style={{ marginBottom: 6 }}>
        <span>
          <span className="sw" style={{ background: 'var(--series-1)' }} /> due
        </span>
        <span>
          <span className="sw" style={{ background: 'var(--series-2)' }} /> completed
        </span>
      </div>
      <svg
        viewBox={`0 0 ${w} ${h}`}
        role="img"
        aria-label="Reviews due versus completed over the last 30 days"
        onMouseMove={(e) => {
          const r = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const px = ((e.clientX - r.left) / r.width) * w;
          const i = Math.round(((px - m.l) / iw) * (data.length - 1));
          setHover(Math.max(0, Math.min(data.length - 1, i)));
        }}
      >
        <g className="axis">
          {[0, nice / 2, nice].map((v) => (
            <g key={v}>
              <line className="gridline" x1={m.l} x2={m.l + iw} y1={y(v)} y2={y(v)} />
              <text x={m.l - 6} y={y(v) + 4} textAnchor="end">
                {v}
              </text>
            </g>
          ))}
          {data.length > 0 && (
            <>
              <text x={x(0)} y={h - 8} textAnchor="start">
                {data[0].day.slice(5)}
              </text>
              <text x={x(last)} y={h - 8} textAnchor="end">
                {data[last].day.slice(5)}
              </text>
            </>
          )}
        </g>
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={m.t} y2={m.t + ih} stroke="var(--ink-3)" strokeWidth={1} />}
        <path d={path('due')} fill="none" stroke="var(--series-1)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        <path d={path('completed')} fill="none" stroke="var(--series-2)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {data.length > 0 && (
          <>
            <text className="lbl" x={x(last) + 8} y={dueY + 4}>
              due {data[last].due}
            </text>
            <text className="lbl" x={x(last) + 8} y={compY + 4}>
              done {data[last].completed}
            </text>
          </>
        )}
        {hover != null && (
          <>
            <circle cx={x(hover)} cy={y(data[hover].due)} r={4} fill="var(--series-1)" stroke="var(--sheet)" strokeWidth={2} />
            <circle cx={x(hover)} cy={y(data[hover].completed)} r={4} fill="var(--series-2)" stroke="var(--sheet)" strokeWidth={2} />
          </>
        )}
      </svg>
      {hover != null && (
        <div className="tip" style={{ left: `${(x(hover) / w) * 100}%`, top: `${(m.t / h) * 100 + 8}%` }}>
          <strong>{data[hover].day}</strong>
          <div>Due {data[hover].due}</div>
          <div>Completed {data[hover].completed}</div>
        </div>
      )}
      <TableToggle label="Show as table">
        <table>
          <thead>
            <tr>
              <th>Day</th>
              <th className="num">Due</th>
              <th className="num">Completed</th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.day}>
                <td>{d.day}</td>
                <td className="num">{d.due}</td>
                <td className="num">{d.completed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableToggle>
    </div>
  );
}

// ---------------- Concepts by level ----------------

export function LevelBars({ counts }: { counts: number[] }) {
  const [tip, setTip] = useState<number | null>(null);
  const max = Math.max(1, ...counts);
  const w = 360;
  const rowH = 24;
  const h = counts.length * rowH + 8;
  const labelW = 34;
  const iw = w - labelW - 40;
  const total = useMemo(() => counts.reduce((a, b) => a + b, 0), [counts]);
  return (
    <div className="viz" onMouseLeave={() => setTip(null)}>
      <svg viewBox={`0 0 ${w} ${h}`} role="img" aria-label={`Concepts by effective level, ${total} concepts`}>
        {counts.map((n, l) => {
          const y = 4 + l * rowH;
          const bw = (n / max) * iw;
          return (
            <g key={l} tabIndex={0} onMouseEnter={() => setTip(l)} onFocus={() => setTip(l)} onBlur={() => setTip(null)}>
              <rect x={0} y={y} width={w} height={rowH} fill="transparent" />
              <text className="lbl" x={0} y={y + 15} fontFamily="var(--mono)">
                L{l}
              </text>
              {n > 0 && <path d={`M${labelW},${y + 4} h${Math.max(0, bw - 4)} a4,4 0 0 1 4,4 v8 a4,4 0 0 1 -4,4 h${-Math.max(0, bw - 4)} z`} fill={`var(--l${l})`} />}
              <text className="lbl" x={labelW + bw + 6} y={y + 15}>
                {n}
              </text>
            </g>
          );
        })}
      </svg>
      {tip != null && (
        <div className="tip" style={{ left: '50%', top: `${((4 + tip * rowH) / h) * 100}%` }}>
          <strong>
            L{tip} {LEVELS[tip].name}
          </strong>
          <div>{counts[tip]} concept(s)</div>
        </div>
      )}
    </div>
  );
}
