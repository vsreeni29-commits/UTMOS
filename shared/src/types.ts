// UTMOS domain types. Every entity here round-trips through JSON export/import.

export type Level = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type StageId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;
export const STAGE_IDS: StageId[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

export type IntendedUse = 'interview' | 'production' | 'architecture' | 'curiosity';
export type ConceptType =
  | 'protocol'
  | 'language-feature'
  | 'algorithm'
  | 'architecture'
  | 'tool'
  | 'theory'
  | 'general';
export type ConceptStatus = 'active' | 'paused' | 'archived';
export type Depth = 'foundations' | 'core' | 'advanced';

export type StageState = 'not_started' | 'in_progress' | 'complete';

export type ArtifactKind =
  | 'note'
  | 'diagram'
  | 'repo'
  | 'experiment'
  | 'debug'
  | 'teachback'
  | 'test'
  | 'adr'
  | 'link';

export interface Artifact {
  id: string;
  kind: ArtifactKind;
  title: string;
  content?: string;
  url?: string | null;
  createdAt: string;
  /** Content was pasted rather than typed — treated as unverified evidence. */
  pasted?: boolean;
  /** Produced with AI help (prompt bridge output, AI hints, etc.). */
  aiAssisted?: boolean;
  /** Verify checklist state for AI-derived content. */
  verification?: VerificationState;
}

export interface VerificationState {
  checkedDocs: boolean;
  reproduced: boolean;
  crossChecked: boolean;
  versionNoted: string; // "tool/framework version + date" or ''
}

export interface StageStatus {
  state: StageState;
  startedAt?: string | null;
  completedAt?: string | null;
  checklist: Record<string, boolean>;
  artifacts: Artifact[];
  notes?: string;
  /** Set when an assessment routes the learner back to this stage. */
  reopenedReason?: string | null;
}

export type LevelEventKind = 'unlock' | 'decay' | 'restore' | 'claim-blocked' | 'claim-confirmed';
export interface LevelEvent {
  at: string;
  kind: LevelEventKind;
  level: Level; // earned (evidence) level at that moment
  effectiveLevel: Level;
  reason: string;
  evidenceId?: string | null;
}

export interface MapNode {
  id: string;
  name: string;
  dimension: string;
  essential: boolean;
  objectives: string[];
  known?: boolean;
  expandedConceptId?: string | null;
}
export interface MapEdge {
  from: string; // node id
  to: string; // node id
  type: 'prereq' | 'related';
}
export interface SourceRef {
  title: string;
  url: string | null;
  type: string;
  authority: string; // 'official' | 'spec' | 'textbook' | 'course' | 'community' | 'unverified'
}
export interface KnowledgeMap {
  summary: string;
  prerequisites: { name: string; essential: boolean; why: string }[];
  nodes: MapNode[];
  edges: MapEdge[];
  misconceptions: string[];
  experiments: string[];
  sources: SourceRef[];
  importedAt?: string;
  aiAssisted?: boolean;
  verification?: VerificationState;
  warnings?: string[];
}

export interface DiagnosticQuestion {
  id: string;
  prompt: string;
  options: string[];
  /** For self-probe questions: score per option (0..3). For MCQ: index of correct answer. */
  correctIndex?: number;
  optionScores?: number[];
  probes: 'prerequisite' | 'misconception' | 'core';
  prereq?: string;
  explanation?: string;
}
export interface DiagnosticResult {
  takenAt: string;
  score: number; // 0..1
  depth: Depth;
  startStage: StageId;
  weakPrereqs: string[];
  misconceptionsHit: string[];
  answers: Record<string, number>;
}

export interface StagePlan {
  activities: string[];
  lab?: string;
  notes?: string;
}

export type ErrorType = 'conceptual' | 'implementation' | 'retention';

export interface Exercise {
  id: string;
  rung: number; // 0..13 (index into PRACTICE_RUNGS)
  title: string;
  prompt: string;
  workedExample?: string;
  starter?: string;
  predictionPrompt?: string;
  expectedOutput?: string;
  /** hints[0] = H1 … hints[4] = H5 (full solution) */
  hints: [string, string, string, string, string];
  timeBoxMin: number;
  aiFree?: boolean;
}

export interface AssessmentQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  errorType: ErrorType;
  explanation: string;
}
export interface Assessment {
  id: string;
  title: string;
  questions: AssessmentQuestion[];
  practical: { title: string; prompt: string; timeBoxMin: number };
  passMark: number; // 0..1
}

export type CoverageState = 'todo' | 'covered' | 'na';

export interface Concept {
  id: string;
  name: string;
  domain: string;
  parentId: string | null;
  prereqIds: string[];
  relatedIds: string[];
  objective: string;
  targetLevel: Level;
  effectiveLevel: Level;
  levelHistory: LevelEvent[];
  stageStatus: Record<string, StageStatus>; // keys "0".."13"
  misconceptions: string[];
  gaps: string[];
  importance: number; // 1..5
  timeInvested: number; // minutes (informational only — never raises mastery)
  createdAt: string;
  // --- details (stored as jsonb) ---
  conceptType: ConceptType;
  intendedUse: IntendedUse;
  familiarity: number; // 0..4 self-rated
  status: ConceptStatus;
  currentStage: StageId;
  knowledgeMap: KnowledgeMap | null;
  diagnosticQuestions: DiagnosticQuestion[];
  diagnostic: DiagnosticResult | null;
  stagePlans: Record<string, StagePlan>;
  exercises: Exercise[];
  assessment: Assessment | null;
  effort: { hours: number; note: string } | null;
  coverage: Record<string, CoverageState>;
  levelBand?: string;
  isDemo?: boolean;
}

export type EvidenceType =
  | 'quiz'
  | 'teachback'
  | 'lab'
  | 'implementation'
  | 'debug'
  | 'optimization'
  | 'adr'
  | 'transfer'
  | 'retention';

export interface Evidence {
  id: string;
  conceptId: string;
  level: Level; // the level this evidence was submitted toward
  type: EvidenceType;
  artifactRef: string | null;
  score: number; // normalised 0..1
  rubric: Record<string, number>; // 0..4 per dimension
  hintMax: number; // 0..5
  aiAssisted: boolean;
  confidenceBefore: number | null; // 1..5
  date: string;
  // --- details ---
  passed: boolean;
  pasted?: boolean;
  notesUsed?: boolean;
  passesOwnTests?: boolean;
  withinTimeBox?: boolean;
  improvementPct?: number | null;
  alternativesConsidered?: number;
  checksLevel?: Level | null; // retention: the level being re-verified
  delayDays?: number | null; // retention: days since the evidence being re-checked
  source?: 'assessment' | 'exercise' | 'teachback' | 'manual' | 'delayed-check' | 'seed';
  errorTypes?: ErrorType[];
  notes?: string;
}

export type CardType = 'qa' | 'predict' | 'explain' | 'diagram' | 'implement' | 'debug';

export interface FsrsState {
  stability: number;
  difficulty: number;
  due: string;
  lastReview: string | null;
  reps: number;
  lapses: number;
  state: 'new' | 'learning' | 'review' | 'relearning';
  // SM-2 fallback fields
  ease?: number;
  intervalDays?: number;
}

export interface Card {
  id: string;
  conceptId: string;
  type: CardType;
  front: string;
  back: string;
  importance: number; // 1..5
  fsrs: FsrsState;
  createdAt: string;
  procedural?: boolean;
  suspended?: boolean;
  tags?: string[];
  aiGenerated?: boolean;
}

export type Rating = 1 | 2 | 3 | 4; // Again, Hard, Good, Easy

export interface ReviewLog {
  id: string;
  cardId: string;
  conceptId: string;
  rating: Rating;
  reviewedAt: string;
  dueAt: string;
  elapsedDays: number;
  scheduledDays: number;
  retrievability: number;
}

export type SessionMode = 'new' | 'implementation' | 'revision' | 'assessment';

export type PlanStepKind =
  | 'review'
  | 'prediction'
  | 'stage'
  | 'exercise'
  | 'experiment'
  | 'debug'
  | 'teachback'
  | 'assessment'
  | 'delayed-check'
  | 'diagram'
  | 'interleaved'
  | 'remediation'
  | 'reentry'
  | 'log';

export interface PlanStep {
  id: string;
  kind: PlanStepKind;
  title: string;
  minutes: number;
  why: string;
  conceptId?: string | null;
  stage?: StageId | null;
  taskId?: string | null;
  href?: string;
}

export interface Session {
  id: string;
  date: string;
  budgetMin: number;
  mode: SessionMode;
  plannedSteps: PlanStep[];
  completedSteps: string[];
  notes: string;
  endedAt?: string | null;
  recovery?: boolean;
}

export type JournalTemplateId =
  | 'concept-card'
  | 'technical-note'
  | 'session-log'
  | 'experiment-log'
  | 'debugging-journal'
  | 'flashcard'
  | 'assessment-record'
  | 'portfolio-entry'
  | 'weekly-review'
  | 'monthly-audit';

export interface JournalEntry {
  id: string;
  template: JournalTemplateId;
  conceptId: string | null;
  fields: Record<string, string>;
  date: string;
}

export interface Attempt {
  id: string;
  conceptId: string;
  exerciseId: string;
  rung: number;
  hintMax: number;
  aiAssisted: boolean;
  prediction: string;
  predictionCorrect: boolean | null;
  pasted: boolean;
  passed: boolean;
  minutes: number;
  date: string;
  notes?: string;
  evidenceId?: string | null;
}

export type TaskKind = 'remediation' | 'delayed-check';
export interface Task {
  id: string;
  conceptId: string | null;
  kind: TaskKind;
  title: string;
  detail: string;
  due: string;
  doneAt: string | null;
  createdAt: string;
  stage?: StageId | null;
  checksLevel?: Level | null;
  sourceEvidenceId?: string | null;
}

export interface PromptTemplate {
  id: string;
  name: string;
  stage: StageId | null;
  purpose: string;
  recommendedTool: string;
  aiRole: string;
  inputs: string[];
  template: string;
  expectedOutput: string;
  outputSchema?: OutputSchemaId | null;
  verifyBy: string;
  nextActivity: string;
  fullyWritten?: boolean;
  category?: string;
}
export type OutputSchemaId = 'decomposition' | 'diagnostic' | 'flashcards' | 'teachback' | 'quiz';

export interface Tool {
  id: string;
  name: string;
  purpose: string;
  bestStages: StageId[];
  strengths: string[];
  limitations: string[];
  cost: string;
  freeTier: string;
  interactivity: 'low' | 'medium' | 'high';
  alternatives: string[];
  url?: string | null;
  verifyNote: string;
}

export type AiAllowed = 'yes' | 'verify' | 'hints-only' | 'no' | 'limited' | 'after-attempt' | 'practical-no' | 'generation-only';
export interface OrchestrationRow {
  stage: StageId;
  activity: string;
  primaryTool: string;
  secondTool: string | null;
  secondToolWhy: string | null;
  aiRole: string;
  aiAllowed: AiAllowed;
  hallucinationRisk: 'low' | 'medium' | 'high';
  passiveRisk: 'low' | 'medium' | 'high';
  freeTier: string;
}

export interface Settings {
  dailyBudgetMin: number;
  preferredTimes: string[]; // "HH:MM"
  targetRetention: number; // 0.70..0.97
  aiStrictness: 'strict' | 'balanced' | 'exploratory';
  theme: 'system' | 'light' | 'dark';
  scheduler: 'fsrs' | 'sm2';
  maxReviewsPerDay: number;
  newCardsPerDay: number;
  clockOffsetDays: number; // simulation only
  timezone: string;
  lastActiveAt: string | null;
  recoveryDismissedAt?: string | null;
  webhookToken?: string | null;
  defaultMode: SessionMode;
}

export interface WebhookEvent {
  id: string;
  receivedAt: string;
  payload: unknown;
  status: 'recorded' | 'journaled' | 'rejected';
  note?: string;
}

export interface Workspace {
  format: 'utmos-workspace';
  version: 1;
  exportedAt: string;
  settings: Settings;
  concepts: Concept[];
  evidence: Evidence[];
  cards: Card[];
  reviewLogs: ReviewLog[];
  sessions: Session[];
  journal: JournalEntry[];
  attempts: Attempt[];
  tasks: Task[];
  prompts: PromptTemplate[];
  tools: Tool[];
  orchestration: OrchestrationRow[];
  webhookEvents: WebhookEvent[];
}

/** A partial set of changes returned by mutating API calls. */
export interface Delta {
  concepts?: Concept[];
  evidence?: Evidence[];
  cards?: Card[];
  reviewLogs?: ReviewLog[];
  sessions?: Session[];
  journal?: JournalEntry[];
  attempts?: Attempt[];
  tasks?: Task[];
  prompts?: PromptTemplate[];
  tools?: Tool[];
  orchestration?: OrchestrationRow[];
  settings?: Settings;
  removed?: Partial<Record<CollectionKey, string[]>>;
}
export type CollectionKey =
  | 'concepts'
  | 'evidence'
  | 'cards'
  | 'reviewLogs'
  | 'sessions'
  | 'journal'
  | 'attempts'
  | 'tasks'
  | 'prompts'
  | 'tools';
