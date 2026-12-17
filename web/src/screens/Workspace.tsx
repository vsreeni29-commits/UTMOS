import { useEffect } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { LEVELS, STAGE_IDS, stageProgress, type ConceptStatus, type Level, type StageId } from '@utmos/shared';
import { api, download } from '../api';
import { useAction, useStore } from '../store';
import { ConfirmButton, ErrorBox, LevelBadge } from '../components/ui';
import { StagesTab } from './concept/StagesTab';
import { MapPanel } from './concept/MapPanel';
import { PracticeTab } from './concept/PracticeTab';
import { MasteryTab } from './concept/MasteryTab';
import { CardsTab } from './concept/CardsTab';

const TABS = [
  { id: 'stages', label: 'Stages' },
  { id: 'map', label: 'Map' },
  { id: 'practice', label: 'Practice' },
  { id: 'mastery', label: 'Mastery' },
  { id: 'cards', label: 'Cards' },
] as const;
type TabId = (typeof TABS)[number]['id'];

export function WorkspaceScreen() {
  const { id } = useParams();
  const { ws, act } = useStore();
  const nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const concept = ws.concepts.find((c) => c.id === id);
  const edit = useAction();

  const stageParam = params.get('stage');
  const tab: TabId = stageParam != null ? 'stages' : ((params.get('tab') as TabId) ?? 'stages');
  const stage = (stageParam != null && STAGE_IDS.includes(Number(stageParam) as StageId) ? Number(stageParam) : concept?.currentStage ?? 0) as StageId;

  useEffect(() => {
    if (stageParam != null) document.getElementById('stage-h')?.scrollIntoView({ block: 'nearest' });
  }, [stageParam]);

  if (!concept)
    return (
      <div className="page">
        <h1>Concept not found</h1>
        <p className="muted">
          It may have been deleted. <Link to="/concepts">Back to concepts</Link>
        </p>
      </div>
    );

  const go = (next: Record<string, string>) => setParams(next, { replace: false });
  const progress = stageProgress(concept);
  const parent = concept.parentId ? ws.concepts.find((c) => c.id === concept.parentId) : null;
  const patch = (body: Record<string, unknown>) => edit.run(() => act(api.patch(`/concepts/${concept.id}`, body)));

  return (
    <div className="page stack-lg" style={{ maxWidth: 1180 }}>
      <header className="page-head">
        <div className="stack" style={{ gap: 4 }}>
          <div className="small muted">
            <Link to="/concepts">Concepts</Link> / {concept.domain}
            {parent && (
              <>
                {' '}
                / <Link to={`/concepts/${parent.id}`}>{parent.name}</Link>
              </>
            )}
          </div>
          <h1 className="row" style={{ gap: 10 }}>
            {concept.name} <LevelBadge level={concept.effectiveLevel} />
          </h1>
          <p className="small">
            {concept.objective} <span className="muted">· {progress.complete}/{progress.total} stages complete</span>
            {concept.isDemo && <span className="chip"> demo</span>}
          </p>
        </div>
        <div className="row">
          <label className="field">
            <span>Target</span>
            <select value={concept.targetLevel} onChange={(e) => patch({ targetLevel: Number(e.target.value) as Level })}>
              {LEVELS.slice(1).map((l) => (
                <option key={l.level} value={l.level}>
                  L{l.level} {l.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Status</span>
            <select value={concept.status} onChange={(e) => patch({ status: e.target.value as ConceptStatus })}>
              <option value="active">Active</option>
              <option value="paused">Paused</option>
              <option value="archived">Archived</option>
            </select>
          </label>
          <details style={{ alignSelf: 'end' }}>
            <summary className="btn small quiet">More</summary>
            <div className="sheet tight stack" style={{ position: 'absolute', zIndex: 5, marginTop: 4, minWidth: 220 }}>
              <button type="button" className="btn small" onClick={() => download(`/export/concept/${concept.id}`)}>
                Export as Markdown
              </button>
              <ConfirmButton
                confirmLabel="Delete for good"
                onConfirm={() =>
                  edit.run(async () => {
                    await act(api.del(`/concepts/${concept.id}`), 'Concept deleted');
                    nav('/concepts');
                  })
                }
              >
                Delete concept
              </ConfirmButton>
            </div>
          </details>
        </div>
      </header>
      <ErrorBox error={edit.error} />

      <nav className="tabs" aria-label="Concept sections">
        {TABS.map((t) => (
          <a
            key={t.id}
            href={`?tab=${t.id}`}
            className={tab === t.id ? 'active' : ''}
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              go({ tab: t.id });
            }}
          >
            {t.label}
          </a>
        ))}
      </nav>

      {tab === 'stages' && <StagesTab concept={concept} stage={stage} onStage={(s) => go({ stage: String(s) })} />}
      {tab === 'map' && <MapPanel concept={concept} />}
      {tab === 'practice' && (
        <PracticeTab concept={concept} exerciseId={params.get('exercise')} onExercise={(eid) => go(eid ? { tab: 'practice', exercise: eid } : { tab: 'practice' })} />
      )}
      {tab === 'mastery' && <MasteryTab concept={concept} />}
      {tab === 'cards' && <CardsTab concept={concept} />}
    </div>
  );
}
