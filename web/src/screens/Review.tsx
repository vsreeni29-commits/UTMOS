import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  RATING_LABEL,
  buildQueue,
  computeRecovery,
  currentRetrievability,
  dayKey,
  formatInterval,
  interleave,
  previewIntervals,
  settingsToScheduleOptions,
  type Card,
  type Rating,
} from '@utmos/shared';
import { api } from '../api';
import { useAction, useStore } from '../store';
import { ErrorBox, Segmented, RichText } from '../components/ui';
import { Mermaid, isMermaid } from '../components/Mermaid';
import { DrawPad } from '../components/DrawPad';

type QueueMode = 'due' | 'interleaved' | 'cumulative' | 'recovery';

const TYPE_LABEL: Record<Card['type'], string> = {
  qa: 'Question',
  predict: 'Predict the output',
  explain: 'Explain why',
  diagram: 'Reconstruct the diagram',
  implement: 'Implement from memory',
  debug: 'Find the bug',
};

const ANSWER_FIRST = new Set<Card['type']>(['predict', 'explain', 'diagram', 'implement', 'debug']);

export function ReviewScreen() {
  const { ws, now } = useStore();
  const [params, setParams] = useSearchParams();
  const tz = ws.settings.timezone || 'UTC';
  const recovery = useMemo(() => computeRecovery(ws, now), [ws, now]);
  const conceptFilter = params.get('concept');
  const focusCard = params.get('card');
  const initialMode = (params.get('mode') as QueueMode) || (recovery.active ? 'recovery' : 'due');
  const [mode, setMode] = useState<QueueMode>(initialMode);

  // The queue is fixed when a round starts so rating a card doesn't reshuffle what's left.
  const buildRound = useCallback((): string[] => {
    const reviewedToday = ws.reviewLogs.filter((l) => dayKey(l.reviewedAt, tz) === dayKey(now, tz)).length;
    let cards: Card[];
    if (mode === 'recovery') {
      const byId = new Map(ws.cards.map((c) => [c.id, c]));
      cards = recovery.todayCardIds.map((id) => byId.get(id)!).filter(Boolean);
    } else if (mode === 'cumulative') {
      const eligible = new Set(ws.concepts.filter((c) => c.effectiveLevel >= 2).map((c) => c.id));
      cards = interleave(
        ws.cards
          .filter((c) => eligible.has(c.conceptId) && !c.suspended && c.fsrs.state !== 'new')
          .sort((a, b) => currentRetrievability(a, now) - currentRetrievability(b, now))
          .slice(0, 12),
      );
    } else {
      cards = buildQueue(ws.cards, now, {
        timezone: tz,
        maxReviews: recovery.active ? recovery.dailyCap : ws.settings.maxReviewsPerDay,
        maxNew: ws.settings.newCardsPerDay,
        reviewedTodayCount: reviewedToday,
        conceptIds: conceptFilter ? [conceptFilter] : undefined,
      });
      if (mode === 'interleaved') cards = interleave(cards);
    }
    const ids = cards.map((c) => c.id);
    if (focusCard && ws.cards.some((c) => c.id === focusCard)) return [focusCard, ...ids.filter((x) => x !== focusCard)];
    return ids;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, conceptFilter, focusCard]);

  const [queue, setQueue] = useState<string[]>(() => buildRound());
  const [pos, setPos] = useState(0);
  const [stats, setStats] = useState({ done: 0, again: 0 });
  useEffect(() => {
    setQueue(buildRound());
    setPos(0);
    setStats({ done: 0, again: 0 });
  }, [buildRound]);

  const card = ws.cards.find((c) => c.id === queue[pos]) ?? null;
  const concept = card ? ws.concepts.find((c) => c.id === card.conceptId) : null;
  const remaining = Math.max(0, queue.length - pos);

  const changeMode = (m: QueueMode) => {
    setMode(m);
    const p = new URLSearchParams(params);
    p.set('mode', m);
    p.delete('card');
    setParams(p, { replace: true });
  };

  return (
    <div className="page stack-lg" style={{ maxWidth: 820 }}>
      <div className="page-head">
        <div>
          <h1>Review</h1>
          <p>
            {remaining > 0 ? `${remaining} card${remaining === 1 ? '' : 's'} in this round.` : 'Nothing left in this round.'}{' '}
            {stats.done > 0 && `${stats.done} reviewed, ${stats.again} to see again.`}
            {conceptFilter && (
              <>
                {' '}
                Showing one concept. <Link to="/review">Show all</Link>
              </>
            )}
          </p>
        </div>
        <Segmented
          label="Review set"
          value={mode}
          onChange={changeMode}
          options={[
            { value: 'due' as QueueMode, label: 'Due' },
            { value: 'interleaved' as QueueMode, label: 'Interleaved' },
            { value: 'cumulative' as QueueMode, label: 'Cumulative quiz' },
            ...(recovery.active ? [{ value: 'recovery' as QueueMode, label: 'Re-entry' }] : []),
          ]}
        />
      </div>
      {mode === 'recovery' && (
        <p className="callout info small">
          Re-entry set: the {recovery.todayCardIds.length} highest-priority overdue cards (importance × forgetting risk), capped at {recovery.dailyCap} for today.
        </p>
      )}
      {mode === 'cumulative' && (
        <p className="callout info small">Cumulative quiz: a mixed set from every concept at Level 2 or above, weakest recall first. Ratings still update the schedule.</p>
      )}
      {card ? (
        <ReviewCard
          key={`${card.id}-${pos}`}
          card={card}
          conceptName={concept?.name ?? 'Concept'}
          onRated={(rating, interval) => {
            setStats((s) => ({ done: s.done + 1, again: s.again + (rating === 1 ? 1 : 0) }));
            if (interval <= 0) setQueue((q) => [...q, card.id]);
            setPos((p) => p + 1);
          }}
        />
      ) : (
        <div className="sheet stack">
          <h2>Round complete</h2>
          <p className="muted">
            {stats.done > 0
              ? `You reviewed ${stats.done} card${stats.done === 1 ? '' : 's'}. The schedule has been updated.`
              : 'No cards are due in this set right now.'}
          </p>
          <div className="row">
            <Link className="btn primary" to="/">
              Back to Today
            </Link>
            <button type="button" className="btn" onClick={() => changeMode('cumulative')}>
              Take a cumulative quiz
            </button>
          </div>
        </div>
      )}
      <p className="tiny muted">Keys: Space reveals, 1–4 rates (Again, Hard, Good, Easy). Shortcuts pause while you type in an answer box.</p>
    </div>
  );
}

function ReviewCard({ card, conceptName, onRated }: { card: Card; conceptName: string; onRated: (r: Rating, intervalDays: number) => void }) {
  const { ws, now, act } = useStore();
  const [revealed, setRevealed] = useState(false);
  const [answer, setAnswer] = useState('');
  const [diagramMode, setDiagramMode] = useState<'draw' | 'text'>('text');
  const a = useAction();
  const previews = useMemo(() => previewIntervals(card, now, settingsToScheduleOptions(ws.settings)), [card, now, ws.settings]);
  const needsAnswer = ANSWER_FIRST.has(card.type) && card.type !== 'diagram';
  const canReveal = !needsAnswer || answer.trim().length > 0;
  const rootRef = useRef<HTMLDivElement>(null);

  const rate = useCallback(
    (r: Rating) =>
      a.run(async () => {
        const res = await act(api.post<{ delta: never; intervalDays: number }>(`/cards/${card.id}/review`, { rating: r }));
        onRated(r, res.intervalDays);
      }),
    [a, act, card.id, onRated],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest('textarea, input, select, [contenteditable]')) return;
      if (!revealed && (e.key === ' ' || e.key === 'Enter') && canReveal) {
        e.preventDefault();
        setRevealed(true);
      } else if (revealed && ['1', '2', '3', '4'].includes(e.key) && !a.pending) {
        e.preventDefault();
        void rate(Number(e.key) as Rating);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [revealed, canReveal, rate, a.pending]);

  const backIsDiagram = isMermaid(card.back);
  return (
    <div className="flash" ref={rootRef}>
      <div className="flash-face stack">
        <div className="row between">
          <span className="small muted">
            {conceptName} · {TYPE_LABEL[card.type]}
            {card.procedural ? ' · drill' : ''}
          </span>
          <span className="row" style={{ gap: 6 }}>
            {card.aiGenerated && <span className="chip hatched">AI-drafted</span>}
            {card.fsrs.state === 'new' && <span className="chip info">New</span>}
          </span>
        </div>
        <RichText className="flash-front" text={card.front} />

        {card.type === 'diagram' && !revealed && (
          <div className="stack">
            <Segmented
              label="Reconstruction method"
              value={diagramMode}
              onChange={setDiagramMode}
              options={[
                { value: 'text' as const, label: 'Mermaid text' },
                { value: 'draw' as const, label: 'Blank canvas' },
              ]}
            />
            {diagramMode === 'draw' ? (
              <DrawPad label="Your reconstruction" />
            ) : (
              <textarea className="code" rows={6} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder={'sequenceDiagram\n  Client->>Server: SYN'} aria-label="Your diagram as Mermaid text" />
            )}
          </div>
        )}
        {needsAnswer && !revealed && (
          <label className="field">
            <span>{card.type === 'predict' ? 'Your prediction' : card.type === 'explain' ? 'Your explanation' : card.type === 'debug' ? 'What is wrong, and why' : 'Your code'}</span>
            <textarea className={card.type === 'implement' || card.type === 'debug' ? 'code' : ''} rows={5} value={answer} onChange={(e) => setAnswer(e.target.value)} />
            <span className="hint">Commit to an answer before revealing — that is where the learning happens.</span>
          </label>
        )}
        {!revealed && (
          <div>
            <button type="button" className="btn primary" disabled={!canReveal} onClick={() => setRevealed(true)}>
              Reveal answer
            </button>
          </div>
        )}
      </div>

      {revealed && (
        <>
          <div className="flash-back stack">
            {card.type === 'diagram' ? (
              <div className="cols-2">
                <div className="stack">
                  <div className="small muted">Yours</div>
                  {diagramMode === 'draw' ? (
                    <p className="small muted">Compare your drawing above with the reference.</p>
                  ) : isMermaid(answer) ? (
                    <Mermaid code={answer} label="Your diagram" />
                  ) : (
                    <pre>{answer || '(blank)'}</pre>
                  )}
                </div>
                <div className="stack">
                  <div className="small muted">Reference</div>
                  {backIsDiagram ? <Mermaid code={card.back} label="Reference diagram" /> : <RichText text={card.back} />}
                </div>
              </div>
            ) : (
              <>
                {answer.trim() && (
                  <div className="stack" style={{ gap: 4 }}>
                    <div className="small muted">Your answer</div>
                    <pre style={{ whiteSpace: 'pre-wrap' }}>{answer}</pre>
                  </div>
                )}
                <div className="small muted">Answer</div>
                {backIsDiagram ? <Mermaid code={card.back} label="Answer diagram" /> : <RichText text={card.back} />}
              </>
            )}
          </div>
          <div className="ratings" role="group" aria-label="How well did you recall it?">
            {([1, 2, 3, 4] as Rating[]).map((r) => (
              <button key={r} type="button" className={r === 3 ? 'btn primary' : 'btn'} disabled={a.pending} onClick={() => rate(r)}>
                <span>
                  <kbd>{r}</kbd> {RATING_LABEL[r]}
                </span>
                <small>{formatInterval(previews[r])}</small>
              </button>
            ))}
          </div>
        </>
      )}
      {a.error && (
        <div style={{ padding: 12 }}>
          <ErrorBox error={a.error} />
        </div>
      )}
    </div>
  );
}
