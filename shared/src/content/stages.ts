import type { ArtifactKind, StageId } from '../types';

export type CheckId =
  | 'diagnostic-taken'
  | 'map-has-essential'
  | 'ai-free-implementation'
  | 'teachback-recorded'
  | 'assessment-taken'
  | 'cards-reviewed'
  | 'transfer-evidence';

export interface StageDef {
  id: StageId;
  name: string;
  short: string;
  objective: string;
  entry: { requires: StageId[]; hard: boolean; text: string };
  suggestedMin: [number, number];
  activities: string[];
  artifact: { kinds: ArtifactKind[]; description: string };
  exit: { mode: 'artifact' | 'check' | 'artifact-or-check'; check?: CheckId; description: string };
  failureModes: string[];
  remediation: string;
  promptIds: string[];
  techniques: string[]; // science handbook ids
  aiFreeCore?: boolean;
}

export const STAGES: StageDef[] = [
  {
    id: 0,
    name: 'Diagnostic',
    short: 'Diagnose',
    objective: 'Find out what you already know, which prerequisites are weak, and which misconceptions you hold — before studying.',
    entry: { requires: [], hard: false, text: 'None. Start here for every new concept.' },
    suggestedMin: [10, 20],
    activities: [
      'Answer the 5–8 diagnostic questions without looking anything up',
      'Rate your confidence before seeing results',
      'Note every prerequisite flagged as weak',
      'Write down one thing you believe about {{concept}} that might be wrong',
    ],
    artifact: { kinds: [], description: 'Diagnostic result (recorded automatically).' },
    exit: { mode: 'check', check: 'diagnostic-taken', description: 'The diagnostic has been taken and its result recorded.' },
    failureModes: ['Looking up answers mid-diagnostic (inflates starting depth)', 'Skipping it because "I basically know this"'],
    remediation: 'Retake honestly; a low score only means a shorter path is not yet justified.',
    promptIds: ['diagnostic'],
    techniques: ['retrieval-practice', 'metacognition'],
  },
  {
    id: 1,
    name: 'Discovery',
    short: 'Discover',
    objective: 'Get a one-paragraph answer to: what is {{concept}}, what problem does it solve, and where is the authoritative source?',
    entry: { requires: [0], hard: false, text: 'Diagnostic recommended so you know your starting depth.' },
    suggestedMin: [15, 30],
    activities: [
      'Write what problem {{concept}} solves in your own words',
      'Find the single most authoritative source (spec, RFC, official docs, textbook)',
      'List at most 3 sources — resist collecting more',
      'Note the current version and date of anything version-sensitive',
    ],
    artifact: { kinds: ['note', 'link'], description: 'A discovery note: purpose, problem solved, ≤ 3 ranked sources.' },
    exit: { mode: 'artifact', description: 'A discovery note or source link is attached.' },
    failureModes: ['Resource hopping — collecting tutorials instead of choosing one', 'Treating an AI summary as a source'],
    remediation: 'Pick one primary source and commit to it until Stage 6.',
    promptIds: ['topic-discovery', 'source-discovery'],
    techniques: ['cognitive-load', 'metacognition'],
  },
  {
    id: 2,
    name: 'Knowledge Mapping',
    short: 'Map',
    objective: 'Build a dependency-aware map: essential vs optional nodes, prerequisite edges, misconceptions to watch.',
    entry: { requires: [1], hard: false, text: 'Discovery recommended so the map has a purpose.' },
    suggestedMin: [20, 40],
    activities: [
      'Run the decomposition prompt and paste the JSON back into UTMOS',
      'Mark which nodes you already know (Level 2+) — expansion stops there',
      'Collapse optional nodes; commit to the essential path first',
      'Expand any unfamiliar prerequisite into its own concept',
    ],
    artifact: { kinds: [], description: 'A knowledge map with at least one essential node (imported via the Prompt Bridge or built by hand).' },
    exit: { mode: 'check', check: 'map-has-essential', description: 'A knowledge map with essential nodes exists.' },
    failureModes: ['Analysis paralysis — expanding every optional node', 'Accepting AI-invented sources'],
    remediation: 'Keep optional nodes collapsed; verify every source URL or mark it unverified.',
    promptIds: ['decomposition', 'knowledge-graph', 'prerequisites'],
    techniques: ['cognitive-load', 'scaffolding'],
  },
  {
    id: 3,
    name: 'Intuition',
    short: 'Intuit',
    objective: 'Form a rough, correct mental model using analogies — and record where each analogy breaks.',
    entry: { requires: [2], hard: false, text: 'Map recommended so intuition targets essential nodes.' },
    suggestedMin: [15, 30],
    activities: [
      'Ask for two analogies for {{concept}} and pick one',
      'Write where the analogy breaks down',
      'Explain {{concept}} to an imaginary junior in 5 sentences',
      'Predict one behaviour of {{concept}} before checking it',
    ],
    artifact: { kinds: ['note'], description: 'An intuition note: chosen analogy, where it breaks, 5-sentence explanation.' },
    exit: { mode: 'artifact', description: 'An intuition note is attached.' },
    failureModes: ['Mistaking the analogy for the mechanism', 'Watching more videos instead of explaining'],
    remediation: 'Move to Stage 4 and test the analogy against first principles.',
    promptIds: ['analogies', 'misconception-detection'],
    techniques: ['analogical-reasoning', 'elaborative-interrogation', 'generation-effect'],
  },
  {
    id: 4,
    name: 'First Principles',
    short: 'Principles',
    objective: 'Derive why {{concept}} must work the way it does from its constraints, using the primary source.',
    entry: { requires: [3], hard: false, text: 'An intuition helps you notice what needs explaining.' },
    suggestedMin: [30, 60],
    activities: [
      'Read the primary source section on the core mechanism',
      'Answer Socratic questions one at a time — no answers given first',
      'Write the mechanism as a numbered causal chain',
      'List the constraints that force the design (what would break otherwise?)',
    ],
    artifact: { kinds: ['note'], description: 'A first-principles note: the causal chain and the constraints behind it.' },
    exit: { mode: 'artifact', description: 'A first-principles note is attached.' },
    failureModes: ['Copying the explanation rather than deriving it', 'Skipping the "why" for the "what"'],
    remediation: 'Close the source and rebuild the causal chain from memory; check gaps against the source.',
    promptIds: ['socratic-tutor', 'first-principles'],
    techniques: ['self-explanation', 'elaborative-interrogation', 'desirable-difficulties'],
  },
  {
    id: 5,
    name: 'Visualization',
    short: 'Visualize',
    objective: 'Draw the structure and flow of {{concept}} — then reconstruct it from memory.',
    entry: { requires: [4], hard: false, text: 'Draw after you understand the mechanism, not before.' },
    suggestedMin: [20, 40],
    activities: [
      'Draw a sequence, state or data-flow diagram (Mermaid, Excalidraw or paper)',
      'Verify every arrow against the source — AI diagrams are often subtly wrong',
      'Redraw it from memory the next day and compare',
      'Add the diagram as a reconstruction card in Review',
    ],
    artifact: { kinds: ['diagram'], description: 'A diagram (Mermaid text or link) checked against the source.' },
    exit: { mode: 'artifact', description: 'A diagram is attached.' },
    failureModes: ['Pretty diagram, wrong arrows', 'Never reconstructing it from memory'],
    remediation: 'Create a diagram-reconstruction card and review it.',
    promptIds: ['visual-explanation', 'simulation-design'],
    techniques: ['dual-coding', 'retrieval-practice'],
  },
  {
    id: 6,
    name: 'Authoritative Study',
    short: 'Study',
    objective: 'Study the authoritative source end-to-end for the essential nodes, with retrieval after every section.',
    entry: { requires: [2], hard: false, text: 'The map tells you which sections are essential.' },
    suggestedMin: [45, 120],
    activities: [
      'Study one essential section at a time from the primary source',
      'After each section, close it and write a closed-book summary',
      'Turn each summary into 2–3 review cards',
      'Mark claims you could not verify',
    ],
    artifact: { kinds: ['note'], description: 'Study notes with closed-book summaries and source references.' },
    exit: { mode: 'artifact', description: 'Study notes are attached.' },
    failureModes: ['Tutorial hell — reading/watching without building', 'Highlighting and rereading instead of retrieval'],
    remediation: 'Stop reading; go to Stage 7 and run one guided experiment.',
    promptIds: ['source-discovery', 'flashcard-generation'],
    techniques: ['retrieval-practice', 'spacing', 'rereading-highlighting'],
  },
  {
    id: 7,
    name: 'Guided Experimentation',
    short: 'Experiment',
    objective: 'Run experiments that test your model: predict first, run, explain the difference.',
    entry: { requires: [4], hard: false, text: 'You need a model to test.' },
    suggestedMin: [30, 90],
    activities: [
      'Write a hypothesis and a concrete prediction before running anything',
      'Run the lab; record the actual result',
      'Explain any mismatch between prediction and result',
      'Use the hint ladder only if stuck — hints are recorded',
    ],
    artifact: { kinds: ['experiment'], description: 'An experiment log: hypothesis → prediction → result → explanation.' },
    exit: { mode: 'artifact', description: 'An experiment log is attached.' },
    failureModes: ['Running before predicting', 'Asking AI for the answer instead of a hint'],
    remediation: 'Repeat with a written prediction; cap hints at H3.',
    promptIds: ['guided-experiment', 'code-prediction', 'hint-tutor'],
    techniques: ['worked-examples', 'productive-failure', 'generation-effect'],
  },
  {
    id: 8,
    name: 'Independent Implementation',
    short: 'Implement',
    objective: 'Implement {{concept}} from a blank file with no AI and no completions, and test it yourself.',
    entry: { requires: [7], hard: true, text: 'Requires Stage 7 (Guided Experimentation) to be complete.' },
    suggestedMin: [45, 180],
    activities: [
      'Turn off AI completions and assistants in your editor',
      'Implement from a blank file — no copying from earlier labs',
      'Write your own tests first or alongside',
      'Record the result as AI-free implementation evidence',
    ],
    artifact: { kinds: ['repo', 'test'], description: 'Repository link + an AI-free implementation evidence record that passes your own tests.' },
    exit: { mode: 'check', check: 'ai-free-implementation', description: 'An AI-free, non-pasted implementation that passes your own tests is recorded.' },
    failureModes: ['Pasting code from a lab or AI (flagged as unverified)', 'Leaving completions on'],
    remediation: 'Delete the code, wait a day, and re-implement from memory.',
    promptIds: ['coding-challenge'],
    techniques: ['generation-effect', 'deliberate-practice', 'desirable-difficulties'],
    aiFreeCore: true,
  },
  {
    id: 9,
    name: 'Failure & Debugging',
    short: 'Debug',
    objective: 'Inject faults, observe symptoms, and diagnose them within a time box using logs and profilers.',
    entry: { requires: [8], hard: false, text: 'Debug code you understand — ideally your own implementation.' },
    suggestedMin: [30, 90],
    activities: [
      'Inject one fault (timeout, partition, race, bad input) without looking at which',
      'Set a time box and diagnose from symptoms only',
      'Write a debugging journal entry: symptom → hypotheses → evidence → root cause → fix → lesson',
      'Measure one performance characteristic before and after a change',
    ],
    artifact: { kinds: ['debug'], description: 'A debugging journal entry.' },
    exit: { mode: 'artifact', description: 'A debugging journal entry is attached.' },
    failureModes: ['Guess-and-check without hypotheses', 'Asking AI for the root cause'],
    remediation: 'AI may only ask questions (H1–H3) here; write hypotheses before touching code.',
    promptIds: ['debugging-challenge'],
    techniques: ['deliberate-practice', 'productive-failure', 'contrasting-cases'],
  },
  {
    id: 10,
    name: 'Teach-back',
    short: 'Teach',
    objective: 'Explain {{concept}} without notes — written or spoken — and have it scored on the rubric.',
    entry: { requires: [4], hard: false, text: 'Teach after you can derive the mechanism.' },
    suggestedMin: [15, 30],
    activities: [
      'Explain {{concept}} without notes: purpose, mechanism, failure modes, trade-offs',
      'Score it on accuracy, mechanism, completeness, clarity, misconceptions (0–4)',
      'Optionally paste it to the teach-back examiner after your attempt',
      'Answer the examiner’s probing follow-up',
    ],
    artifact: { kinds: ['teachback'], description: 'A recorded teach-back (text or link to a recording) and its rubric score.' },
    exit: { mode: 'check', check: 'teachback-recorded', description: 'A teach-back with rubric scores is recorded.' },
    failureModes: ['Reading notes aloud', 'Vague explanation that skips the mechanism'],
    remediation: 'Revisit Stage 4; rebuild the causal chain, then teach again.',
    promptIds: ['teachback-examiner'],
    techniques: ['self-explanation', 'retrieval-practice', 'generation-effect'],
  },
  {
    id: 11,
    name: 'Assessment',
    short: 'Assess',
    objective: 'Take the concept assessment and practical task unaided, after rating your confidence.',
    entry: { requires: [8, 10], hard: true, text: 'Requires Stage 8 (Independent Implementation) and Stage 10 (Teach-back).' },
    suggestedMin: [30, 60],
    activities: [
      'Rate your confidence (1–5) before starting',
      'Answer the assessment questions closed-book',
      'Complete the practical task without AI',
      'Follow the remediation route for any failed area',
    ],
    artifact: { kinds: ['test'], description: 'Assessment record (recorded automatically) with confidence rating.' },
    exit: { mode: 'check', check: 'assessment-taken', description: 'The assessment has been taken with a confidence rating.' },
    failureModes: ['Open-book assessment', 'Skipping the confidence rating (no calibration data)'],
    remediation: 'Failures route by type: conceptual → Stage 4, implementation → Stage 7, retention → Stage 12.',
    promptIds: ['mastery-assessment'],
    techniques: ['retrieval-practice', 'metacognition', 'mastery-learning'],
    aiFreeCore: true,
  },
  {
    id: 12,
    name: 'Long-term Retention',
    short: 'Retain',
    objective: 'Keep it: adaptive spaced retrieval for facts, and periodic re-implementation drills for skills.',
    entry: { requires: [6], hard: false, text: 'Cards come from your own study notes.' },
    suggestedMin: [10, 20],
    activities: [
      'Create or import at least 5 cards you have reviewed for accuracy',
      'Include one diagram-reconstruction and one implement-from-memory card',
      'Review due cards daily; rate honestly',
      'Do the 30-day delayed check when it is due',
    ],
    artifact: { kinds: [], description: 'At least 5 cards for this concept and at least one completed review.' },
    exit: { mode: 'check', check: 'cards-reviewed', description: '≥ 5 cards exist and at least one has been reviewed.' },
    failureModes: ['Importing AI cards unread', 'Rating "Good" when you hesitated'],
    remediation: 'Suspend cards you do not understand; rewrite them in your own words.',
    promptIds: ['flashcard-generation', 'cumulative-quiz'],
    techniques: ['spacing', 'retrieval-practice', 'interleaving'],
  },
  {
    id: 13,
    name: 'Transfer',
    short: 'Transfer',
    objective: 'Apply {{concept}} to an unfamiliar problem or a real project, and defend the trade-offs.',
    entry: { requires: [11], hard: false, text: 'Transfer is most meaningful after a passed assessment.' },
    suggestedMin: [60, 240],
    activities: [
      'Pick an unfamiliar scenario or a real project where {{concept}} applies',
      'Write an architecture decision record with ≥ 2 alternatives',
      'Get an independent architecture review (a second model only for contested claims)',
      'Record the unfamiliar-scenario solution as transfer evidence',
    ],
    artifact: { kinds: ['repo', 'adr'], description: 'A project repo or an ADR — or transfer evidence.' },
    exit: { mode: 'artifact-or-check', check: 'transfer-evidence', description: 'A repo/ADR is attached or transfer evidence is recorded.' },
    failureModes: ['Only applying it to familiar textbook examples', 'Letting AI design and calling it transfer'],
    remediation: 'Choose a scenario you have not seen solved; write the ADR before asking for review.',
    promptIds: ['architecture-review', 'code-review', 'project-generation', 'interview-prep'],
    techniques: ['transfer', 'contrasting-cases', 'cognitive-apprenticeship'],
  },
];

export function stageDef(id: number): StageDef {
  return STAGES[Math.max(0, Math.min(13, id))];
}

/** Assessment failure routing: conceptual → 4, implementation → 7, retention → 12. */
export const ERROR_ROUTE: Record<'conceptual' | 'implementation' | 'retention', StageId> = {
  conceptual: 4,
  implementation: 7,
  retention: 12,
};
