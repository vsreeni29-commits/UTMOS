/**
 * Schema migrations, applied in order and recorded in schema_migrations.
 *
 * Design: one table per entity. Each row carries typed, indexed columns for the fields the
 * spec names and the server queries (ids, foreign keys, levels, dates, scores), plus `doc`,
 * the complete entity as JSONB. `doc` is the source of truth for reads, which keeps JSON
 * export/import lossless; the typed columns are always derived from `doc` on write (repo.ts),
 * so the two cannot drift. `seq` preserves insertion order so exports round-trip exactly.
 */
import type { Db } from './index';

export interface Migration {
  version: number;
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial schema',
    sql: `
create table users (
  id text primary key,
  email text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now()
);

create table auth_sessions (
  token_hash text primary key,
  user_id text not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index auth_sessions_user on auth_sessions(user_id);

create table user_settings (
  user_id text primary key references users(id) on delete cascade,
  webhook_token text unique,
  doc jsonb not null,
  updated_at timestamptz not null default now()
);

create table concepts (
  user_id text not null references users(id) on delete cascade,
  id text not null,
  seq bigint generated always as identity,
  name text not null,
  domain text not null,
  parent_id text,
  target_level smallint not null check (target_level between 0 and 7),
  effective_level smallint not null check (effective_level between 0 and 7),
  importance smallint not null check (importance between 1 and 5),
  time_invested integer not null default 0,
  created_at timestamptz not null,
  doc jsonb not null,
  primary key (user_id, id)
);
create index concepts_domain on concepts(user_id, domain);

create table evidence (
  user_id text not null,
  id text not null,
  seq bigint generated always as identity,
  concept_id text not null,
  level smallint not null check (level between 0 and 7),
  type text not null,
  artifact_ref text,
  score real not null check (score between 0 and 1),
  hint_max smallint not null check (hint_max between 0 and 5),
  ai_assisted boolean not null,
  confidence_before smallint check (confidence_before between 1 and 5),
  date timestamptz not null,
  doc jsonb not null,
  primary key (user_id, id),
  foreign key (user_id, concept_id) references concepts(user_id, id) on delete cascade
);
create index evidence_concept on evidence(user_id, concept_id, date);

create table cards (
  user_id text not null,
  id text not null,
  seq bigint generated always as identity,
  concept_id text not null,
  type text not null,
  importance smallint not null check (importance between 1 and 5),
  due timestamptz not null,
  state text not null,
  suspended boolean not null default false,
  doc jsonb not null,
  primary key (user_id, id),
  foreign key (user_id, concept_id) references concepts(user_id, id) on delete cascade
);
create index cards_due on cards(user_id, due);

create table review_logs (
  user_id text not null,
  id text not null,
  seq bigint generated always as identity,
  card_id text not null,
  concept_id text not null,
  rating smallint not null check (rating between 1 and 4),
  reviewed_at timestamptz not null,
  doc jsonb not null,
  primary key (user_id, id),
  foreign key (user_id, card_id) references cards(user_id, id) on delete cascade
);
create index review_logs_time on review_logs(user_id, reviewed_at);

create table study_sessions (
  user_id text not null references users(id) on delete cascade,
  id text not null,
  seq bigint generated always as identity,
  date timestamptz not null,
  budget_min smallint not null,
  mode text not null,
  doc jsonb not null,
  primary key (user_id, id)
);

create table journal_entries (
  user_id text not null references users(id) on delete cascade,
  id text not null,
  seq bigint generated always as identity,
  template text not null,
  concept_id text,
  date timestamptz not null,
  doc jsonb not null,
  primary key (user_id, id)
);

create table attempts (
  user_id text not null,
  id text not null,
  seq bigint generated always as identity,
  concept_id text not null,
  exercise_id text not null,
  rung smallint not null,
  hint_max smallint not null check (hint_max between 0 and 5),
  ai_assisted boolean not null,
  passed boolean not null,
  date timestamptz not null,
  doc jsonb not null,
  primary key (user_id, id),
  foreign key (user_id, concept_id) references concepts(user_id, id) on delete cascade
);

create table tasks (
  user_id text not null references users(id) on delete cascade,
  id text not null,
  seq bigint generated always as identity,
  concept_id text,
  kind text not null,
  due timestamptz not null,
  done_at timestamptz,
  doc jsonb not null,
  primary key (user_id, id),
  foreign key (user_id, concept_id) references concepts(user_id, id) on delete cascade
);

create table prompt_templates (
  user_id text not null references users(id) on delete cascade,
  id text not null,
  seq bigint generated always as identity,
  stage smallint,
  doc jsonb not null,
  primary key (user_id, id)
);

create table tools (
  user_id text not null references users(id) on delete cascade,
  id text not null,
  seq bigint generated always as identity,
  doc jsonb not null,
  primary key (user_id, id)
);

create table orchestration (
  user_id text not null references users(id) on delete cascade,
  stage smallint not null check (stage between 0 and 13),
  doc jsonb not null,
  primary key (user_id, stage)
);

create table webhook_events (
  user_id text not null references users(id) on delete cascade,
  id text not null,
  seq bigint generated always as identity,
  received_at timestamptz not null,
  status text not null,
  doc jsonb not null,
  primary key (user_id, id)
);
`,
  },
];

export async function migrate(db: Db): Promise<number[]> {
  await db.query(`create table if not exists schema_migrations (
    version integer primary key,
    name text not null,
    applied_at timestamptz not null default now()
  )`);
  const { rows } = await db.query<{ version: number }>('select version from schema_migrations');
  const done = new Set(rows.map((r) => Number(r.version)));
  const applied: number[] = [];
  for (const m of MIGRATIONS) {
    if (done.has(m.version)) continue;
    await db.transaction(async (tx) => {
      for (const stmt of splitSql(m.sql)) await tx.query(stmt);
      await tx.query('insert into schema_migrations(version, name) values ($1, $2)', [m.version, m.name]);
    });
    applied.push(m.version);
  }
  return applied;
}

function splitSql(sql: string): string[] {
  return sql
    .split(/;\s*\n/)
    .map((s) => s.trim())
    .filter(Boolean);
}
