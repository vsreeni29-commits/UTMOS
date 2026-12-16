/**
 * Export formats: Anki CSV, iCalendar (.ics), Obsidian Markdown vault notes.
 */
import { stageDef } from './content/stages';
import { journalToMarkdown, templateById } from './content/templates';
import { LEVELS, evidenceCountsFor } from './engines/mastery';
import type { Card, Concept, Evidence, JournalEntry, Settings, Task, Workspace } from './types';
import { DAY_MS, dayKey } from './util';

// ---------- Anki ----------

function csvCell(s: string): string {
  return `"${s.replace(/"/g, '""')}"`;
}
function ankiTag(s: string): string {
  return s.trim().replace(/\s+/g, '_').replace(/[^\w:.\-#+/]/g, '');
}

/** Anki-compatible CSV (header directives supported by Anki 2.1.55+ — verify with your version). */
export function toAnkiCsv(cards: Card[], concepts: Concept[]): string {
  const names = new Map(concepts.map((c) => [c.id, c.name]));
  const lines = ['#separator:Comma', '#html:false', '#notetype:Basic', '#columns:Front,Back,Tags', '#tags column:3'];
  for (const c of cards) {
    const tags = ['UTMOS', `UTMOS::${ankiTag(names.get(c.conceptId) ?? 'unknown')}`, `type::${c.type}`, `importance::${c.importance}`];
    lines.push([csvCell(c.front), csvCell(c.back), csvCell(tags.join(' '))].join(','));
  }
  return lines.join('\n') + '\n';
}

// ---------- iCalendar ----------

function icsEscape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}
function fold(line: string): string {
  const out: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    out.push(rest.slice(0, 74));
    rest = ' ' + rest.slice(74);
  }
  out.push(rest);
  return out.join('\r\n');
}
function icsUtc(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
}

/**
 * Session blocks for the next `days` days (floating local time at the first preferred time)
 * plus delayed checks as all-day events.
 */
export function toIcs(ws: Pick<Workspace, 'cards' | 'tasks' | 'concepts'> & { settings: Settings }, now: Date, days = 14): string {
  const s = ws.settings;
  const tz = s.timezone || 'UTC';
  const [hh, mm] = (s.preferredTimes[0] ?? '07:30').split(':').map((x) => parseInt(x, 10));
  const stamp = icsUtc(now);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//UTMOS//Study plan//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:UTMOS study plan'];
  const today = dayKey(now, tz);
  for (let i = 0; i < days; i++) {
    const day = dayKey(new Date(now.getTime() + i * DAY_MS), tz);
    const due = ws.cards.filter((c) => !c.suspended && c.fsrs.state !== 'new' && (i === 0 ? dayKey(c.fsrs.due, tz) <= today : dayKey(c.fsrs.due, tz) === day)).length;
    const ymd = day.replace(/-/g, '');
    const start = `${ymd}T${String(hh).padStart(2, '0')}${String(mm).padStart(2, '0')}00`;
    const endMin = hh * 60 + mm + s.dailyBudgetMin;
    const end = `${ymd}T${String(Math.floor(endMin / 60) % 24).padStart(2, '0')}${String(endMin % 60).padStart(2, '0')}00`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:utmos-session-${ymd}@utmos`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${start}`,
      `DTEND:${end}`,
      fold(`SUMMARY:${icsEscape(`UTMOS session (${s.dailyBudgetMin} min)${due ? ` · ~${due} reviews` : ''}`)}`),
      fold(`DESCRIPTION:${icsEscape('Open UTMOS → Today for the generated plan. Evidence over activity.')}`),
      'END:VEVENT',
    );
  }
  const names = new Map(ws.concepts.map((c) => [c.id, c.name]));
  for (const t of ws.tasks.filter((t) => !t.doneAt && t.kind === 'delayed-check')) {
    const d = dayKey(t.due, tz).replace(/-/g, '');
    const next = dayKey(new Date(Date.parse(t.due) + DAY_MS), tz).replace(/-/g, '');
    lines.push(
      'BEGIN:VEVENT',
      `UID:utmos-task-${t.id}@utmos`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${d}`,
      `DTEND;VALUE=DATE:${next}`,
      fold(`SUMMARY:${icsEscape(`UTMOS delayed check: ${names.get(t.conceptId ?? '') ?? t.title}`)}`),
      fold(`DESCRIPTION:${icsEscape(t.detail)}`),
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

// ---------- Obsidian ----------

export function safeFileName(name: string): string {
  return name.replace(/[\\/:*?"<>|#^[\]]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120) || 'untitled';
}

export function conceptToMarkdown(c: Concept, ws: Pick<Workspace, 'concepts' | 'evidence' | 'cards'>): string {
  const byId = new Map(ws.concepts.map((x) => [x.id, x]));
  const link = (id: string) => (byId.get(id) ? `[[${safeFileName(byId.get(id)!.name)}]]` : '');
  const lines: string[] = [
    '---',
    `utmos_id: ${c.id}`,
    `domain: "${c.domain.replace(/"/g, "'")}"`,
    `type: ${c.conceptType}`,
    `effective_level: ${c.effectiveLevel}`,
    `target_level: ${c.targetLevel}`,
    `importance: ${c.importance}`,
    `created: ${c.createdAt.slice(0, 10)}`,
    'tags: [utmos]',
    '---',
    '',
    `# ${c.name}`,
    '',
    `> ${c.objective}`,
    '',
    `**Level:** ${c.effectiveLevel} — ${LEVELS[c.effectiveLevel].name} (target ${c.targetLevel} — ${LEVELS[c.targetLevel].name})`,
    '',
  ];
  if (c.parentId && byId.get(c.parentId)) lines.push(`**Part of:** ${link(c.parentId)}`, '');
  lines.push('## Prerequisites', '', ...(c.prereqIds.length ? c.prereqIds.map((id) => `- ${link(id)}`) : ['- _none recorded_']), '');
  if (c.relatedIds.length) lines.push('## Related', '', ...c.relatedIds.map((id) => `- ${link(id)}`), '');
  const map = c.knowledgeMap;
  if (map) {
    lines.push('## Knowledge map', '', map.summary, '');
    for (const essential of [true, false]) {
      const nodes = map.nodes.filter((n) => n.essential === essential);
      if (!nodes.length) continue;
      lines.push(`### ${essential ? 'Essential' : 'Optional'}`, '');
      for (const n of nodes) {
        const name = n.expandedConceptId && byId.get(n.expandedConceptId) ? link(n.expandedConceptId) : `**${n.name}**`;
        lines.push(`- ${name} _(${n.dimension})_${n.objectives.length ? ' — ' + n.objectives.join('; ') : ''}`);
      }
      lines.push('');
    }
    if (map.sources.length) {
      lines.push('### Sources', '');
      for (const s of map.sources) lines.push(`- ${s.url ? `[${s.title}](${s.url})` : `${s.title} _(unverified — no URL)_`} — ${s.authority}`);
      lines.push('');
    }
  }
  if (c.misconceptions.length) lines.push('## Misconceptions', '', ...c.misconceptions.map((m) => `- ${m}`), '');
  const ev = ws.evidence.filter((e) => e.conceptId === c.id).sort((a, b) => a.date.localeCompare(b.date));
  if (ev.length) {
    lines.push('## Evidence', '', '| Date | Type | Toward level | Score | Hint max | Counts |', '|---|---|---|---|---|---|');
    for (const e of ev) lines.push(`| ${e.date.slice(0, 10)} | ${e.type} | ${e.level} | ${Math.round(e.score * 100)}% | H${e.hintMax} | ${evidenceCountsFor(e).note} |`);
    lines.push('');
  }
  const stages = Object.entries(c.stageStatus).filter(([, st]) => st.artifacts.length);
  if (stages.length) {
    lines.push('## Stage artifacts', '');
    for (const [s, st] of stages) {
      lines.push(`### Stage ${s} — ${stageDef(Number(s)).name} (${st.state.replace('_', ' ')})`, '');
      for (const a of st.artifacts) {
        lines.push(`#### ${a.title}${a.aiAssisted ? ' _(AI-assisted)_' : ''}${a.pasted ? ' _(pasted — unverified)_' : ''}`, '');
        if (a.url) lines.push(a.url, '');
        if (a.content) lines.push(a.kind === 'diagram' ? '```mermaid\n' + a.content + '\n```' : a.content, '');
      }
    }
  }
  const cards = ws.cards.filter((k) => k.conceptId === c.id);
  if (cards.length) {
    lines.push('## Review cards', '');
    for (const k of cards) lines.push(`- **${k.front.replace(/\n/g, ' ')}** — ${k.type === 'diagram' ? '_(diagram)_' : k.back.replace(/\n/g, ' ')}`);
    lines.push('');
  }
  return lines.join('\n');
}

export function vaultFiles(ws: Pick<Workspace, 'concepts' | 'evidence' | 'cards' | 'journal'>): Record<string, string> {
  const files: Record<string, string> = {};
  const used = new Set<string>();
  for (const c of ws.concepts) {
    let name = safeFileName(c.name);
    while (used.has(name)) name += ' (2)';
    used.add(name);
    files[`UTMOS/Concepts/${name}.md`] = conceptToMarkdown(c, ws);
  }
  const byId = new Map(ws.concepts.map((x) => [x.id, x]));
  for (const j of ws.journal as JournalEntry[]) {
    const concept = j.conceptId ? byId.get(j.conceptId) : null;
    const title = `${j.date.slice(0, 10)} ${templateById(j.template).name}${concept ? ` - ${concept.name}` : ''}`;
    let body = journalToMarkdown(j, concept);
    if (concept) body += `\nConcept: [[${safeFileName(concept.name)}]]\n`;
    files[`UTMOS/Journal/${safeFileName(title)} ${j.id.slice(-4)}.md`] = body;
  }
  files['UTMOS/README.md'] = '# UTMOS vault export\n\nOne note per concept with [[wikilinks]] to prerequisites and related concepts, plus journal entries. Generated by UTMOS — edits here are not synced back.\n';
  return files;
}

export type { Evidence, Task };
