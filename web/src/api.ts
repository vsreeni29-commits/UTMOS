import { openDownload, send } from './transport';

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
  const { status, data } = await send(method, path, body);
  if (status < 200 || status >= 300) {
    throw new ApiError(status, data?.error ?? `Request failed (${status}).`, data?.reasons ?? [], data?.errors ?? []);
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

/** Trigger a browser download of a GET endpoint's file. */
export function download(path: string): void {
  openDownload(path).catch((e: unknown) => window.alert((e as Error).message));
}
