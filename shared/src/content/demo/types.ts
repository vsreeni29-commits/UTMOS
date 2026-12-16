import type {
  ArtifactKind,
  Assessment,
  CardType,
  ConceptType,
  DiagnosticQuestion,
  EvidenceType,
  Exercise,
  IntendedUse,
  JournalTemplateId,
  Level,
  StageId,
  StagePlan,
} from '../../types';
import type { DecompositionOutput } from '../../validation';

export interface DemoEvidence {
  type: EvidenceType;
  daysAgo: number;
  score: number;
  passed?: boolean;
  confidenceBefore?: number | null;
  hintMax?: number;
  aiAssisted?: boolean;
  notesUsed?: boolean;
  passesOwnTests?: boolean;
  pasted?: boolean;
  rubric?: Record<string, number>;
  source?: 'assessment' | 'exercise' | 'teachback' | 'manual' | 'seed';
  notes: string;
  exerciseIndex?: number;
}

export interface DemoSpec {
  key: string;
  name: string;
  domain: string;
  conceptType: ConceptType;
  intendedUse: IntendedUse;
  familiarity: number;
  targetLevel: Level;
  importance: number;
  objective: string;
  levelBand: string;
  effort: { hours: number; note: string };
  createdDaysAgo: number;
  prereqKeys: string[];
  relatedKeys: string[];
  map: DecompositionOutput | null;
  diagnostic: Omit<DiagnosticQuestion, 'id'>[];
  stagePlans: Partial<Record<StageId, StagePlan>>;
  cards: { type: CardType; front: string; back: string; importance: number }[];
  exercises: Omit<Exercise, 'id'>[];
  assessment: Omit<Assessment, 'id' | 'questions'> & { questions: Omit<Assessment['questions'][number], 'id'>[] } | null;
  progress: {
    stagesComplete: StageId[];
    stageInProgress?: StageId;
    artifacts: { stage: StageId; kind: ArtifactKind; title: string; content?: string; url?: string; aiAssisted?: boolean }[];
    checklist?: Partial<Record<StageId, number[]>>;
    evidence: DemoEvidence[];
    reviewedCards: number; // how many cards have review history
    journal?: { template: JournalTemplateId; daysAgo: number; fields: Record<string, string> }[];
    diagnosticAnswers?: number[];
    timeInvested: number;
    misconceptions?: string[];
    gaps?: string[];
  };
}
