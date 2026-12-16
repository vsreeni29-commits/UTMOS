/**
 * Database adapter. Production and development use PostgreSQL through `pg` (set DATABASE_URL).
 * Without DATABASE_URL the server falls back to PGlite — real Postgres compiled to WASM — stored
 * under ./.data/pglite, so the app runs with zero setup. Tests use PGlite in memory.
 * Both speak the same SQL; the rest of the server only sees `Db`.
 */
import fs from 'node:fs';
import path from 'node:path';

export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface Db extends Queryable {
  kind: 'postgres' | 'pglite';
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export interface DbOptions {
  /** postgres://… connection string. */
  url?: string;
  /** PGlite data directory, or 'memory' for an in-memory database. */
  pgliteDir?: string;
}

export async function createDb(opts: DbOptions = {}): Promise<Db> {
  const url = opts.url !== undefined ? opts.url : process.env.DATABASE_URL;
  if (url) return createPgDb(url);
  return createPgliteDb(opts.pgliteDir ?? process.env.UTMOS_PGLITE_DIR ?? path.resolve(process.cwd(), '.data/pglite'));
}

async function createPgDb(url: string): Promise<Db> {
  const pg = (await import('pg')).default;
  // bigint (int8) columns come back as numbers; entity data is read from the jsonb `doc` column.
  pg.types.setTypeParser(20, (v: string) => Number(v));
  const pool = new pg.Pool({
    connectionString: url,
    max: Number(process.env.UTMOS_DB_POOL ?? 10),
    ssl: process.env.DATABASE_SSL === 'require' ? { rejectUnauthorized: process.env.DATABASE_SSL_INSECURE !== '1' } : undefined,
  });
  await pool.query('select 1');
  return {
    kind: 'postgres',
    query: async (sql, params) => {
      const r = await pool.query(sql, params as unknown[]);
      return { rows: r.rows };
    },
    transaction: async (fn) => {
      const client = await pool.connect();
      try {
        await client.query('begin');
        const out = await fn({
          query: async (sql, params) => {
            const r = await client.query(sql, params as unknown[]);
            return { rows: r.rows };
          },
        });
        await client.query('commit');
        return out;
      } catch (err) {
        await client.query('rollback').catch(() => undefined);
        throw err;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

async function createPgliteDb(dir: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  let db: InstanceType<typeof PGlite>;
  if (dir === 'memory') db = new PGlite();
  else {
    fs.mkdirSync(dir, { recursive: true });
    db = new PGlite(dir);
  }
  await db.waitReady;
  // PGlite runs on a single connection: serialise transactions so they never interleave.
  let chain: Promise<unknown> = Promise.resolve();
  const q: Queryable['query'] = async (sql, params) => {
    const r = await db.query(sql, params as unknown[]);
    return { rows: r.rows as never[] };
  };
  return {
    kind: 'pglite',
    query: q,
    transaction: <T>(fn: (tx: Queryable) => Promise<T>) => {
      const run = chain.then(() =>
        db.transaction(async (tx) =>
          fn({
            query: async (sql, params) => {
              const r = await tx.query(sql, params as unknown[]);
              return { rows: r.rows as never[] };
            },
          }),
        ),
      );
      chain = run.catch(() => undefined);
      return run as Promise<T>;
    },
    close: () => db.close(),
  };
}
