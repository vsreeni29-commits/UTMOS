/**
 * Knowledge map: a layered left-to-right DAG. Prerequisite edges are solid arrows; related edges
 * are dashed. Essential nodes are always shown; optional nodes stay collapsed until asked for.
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { canExpand, mapLayers, type KnowledgeMap as KMap, type MapNode } from '@utmos/shared';

const W = 168;
const H = 44;
const GX = 64;
const GY = 18;

function wrap(name: string, max = 22): string[] {
  const words = name.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > max && cur) {
      lines.push(cur);
      cur = w;
    } else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  if (lines.length > 2) return [lines[0], `${lines[1].slice(0, max - 1)}…`];
  return lines;
}

export function KnowledgeMap({ map, onExpand, expanding }: { map: KMap; onExpand?: (nodeId: string) => void; expanding?: string | null }) {
  const [showOptional, setShowOptional] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const optionalCount = map.nodes.filter((n) => !n.essential).length;
  const visible = useMemo(() => map.nodes.filter((n) => n.essential || showOptional), [map.nodes, showOptional]);
  const ids = new Set(visible.map((n) => n.id));
  const edges = map.edges.filter((e) => ids.has(e.from) && ids.has(e.to));

  const layout = useMemo(() => {
    const layers = mapLayers({ nodes: visible, edges });
    const cols = new Map<number, MapNode[]>();
    for (const n of visible) {
      const l = layers.get(n.id) ?? 1;
      cols.set(l, [...(cols.get(l) ?? []), n]);
    }
    const order = [...cols.keys()].sort((a, b) => a - b);
    const pos = new Map<string, { x: number; y: number }>();
    let maxRows = 0;
    order.forEach((l, ci) => {
      const list = cols.get(l)!.sort((a, b) => Number(b.essential) - Number(a.essential) || a.name.localeCompare(b.name));
      maxRows = Math.max(maxRows, list.length);
      list.forEach((n, ri) => pos.set(n.id, { x: 16 + ci * (W + GX), y: 16 + ri * (H + GY) }));
    });
    return { pos, width: 32 + order.length * (W + GX) - GX, height: 32 + maxRows * (H + GY) - GY, columns: order.length };
  }, [visible, edges]);

  const sel = map.nodes.find((n) => n.id === selected) ?? null;

  return (
    <div className="stack">
      <div className="row between">
        <div className="legend">
          <span>
            <svg width="28" height="10" aria-hidden="true"><line x1="0" y1="5" x2="28" y2="5" stroke="currentColor" strokeWidth="1.5" /></svg> prerequisite
          </span>
          <span>
            <svg width="28" height="10" aria-hidden="true"><line x1="0" y1="5" x2="28" y2="5" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 3" /></svg> related
          </span>
          <span>
            <span className="sw" style={{ border: '1.5px solid var(--ink)' }} /> essential
          </span>
          <span>
            <span className="sw" style={{ border: '1.5px dashed var(--ink-3)' }} /> optional
          </span>
          <span>
            <span className="sw" style={{ background: 'var(--l2)' }} /> already known (L2+)
          </span>
        </div>
        {optionalCount > 0 && (
          <button type="button" className="btn small" onClick={() => setShowOptional((v) => !v)} aria-expanded={showOptional}>
            {showOptional ? 'Hide optional nodes' : `Show ${optionalCount} optional node${optionalCount === 1 ? '' : 's'}`}
          </button>
        )}
      </div>
      <div className="graph-box" style={{ overflowX: 'auto' }}>
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          style={{ minWidth: Math.min(layout.width, layout.columns * 150), maxHeight: 640 }}
          role="group"
          aria-label={`Knowledge map with ${visible.length} nodes`}
        >
          <defs>
            <marker id="km-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" fill="var(--ink-2)" />
            </marker>
          </defs>
          {edges.map((e, i) => {
            const a = layout.pos.get(e.from)!;
            const b = layout.pos.get(e.to)!;
            const forward = b.x > a.x;
            const x1 = forward ? a.x + W : a.x + W / 2;
            const y1 = forward ? a.y + H / 2 : a.y + H;
            const x2 = forward ? b.x - 2 : b.x + W / 2;
            const y2 = forward ? b.y + H / 2 : b.y - 2;
            const mx = (x1 + x2) / 2;
            const d = forward ? `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}` : `M${x1},${y1} L${x2},${y2}`;
            return (
              <path
                key={i}
                data-edge={e.type}
                d={d}
                fill="none"
                stroke="var(--ink-2)"
                strokeWidth={1.5}
                strokeDasharray={e.type === 'related' ? '5 4' : undefined}
                markerEnd={e.type === 'prereq' ? 'url(#km-arrow)' : undefined}
                opacity={selected && e.from !== selected && e.to !== selected ? 0.3 : 1}
              />
            );
          })}
          {visible.map((n) => {
            const p = layout.pos.get(n.id)!;
            const lines = wrap(n.name);
            const isSel = n.id === selected;
            return (
              <g
                key={n.id}
                transform={`translate(${p.x},${p.y})`}
                role="button"
                tabIndex={0}
                aria-pressed={isSel}
                aria-label={`${n.name}, ${n.essential ? 'essential' : 'optional'}${n.known ? ', already known' : ''}`}
                onClick={() => setSelected(isSel ? null : n.id)}
                onKeyDown={(ev) => {
                  if (ev.key === 'Enter' || ev.key === ' ') {
                    ev.preventDefault();
                    setSelected(isSel ? null : n.id);
                  }
                }}
                style={{ cursor: 'pointer' }}
              >
                <rect
                  width={W}
                  height={H}
                  rx={5}
                  fill={n.known ? 'var(--l2)' : 'var(--sheet)'}
                  stroke={isSel ? 'var(--accent)' : n.essential ? 'var(--ink)' : 'var(--ink-3)'}
                  strokeWidth={isSel ? 2.5 : 1.5}
                  strokeDasharray={n.essential ? undefined : '4 3'}
                />
                {n.expandedConceptId && <circle cx={W - 9} cy={9} r={3.5} fill="var(--accent)" />}
                <text x={10} y={lines.length === 1 ? H / 2 + 4.5 : H / 2 - 3} fontSize={12.5} fill="var(--ink)" fontFamily="var(--font)">
                  {lines.map((l, i) => (
                    <tspan key={i} x={10} dy={i === 0 ? 0 : 15}>
                      {l}
                    </tspan>
                  ))}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      {sel && (
        <div className="sheet tight stack" aria-live="polite">
          <div className="row between">
            <h4>{sel.name}</h4>
            <span className="row">
              <span className="chip">{sel.dimension}</span>
              <span className="chip">{sel.essential ? 'essential' : 'optional'}</span>
            </span>
          </div>
          {sel.objectives.length > 0 && (
            <ul className="bullets small">
              {sel.objectives.map((o, i) => (
                <li key={i}>{o}</li>
              ))}
            </ul>
          )}
          {sel.expandedConceptId ? (
            <Link to={`/concepts/${sel.expandedConceptId}`}>Open its concept page</Link>
          ) : onExpand ? (
            (() => {
              const can = canExpand(sel);
              return can.ok ? (
                <div>
                  <button type="button" className="btn small" disabled={expanding === sel.id} onClick={() => onExpand(sel.id)}>
                    Expand into its own concept
                  </button>
                  <span className="tiny muted" style={{ marginLeft: 8 }}>
                    Creates a child concept you can decompose in turn.
                  </span>
                </div>
              ) : (
                <p className="small muted">{can.reason}</p>
              );
            })()
          ) : null}
        </div>
      )}
      <details>
        <summary className="small">Map as a list</summary>
        <ul className="bullets small">
          {visible.map((n) => {
            const pre = map.edges.filter((e) => e.to === n.id && e.type === 'prereq').map((e) => map.nodes.find((x) => x.id === e.from)?.name);
            return (
              <li key={n.id}>
                <strong>{n.name}</strong> ({n.essential ? 'essential' : 'optional'}, {n.dimension}){pre.length ? ` — needs ${pre.join(', ')}` : ''}
                {n.known ? ' — already known' : ''}
              </li>
            );
          })}
        </ul>
      </details>
    </div>
  );
}
