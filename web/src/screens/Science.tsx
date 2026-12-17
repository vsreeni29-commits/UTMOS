import { useEffect, useMemo, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { TECHNIQUES, type EvidenceLabel } from '@utmos/shared';

const LABELS: EvidenceLabel[] = ['Strong', 'Moderate', 'Emerging', 'Expert opinion', 'Not supported'];
const LABEL_CLASS: Record<EvidenceLabel, string> = {
  Strong: 'chip good',
  Moderate: 'chip info',
  Emerging: 'chip',
  'Expert opinion': 'chip',
  'Not supported': 'chip bad',
};

export function ScienceScreen() {
  const [label, setLabel] = useState<EvidenceLabel | ''>('');
  const loc = useLocation();
  const list = useMemo(() => TECHNIQUES.filter((t) => !label || t.label === label), [label]);
  useEffect(() => {
    if (loc.hash) document.getElementById(loc.hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, [loc.hash]);

  return (
    <div className="page stack-lg">
      <div className="page-head">
        <div>
          <h1>Science handbook</h1>
          <p>
            Why UTMOS works the way it does. Each technique carries an evidence label. Only the seed references are cited as-is; anything else is marked “citation to verify” — check it before relying on it.
          </p>
        </div>
        <select aria-label="Evidence label" value={label} onChange={(e) => setLabel(e.target.value as EvidenceLabel | '')}>
          <option value="">All labels</option>
          {LABELS.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </div>
      <div className="stack">
        {list.map((t) => (
          <article key={t.id} id={t.id} className="sheet stack" aria-labelledby={`h-${t.id}`} style={{ scrollMarginTop: 16 }}>
            <div className="row between">
              <h2 id={`h-${t.id}`} style={{ fontSize: 19 }}>
                {t.name}
              </h2>
              <span className={LABEL_CLASS[t.label]}>{t.label}</span>
            </div>
            <p className="measure">{t.what}</p>
            <dl className="small measure" style={{ margin: 0 }}>
              <dt className="muted">How UTMOS uses it</dt>
              <dd style={{ margin: '0 0 6px' }}>{t.howUtmos}</dd>
              <dt className="muted">Limitations</dt>
              <dd style={{ margin: '0 0 6px' }}>{t.limitations}</dd>
              {t.conflicts && (
                <>
                  <dt className="muted">Conflicting or mixed findings</dt>
                  <dd style={{ margin: '0 0 6px' }}>{t.conflicts}</dd>
                </>
              )}
              {t.stages.length > 0 && (
                <>
                  <dt className="muted">Stages</dt>
                  <dd className="mono" style={{ margin: 0 }}>
                    {t.stages.map((s) => String(s).padStart(2, '0')).join(' ')}
                  </dd>
                </>
              )}
            </dl>
            {t.references.length > 0 && (
              <details>
                <summary className="small">References ({t.references.length})</summary>
                <ul className="bullets small" style={{ marginTop: 6 }}>
                  {t.references.map((r, i) => (
                    <li key={i}>
                      {r.url ? (
                        <a href={r.url} target="_blank" rel="noreferrer noopener">
                          {r.text}
                        </a>
                      ) : (
                        r.text
                      )}{' '}
                      {r.status === 'verify' && <span className="chip warn">citation to verify</span>}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </article>
        ))}
      </div>
    </div>
  );
}
