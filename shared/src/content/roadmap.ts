export interface RoadmapItem {
  id: string;
  name: string;
  status: 'built' | 'deferred';
  automatable: string;
  customDev: string;
}

export const ROADMAP: RoadmapItem[] = [
  {
    id: 'calendar-export',
    name: 'Calendar export (.ics)',
    status: 'built',
    automatable: 'Download an .ics of the next 14 days of session blocks and due delayed checks; import into any calendar.',
    customDev: '—',
  },
  {
    id: 'anki-export',
    name: 'Anki-compatible CSV export',
    status: 'built',
    automatable: 'Export all cards as CSV with Anki header directives; import with File → Import.',
    customDev: 'Two-way sync of review history would need a custom Anki add-on.',
  },
  {
    id: 'obsidian-export',
    name: 'Obsidian vault export',
    status: 'built',
    automatable: 'Download a zip vault: one note per concept with [[wikilinks]] to prerequisites, plus journal entries.',
    customDev: 'Live sync back from Obsidian is not built.',
  },
  {
    id: 'inbound-webhook',
    name: 'Inbound webhook (n8n / Make / Zapier)',
    status: 'built',
    automatable: 'POST JSON to your personal webhook URL to record events or create journal entries (e.g. a session log from a timer app).',
    customDev: 'Outbound webhooks (UTMOS → your tools) and per-event routing are deferred. Webhooks can never create mastery evidence.',
  },
  {
    id: 'calendar-sync',
    name: 'Live calendar sync',
    status: 'deferred',
    automatable: 'Today: subscribe-free .ics download. With n8n/Make you can periodically fetch the .ics and push events to Google/Outlook calendars.',
    customDev: 'OAuth integrations with Google Calendar / Microsoft Graph and conflict-aware scheduling.',
  },
  {
    id: 'mcp',
    name: 'MCP-server integration',
    status: 'deferred',
    automatable: 'The Prompt Bridge already lets any MCP-capable assistant receive filled prompts by copy-paste.',
    customDev: 'An MCP server exposing read-only workspace context (concepts, due cards) and a "record artifact" tool that still requires learner confirmation.',
  },
  {
    id: 'multi-device',
    name: 'Multi-device sync',
    status: 'deferred',
    automatable: 'The server is already the source of truth: any device signed into the same account sees the same workspace.',
    customDev: 'Offline-first sync with conflict resolution for mobile use without connectivity.',
  },
  {
    id: 'peer-review',
    name: 'Peer code review',
    status: 'deferred',
    automatable: 'Share a repo link from an artifact with a colleague and record their review as an ADR or debugging artifact.',
    customDev: 'Reviewer accounts, review requests, rubric scoring by peers and notification flows.',
  },
  {
    id: 'self-experiment',
    name: '30-day self-experiment runner',
    status: 'deferred',
    automatable: 'Tag cards manually with two technique labels and compare retention rates in the dashboard after 30 days.',
    customDev: 'Randomised assignment of items to techniques, blinded delayed tests, and a statistical comparison report.',
  },
];

export const HUMAN_ONLY =
  'Automation can schedule, remind, export and generate drafts. It cannot do your explanation, implementation, debugging or assessment — those are the evidence, and UTMOS only counts them when you do them yourself.';
