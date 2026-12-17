import { api } from '../api';
import { ErrorBox } from '../components/ui';
import { useAction } from '../store';

/** First visit to the browser-only version: there is no account, only a notebook in this browser. */
export function LocalStartScreen({ onDone }: { onDone: () => void }) {
  const act = useAction();
  const start = (withDemo: boolean) =>
    act.run(async () => {
      await api.post('/auth/register', { withDemo, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      onDone();
    });

  return (
    <div className="auth-wrap">
      <div className="auth sheet stack">
        <div>
          <h1>UTMOS</h1>
          <p className="muted">
            A notebook for learning technical concepts properly: diagnose, practise, prove it with evidence, and keep it with spaced review.
          </p>
        </div>
        <p className="small">
          This version runs entirely in your browser. Your notebook is saved on this device, in this browser only, and nothing is sent to a server. To keep a copy or move to another device, use Export in Settings.
        </p>
        <ErrorBox error={act.error} />
        <div className="stack">
          <button type="button" className="btn primary" onClick={() => void start(true)} disabled={act.pending}>
            Start with the three demo concepts
          </button>
          <button type="button" className="btn" onClick={() => void start(false)} disabled={act.pending}>
            Start with an empty notebook
          </button>
        </div>
        <p className="tiny muted">
          The demo covers HTTP, async C#/.NET and distributed systems with sample progress. You can reset to either one later in Settings.
        </p>
      </div>
    </div>
  );
}
