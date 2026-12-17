/**
 * How the web app reaches the UTMOS API. This file talks to the server over HTTP.
 * The browser-only build (vite build --mode pages) swaps it for ./local/transport.ts,
 * which runs the same server routes inside the browser against IndexedDB.
 */
export interface Reply {
  status: number;
  data: any; // parsed JSON body, or null
}

export async function send(method: string, path: string, body?: unknown): Promise<Reply> {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: 'same-origin',
    headers: body === undefined ? {} : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

/** Start a browser download of a GET endpoint's file. */
export async function openDownload(path: string): Promise<void> {
  const a = document.createElement('a');
  a.href = `/api${path}`;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
