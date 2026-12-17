import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CARD_TYPES, currentRetrievability, promptById, type Card, type Concept } from '@utmos/shared';
import { api, download } from '../../api';
import { useAction, useStore } from '../../store';
import { ConfirmButton, ErrorBox, Field, pct, relDays, InlineCode } from '../../components/ui';
import { PromptBridge } from '../../components/PromptBridge';
import { Mermaid, isMermaid } from '../../components/Mermaid';

const TYPE_NAME: Record<Card['type'], string> = {
  qa: 'Q&A',
  predict: 'Predict output',
  explain: 'Explain why',
  diagram: 'Diagram',
  implement: 'Implement from memory',
  debug: 'Debug snippet',
};

export function CardsTab({ concept }: { concept: Concept }) {
  const { ws, now, act, toast } = useStore();
  const cards = ws.cards.filter((c) => c.conceptId === concept.id);
  const a = useAction();
  const generator = ws.prompts.find((p) => p.id === 'flashcard-generation') ?? promptById('flashcard-generation');

  return (
    <div className="stack-lg">
      <div className="row between">
        <p className="small muted">
          {cards.length} card{cards.length === 1 ? '' : 's'}. Stage 12 needs at least 5 and one review.
        </p>
        <span className="row">
          <Link className="btn small" to={`/review?concept=${concept.id}`}>
            Review this concept
          </Link>
          <button type="button" className="btn small quiet" onClick={() => download(`/export/anki.csv?conceptId=${encodeURIComponent(concept.id)}`)}>
            Export to Anki (CSV)
          </button>
        </span>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Card</th>
              <th>Type</th>
              <th>Due</th>
              <th className="num">Recall</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {cards.map((c) => (
              <tr key={c.id} className={c.aiGenerated ? 'hatched' : ''} style={c.suspended ? { opacity: 0.6 } : undefined}>
                <td>
                  <div className="small" style={{ whiteSpace: 'pre-wrap', maxWidth: 420 }}>
                    <InlineCode text={c.front.length > 160 ? `${c.front.slice(0, 160)}…` : c.front} />
                  </div>
                  <div className="tiny muted">
                    importance {c.importance}
                    {c.procedural ? ' · drill' : ''}
                    {c.aiGenerated ? ' · AI-drafted' : ''}
                    {c.suspended ? ' · suspended' : ''}
                  </div>
                </td>
                <td className="small">{TYPE_NAME[c.type]}</td>
                <td className="small">{c.fsrs.state === 'new' ? 'new' : relDays(c.fsrs.due, now)}</td>
                <td className="num">{c.fsrs.state === 'new' ? '—' : pct(currentRetrievability(c, now))}</td>
                <td>
                  <span className="row" style={{ gap: 4, flexWrap: 'nowrap' }}>
                    <button type="button" className="btn quiet small" onClick={() => a.run(() => act(api.patch(`/cards/${c.id}`, { suspended: !c.suspended })))}>
                      {c.suspended ? 'Resume' : 'Suspend'}
                    </button>
                    <ConfirmButton confirmLabel="Delete" onConfirm={() => a.run(() => act(api.del(`/cards/${c.id}`), 'Card deleted'))}>
                      Delete
                    </ConfirmButton>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ErrorBox error={a.error} />
      <NewCard concept={concept} />
      {generator && (
        <details className="sheet">
          <summary>Draft cards with the Prompt Bridge</summary>
          <div style={{ marginTop: 12 }}>
            <PromptBridge
              template={generator}
              concept={concept}
              stage={12}
              compact
              importLabel="Import cards"
              onImport={async (raw) => {
                const r = await act(api.post<{ warnings: string[] }>('/cards/import', { conceptId: concept.id, raw }), 'Cards imported');
                if (r.warnings?.[0]) toast(r.warnings[0]);
              }}
            />
          </div>
        </details>
      )}
    </div>
  );
}

function NewCard({ concept }: { concept: Concept }) {
  const { act } = useStore();
  const [f, setF] = useState({ type: 'qa' as Card['type'], front: '', back: '', importance: concept.importance, procedural: false });
  const a = useAction();
  return (
    <details className="sheet">
      <summary>Write a card</summary>
      <div className="stack" style={{ marginTop: 12 }}>
        <div className="cols-2">
          <Field label="Type">
            <select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as Card['type'], procedural: e.target.value === 'implement' || f.procedural })}>
              {CARD_TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_NAME[t]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Importance">
            <select value={f.importance} onChange={(e) => setF({ ...f, importance: Number(e.target.value) })}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Front">
          <textarea rows={3} value={f.front} onChange={(e) => setF({ ...f, front: e.target.value })} placeholder={f.type === 'diagram' ? 'Draw the TCP three-way handshake' : 'Question'} />
        </Field>
        <Field label="Back" hint={f.type === 'diagram' ? 'Mermaid text renders as the reference diagram.' : undefined}>
          <textarea className={f.type === 'diagram' || f.type === 'implement' || f.type === 'debug' ? 'code' : ''} rows={4} value={f.back} onChange={(e) => setF({ ...f, back: e.target.value })} />
        </Field>
        {f.type === 'diagram' && isMermaid(f.back) && <Mermaid code={f.back} label="Reference preview" />}
        <label className="check">
          <input type="checkbox" checked={f.procedural} onChange={(e) => setF({ ...f, procedural: e.target.checked })} />
          <span>Procedural drill (scheduled as practice: at least 3 days, at most 90)</span>
        </label>
        <ErrorBox error={a.error} />
        <div>
          <button
            type="button"
            className="btn primary"
            disabled={!f.front.trim() || !f.back.trim() || a.pending}
            onClick={() =>
              a.run(async () => {
                await act(api.post('/cards', { ...f, conceptId: concept.id }), 'Card added');
                setF({ ...f, front: '', back: '' });
              })
            }
          >
            Add card
          </button>
        </div>
      </div>
    </details>
  );
}
