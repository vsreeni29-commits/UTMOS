import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAiRunner } from './ai';
import { createApp } from './app';
import { createDb } from './db/index';
import { migrate } from './db/migrations';

const here = path.dirname(fileURLToPath(import.meta.url));
const db = await createDb();
const applied = await migrate(db);
if (applied.length) console.log(`Applied migrations ${applied.join(', ')}.`);

const ai = createAiRunner();
const staticDir = process.env.UTMOS_STATIC_DIR ?? path.resolve(here, '../../web/dist');
const app = createApp({ db, ai }, { staticDir });
const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? '127.0.0.1';
const server = app.listen(port, host, () => {
  console.log(`UTMOS server on http://${host}:${port} (database: ${db.kind}; Run here: ${ai.enabled ? 'on' : `off — ${ai.reason}`})`);
});

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    server.close(() => void db.close().then(() => process.exit(0)));
  });
}
