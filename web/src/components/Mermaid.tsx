import { useEffect, useId, useState } from 'react';

let loader: Promise<typeof import('mermaid').default> | null = null;
function loadMermaid() {
  loader ??= import('mermaid').then((m) => m.default);
  return loader;
}

const looksLikeMermaid = (s: string) =>
  /^\s*(sequenceDiagram|flowchart|graph\s|stateDiagram|classDiagram|erDiagram|gantt|journey|timeline|mindmap)/m.test(s);

export function isMermaid(s: string): boolean {
  return looksLikeMermaid(s);
}

/** Renders Mermaid text (lazy-loaded). Shows the source and the parser error if it doesn't render. */
export function Mermaid({ code, label }: { code: string; label: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  const [svg, setSvg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setErr(null);
    loadMermaid()
      .then(async (mermaid) => {
        const dark = document.documentElement.getAttribute('data-theme') === 'dark' || (!document.documentElement.getAttribute('data-theme') && matchMedia('(prefers-color-scheme: dark)').matches);
        mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', theme: dark ? 'dark' : 'neutral', fontFamily: 'IBM Plex Sans, sans-serif' });
        const { svg } = await mermaid.render(`m${id}${Math.random().toString(36).slice(2, 7)}`, code);
        if (live) setSvg(svg);
      })
      .catch((e: Error) => live && setErr(e.message?.split('\n')[0] ?? 'Could not render this diagram.'));
    return () => {
      live = false;
    };
  }, [code, id]);

  if (err)
    return (
      <div className="stack">
        <div className="callout warn small">Diagram did not render: {err}</div>
        <pre>{code}</pre>
      </div>
    );
  if (!svg) return <div className="muted small">Rendering diagram…</div>;
  return <div role="img" aria-label={label} style={{ overflowX: 'auto' }} dangerouslySetInnerHTML={{ __html: svg }} />;
}
