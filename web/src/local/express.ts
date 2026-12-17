/**
 * Just enough of Express for UTMOS's route modules to run in the browser (pages build only).
 * Supports Router() with get/post/put/patch/delete, ":param" path segments, req.params/query/body,
 * and res.status/json/send/setHeader. Anything else is deliberately missing, so a route that starts
 * using more of Express fails loudly in the browser build instead of misbehaving.
 */
export type ShimRequest = {
  method: string;
  path: string;
  params: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
  ip: string;
  cookies: Record<string, string>;
  userId?: string;
  userEmail?: string;
};

export class ShimResponse {
  statusCode = 200;
  headers: Record<string, string> = {};
  body: unknown = null;
  isJson = false;
  ended = false;

  status(code: number): this {
    this.statusCode = code;
    return this;
  }
  setHeader(name: string, value: string): this {
    this.headers[name.toLowerCase()] = String(value);
    return this;
  }
  json(body: unknown): this {
    this.body = body;
    this.isJson = true;
    this.ended = true;
    return this;
  }
  send(body: unknown): this {
    this.body = body;
    this.ended = true;
    return this;
  }
}

type Handler = (req: ShimRequest, res: ShimResponse) => unknown;

interface Route {
  method: string;
  match: (path: string) => Record<string, string> | null;
  handler: Handler;
}

function compile(pattern: string): (path: string) => Record<string, string> | null {
  const names: string[] = [];
  const source = pattern
    .split('/')
    .map((seg) => {
      if (seg.startsWith(':')) {
        names.push(seg.slice(1));
        return '([^/]+)';
      }
      return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('/');
  const re = new RegExp(`^${source}/?$`);
  return (path) => {
    const m = re.exec(path);
    if (!m) return null;
    return Object.fromEntries(names.map((n, i) => [n, decodeURIComponent(m[i + 1])]));
  };
}

export class ShimRouter {
  readonly routes: Route[] = [];

  private add(method: string, pattern: string, handlers: Handler[]): this {
    if (handlers.length !== 1) throw new Error(`Browser build: ${method} ${pattern} uses middleware, which the Express shim does not support.`);
    this.routes.push({ method, match: compile(pattern), handler: handlers[0] });
    return this;
  }
  get(p: string, ...h: Handler[]) {
    return this.add('GET', p, h);
  }
  post(p: string, ...h: Handler[]) {
    return this.add('POST', p, h);
  }
  put(p: string, ...h: Handler[]) {
    return this.add('PUT', p, h);
  }
  patch(p: string, ...h: Handler[]) {
    return this.add('PATCH', p, h);
  }
  delete(p: string, ...h: Handler[]) {
    return this.add('DELETE', p, h);
  }

  /** Find the handler for a request path (already stripped of the mount prefix). */
  find(method: string, path: string): { handler: Handler; params: Record<string, string> } | null {
    const p = path === '' ? '/' : path;
    for (const r of this.routes) {
      if (r.method !== method) continue;
      const params = r.match(p);
      if (params) return { handler: r.handler, params };
    }
    return null;
  }
}

export function Router(): ShimRouter {
  return new ShimRouter();
}

const express = { Router, json: () => (_req: unknown, _res: unknown, next: () => void) => next() };
export default express;
