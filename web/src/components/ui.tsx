import { Fragment, useState, type ReactNode } from 'react';
import { LEVELS, type Level } from '@utmos/shared';
import { ApiError } from '../api';

export function LevelBadge({ level, title }: { level: number; title?: string }) {
  const l = Math.max(0, Math.min(7, Math.round(level))) as Level;
  return (
    <span className={`lvl lvl-${l}`} title={title ?? `Level ${l}: ${LEVELS[l].name}`}>
      L{l}
    </span>
  );
}

export function ErrorBox({ error, title }: { error: unknown; title?: string }) {
  if (!error) return null;
  const e = error as Error;
  const details = e instanceof ApiError ? e.details : [];
  return (
    <div className="errorbox" role="alert">
      <strong>{title ?? e.message}</strong>
      {title && <div className="small">{e.message}</div>}
      {details.length > 0 && (
        <ul>
          {details.map((d, i) => (
            <li key={i} style={{ whiteSpace: 'pre-wrap' }}>
              {d}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}

export function Check({ checked, onChange, children, disabled }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; disabled?: boolean }) {
  return (
    <label className="check">
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button type="button" key={String(o.value)} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Two-step destructive action: first click arms, second confirms. */
export function ConfirmButton({ children, confirmLabel, onConfirm, className = 'btn danger small' }: { children: ReactNode; confirmLabel: string; onConfirm: () => void; className?: string }) {
  const [armed, setArmed] = useState(false);
  return armed ? (
    <span className="row">
      <button type="button" className={className} onClick={() => { setArmed(false); onConfirm(); }}>
        {confirmLabel}
      </button>
      <button type="button" className="btn quiet small" onClick={() => setArmed(false)}>
        Cancel
      </button>
    </span>
  ) : (
    <button type="button" className={className} onClick={() => setArmed(true)}>
      {children}
    </button>
  );
}

export function CopyButton({ text, label = 'Copy', className = 'btn small' }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), 1800);
  };
  return (
    <button type="button" className={className} onClick={copy}>
      {done ? 'Copied' : label}
    </button>
  );
}

export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  return (
    <div className="dialog-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label={title}>
        <div className="row between" style={{ marginBottom: 12 }}>
          <h2>{title}</h2>
          <button type="button" className="btn quiet small" onClick={onClose} autoFocus>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export const fmtDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

export const fmtDay = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export function relDays(iso: string, now: Date): string {
  const d = Math.round((Date.parse(iso) - now.getTime()) / 86_400_000);
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d === -1) return 'yesterday';
  return d > 0 ? `in ${d} days` : `${-d} days ago`;
}

export const pct = (x: number | null | undefined, digits = 0) => (x == null ? '—' : `${(x * 100).toFixed(digits)}%`);

/** Detects paste into a text box, so pasted work can be flagged as unverified. */
export function usePasteFlag(): [boolean, { onPaste: () => void }, () => void] {
  const [pasted, setPasted] = useState(false);
  return [pasted, { onPaste: () => setPasted(true) }, () => setPasted(false)];
}

const ICONS: Record<string, string> = {
  today: 'M4 6h16M4 12h10M4 18h7',
  review: 'M5 4h14v16H5zM9 9h6M9 13h6',
  concepts: 'M6 5h12v14H6zM6 9h12M10 5v14',
  graph: 'M6 7a2 2 0 1 0 0-.1M18 6a2 2 0 1 0 0-.1M12 18a2 2 0 1 0 0-.1M7.5 8l3.5 8M16.5 7.5l-3.5 8.5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
};

export function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

/**
 * Renders the small amount of Markdown that card and exercise text uses: ```fenced``` blocks,
 * `inline code` and line breaks. Everything else stays plain text; nothing is parsed as HTML.
 */
export function RichText({ text, className }: { text: string; className?: string }) {
  const blocks = text.split(/```[\w+#.-]*\n?([\s\S]*?)```/g);
  return (
    <div className={className ? `rich ${className}` : 'rich'}>
      {blocks.map((part, i) =>
        i % 2 === 1 ? (
          <pre key={i} className="code-block">
            <code>{part.replace(/\n$/, '')}</code>
          </pre>
        ) : part.trim() ? (
          <p key={i}>
            {part
              .replace(/^\n+|\n+$/g, '')
              .split('\n')
              .map((line, j, lines) => (
                <Fragment key={j}>
                  {line.split(/`([^`\n]+)`/g).map((seg, k) => (k % 2 === 1 ? <code key={k}>{seg}</code> : seg))}
                  {j < lines.length - 1 && <br />}
                </Fragment>
              ))}
          </p>
        ) : null,
      )}
    </div>
  );
}

/** Inline-only variant for list items and labels: `code` spans, no blocks. */
export function InlineCode({ text }: { text: string }) {
  return <>{text.split(/`([^`\n]+)`/g).map((seg, k) => (k % 2 === 1 ? <code key={k}>{seg}</code> : seg))}</>;
}
