import { createDb } from './index';
import { migrate } from './migrations';

const db = await createDb();
const applied = await migrate(db);
console.log(applied.length ? `Applied migrations: ${applied.join(', ')} (${db.kind})` : `Schema up to date (${db.kind}).`);
await db.close();
