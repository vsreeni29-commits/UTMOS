/** Browser stand-in for the parts of node:crypto the route modules use (pages build only). */
function base64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function randomBytes(n: number) {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(n));
  return {
    toString(encoding: string) {
      if (encoding === 'base64url') return base64url(bytes);
      if (encoding === 'hex') return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
      throw new Error(`Browser build: randomBytes().toString('${encoding}') is not supported.`);
    },
  };
}

export function randomUUID(): string {
  return globalThis.crypto.randomUUID();
}

export default { randomBytes, randomUUID };
