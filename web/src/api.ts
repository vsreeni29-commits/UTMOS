/** Small JSON client. Errors carry the server's explanation and any rule/validation reasons. */
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public reasons: string[] = [],
    public errors: string[] = [],
  ) {
    super(message);
  }
  get details(): string[] {
    return [...this.reasons, ...this.errors];
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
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
  if (!res.ok) {
    throw new ApiError(res.status, data?.error ?? `Request failed (${res.status}).`, data?.reasons ?? [], data?.errors ?? []);
  }
  return data as T;
}

export const api = {
  get: <T>(p: string) => call<T>('GET', p),
  post: <T>(p: string, body: unknown = {}) => call<T>('POST', p, body),
  put: <T>(p: string, body: unknown = {}) => call<T>('PUT', p, body),
  patch: <T>(p: string, body: unknown = {}) => call<T>('PATCH', p, body),
  del: <T>(p: string) => call<T>('DELETE', p),
};

/** Trigger a browser download from an authenticated GET endpoint. */
export function download(path: string): void {
  const a = document.createElement('a');
  a.href = `/api${path}`;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
