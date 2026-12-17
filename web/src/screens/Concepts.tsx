import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { LEVELS, isDue, lastEvidenceAt, stageProgress, stageDef } from '@utmos/shared';
import { useStore } from '../store';
import { Empty, LevelBadge, relDays } from '../components/ui';

export function ConceptsScreen() {
  const { ws, now } = useStore();
  const tz = ws.settings.timezone || 'UTC';
  const [q, setQ] = useState('');
  const [domain, setDomain] = useState('');
  const [status, setStatus] = useState('active');
  const domains = useMemo(() => [...new Set(ws.concepts.map((c) => c.domain))].sort(), [ws.concepts]);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return ws.concepts
      .filter((c) => (!status || c.status === status) && (!domain || c.domain === domain) && (!needle || c.name.toLowerCase().includes(needle)))
      .map((c) => {
        const due = ws.cards.filter((k) => k.conceptId === c.id && isDue(k, now, tz)).length;
        const last = lastEvidenceAt(ws, c);
        return { c, due, last, progress: stageProgress(c) };
      })
      .sort((a, b) => b.c.importance - a.c.importance || a.c.name.localeCompare(b.c.name));
  }, [ws, q, status, domain, now, tz]);

  return (
    <div className="page stack-lg">
      <div className="page-head">
        <div>
          <h1>Concepts</h1>
          <p>Every concept has a lifecycle (stages 0–13), a knowledge map, practice, evidence and cards.</p>
        </div>
        <Link className="btn primary" to="/concepts/new">
          Add a concept
        </Link>
      </div>
      <div className="row" role="search">
        <input type="search" placeholder="Search concepts" aria-label="Search concepts" value={q} onChange={(e) => setQ(e.target.value)} style={{ maxWidth: 240 }} />
        <select aria-label="Domain" value={domain} onChange={(e) => setDomain(e.target.value)}>
          <option value="">All domains</option>
          {domains.map((d) => (
            <option key={d}>{d}</option>
          ))}
        </select>
        <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="paused">Paused</option>
          <option value="archived">Archived</option>
        </select>
      </div>
      {rows.length === 0 ? (
        <Empty>
          {ws.concepts.length === 0 ? (
            <>
              No concepts yet. <Link to="/concepts/new">Add your first concept</Link> — UTMOS will diagnose where to start.
            </>
          ) : (
            'No concepts match these filters.'
          )}
        </Empty>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Concept</th>
                <th>Level</th>
                <th>Stage</th>
                <th className="num">Due</th>
                <th>Last evidence</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ c, due, last, progress }) => (
                <tr key={c.id}>
                  <td>
                    <Link to={`/concepts/${c.id}`}>
                      <strong>{c.name}</strong>
                    </Link>
                    <div className="tiny muted">
                      {c.domain}
                      {c.parentId ? ` · part of ${ws.concepts.find((p) => p.id === c.parentId)?.name ?? 'another concept'}` : ''}
                    </div>
                  </td>
                  <td>
                    <span className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                      <LevelBadge level={c.effectiveLevel} />
                      <span className="tiny muted" title={`Target: ${LEVELS[c.targetLevel].name}`}>
                        of L{c.targetLevel}
                      </span>
                    </span>
                  </td>
                  <td>
                    <span className="mono small">{String(c.currentStage).padStart(2, '0')}</span> <span className="small">{stageDef(c.currentStage).name}</span>
                    <div className="tiny muted">
                      {progress.complete}/{progress.total} complete
                    </div>
                  </td>
                  <td className="num">{due || '—'}</td>
                  <td className="small">{last ? relDays(new Date(last).toISOString(), now) : <span className="muted">none</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
