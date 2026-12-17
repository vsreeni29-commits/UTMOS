import type { Concept, JournalEntry, JournalTemplateId } from '../types';

export interface TemplateField {
  key: string;
  label: string;
  multiline?: boolean;
  placeholder?: string;
}
export interface JournalTemplate {
  id: JournalTemplateId;
  name: string;
  description: string;
  fields: TemplateField[];
}

const f = (key: string, label: string, multiline = true, placeholder = ''): TemplateField => ({ key, label, multiline, placeholder });

export const JOURNAL_TEMPLATES: JournalTemplate[] = [
  {
    id: 'concept-card',
    name: 'Concept card',
    description: 'One-page summary of a concept in your own words.',
    fields: [f('definition', 'Definition'), f('problem', 'Problem it solves'), f('mechanism', 'Core mechanism'), f('tradeoffs', 'Trade-offs'), f('pitfalls', 'Common mistakes'), f('links', 'Related concepts', false)],
  },
  {
    id: 'technical-note',
    name: 'Technical note',
    description: 'Study note with a closed-book summary and sources.',
    fields: [f('topic', 'Topic', false), f('source', 'Source (title, section, version/date)', false), f('summary', 'Closed-book summary'), f('questions', 'Open questions'), f('unverified', 'Claims I could not verify')],
  },
  {
    id: 'session-log',
    name: 'Session log',
    description: 'Three minutes at the end of a session.',
    fields: [f('did', 'What I did'), f('surprised', 'What surprised me'), f('stuck', 'Where I got stuck'), f('next', 'Next first step (When <time/place>, I will <action>)', false)],
  },
  {
    id: 'experiment-log',
    name: 'Experiment log',
    description: 'Hypothesis → prediction → result → explanation.',
    fields: [f('hypothesis', 'Hypothesis'), f('prediction', 'Prediction (written before running)'), f('setup', 'Setup / commands'), f('result', 'Actual result'), f('explanation', 'Explanation of any difference')],
  },
  {
    id: 'debugging-journal',
    name: 'Debugging journal',
    description: 'Symptom → hypotheses → evidence → root cause → fix → lesson.',
    fields: [f('symptom', 'Symptom'), f('hypotheses', 'Hypotheses (ranked)'), f('evidence', 'Evidence gathered'), f('rootCause', 'Root cause'), f('fix', 'Fix'), f('lesson', 'Lesson'), f('timeBox', 'Time box / time taken', false)],
  },
  {
    id: 'flashcard',
    name: 'Flashcard draft',
    description: 'Draft a card before adding it to Review.',
    fields: [f('front', 'Front'), f('back', 'Back'), f('why', 'Why this card matters', false)],
  },
  {
    id: 'assessment-record',
    name: 'Assessment record',
    description: 'What an assessment showed and what you will do about it.',
    fields: [f('assessment', 'Assessment', false), f('confidence', 'Confidence before (1–5)', false), f('score', 'Score', false), f('errors', 'Errors by type (conceptual / implementation / retention)'), f('remediation', 'Remediation plan')],
  },
  {
    id: 'portfolio-entry',
    name: 'Project portfolio entry',
    description: 'A project that demonstrates the concept, with links.',
    fields: [f('project', 'Project', false), f('repo', 'Repository / link', false), f('problem', 'Problem'), f('decisions', 'Key decisions and alternatives'), f('results', 'Results / measurements'), f('lessons', 'Lessons')],
  },
  {
    id: 'weekly-review',
    name: 'Weekly review',
    description: 'Evidence-based reflection on the week.',
    fields: [f('evidence', 'Evidence added this week'), f('retention', 'Retention / calibration notes'), f('stalled', 'Stalled concepts and decision (continue / pause / archive)'), f('risk', 'Biggest risk next week'), f('intention', 'Implementation intention for next week', false)],
  },
  {
    id: 'monthly-audit',
    name: 'Monthly mastery audit',
    description: 'Monthly check of levels, delayed checks and metrics.',
    fields: [f('levels', 'Level changes (with evidence links)'), f('delayed', 'Delayed checks: passed / failed'), f('metrics', 'Retention rate, evidence/week, calibration gap, stalled count'), f('keep', 'Keep doing'), f('change', 'Change'), f('drop', 'Drop concepts or tools')],
  },
];

export function templateById(id: JournalTemplateId): JournalTemplate {
  return JOURNAL_TEMPLATES.find((t) => t.id === id) ?? JOURNAL_TEMPLATES[0];
}

export function journalToMarkdown(e: JournalEntry, concept?: Concept | null): string {
  const t = templateById(e.template);
  const lines = [`# ${t.name}${concept ? ` — ${concept.name}` : ''}`, '', `*${e.date.slice(0, 10)}*`, ''];
  for (const field of t.fields) {
    const v = (e.fields[field.key] ?? '').trim();
    lines.push(`## ${field.label}`, '', v || '_—_', '');
  }
  return lines.join('\n');
}
