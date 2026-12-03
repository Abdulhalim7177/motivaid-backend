/**
 * Server-side grading of training assessments. The app records what the
 * trainee did (quiz answers, scenario interventions with their timing) and the
 * server works out the score from the content it holds, so a score can't be
 * claimed without the answers or actions that earn it.
 *
 * Scenario scoring mirrors the app's SimulationService exactly.
 */

export const PASS_SCORE = 85;

export interface Grade {
  score: number;
  isPassed: boolean;
  /** Merged into assessment_data so the app can show what the server decided. */
  details: Record<string, unknown>;
}

export class GradingError extends Error {}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// ------------------------------------------------------------------- quiz

interface QuizQuestion {
  id?: string;
  correctIndex: number;
  options?: unknown[];
}

/**
 * `assessment_data.answers`: the chosen option index for each question, either
 * an array in question order or an object keyed by question id.
 */
export function gradeQuiz(contentData: unknown, assessmentData: unknown): Grade {
  const questions = (isRecord(contentData) ? contentData.questions : undefined) as QuizQuestion[] | undefined;
  if (!Array.isArray(questions) || questions.length === 0) throw new GradingError('quiz has no questions');
  const answers = isRecord(assessmentData) ? assessmentData.answers : undefined;
  if (!Array.isArray(answers) && !isRecord(answers)) throw new GradingError('assessment_data.answers is required');

  let correct = 0;
  questions.forEach((q, i) => {
    const answer = Array.isArray(answers) ? answers[i] : q.id !== undefined ? answers[q.id] : undefined;
    if (Number.isInteger(answer) && answer === q.correctIndex) correct++;
  });
  const score = Math.round((correct / questions.length) * 10000) / 100;
  return {
    score,
    isPassed: score >= PASS_SCORE,
    details: { correctAnswers: correct, totalQuestions: questions.length },
  };
}

// --------------------------------------------------------------- scenario

interface ScenarioDefinition {
  initial_state: { blood_loss_ml: number; heart_rate: number; systolic_bp: number };
  target_interventions: string[];
  critical_time_limit: number;
}

interface LoggedIntervention {
  id: string;
  /** Whole seconds of simulation time elapsed when it was performed. */
  at_seconds: number;
}

/** Longest replay accepted; real runs end at the scenario's time limit. */
const MAX_REPLAY_SECONDS = 3600;

/**
 * `assessment_data.intervention_log`: `[{ id, at_seconds }]` in the order performed.
 * Replays the simulation second by second and scores it as SimulationService does.
 */
export function gradeScenario(contentData: unknown, assessmentData: unknown): Grade {
  const def = (isRecord(contentData) ? contentData.definition : undefined) as ScenarioDefinition | undefined;
  if (!def || !Array.isArray(def.target_interventions) || !def.initial_state || !(def.critical_time_limit > 0)) {
    throw new GradingError('scenario has no definition');
  }
  const log = isRecord(assessmentData) ? assessmentData.intervention_log : undefined;
  if (!Array.isArray(log)) throw new GradingError('assessment_data.intervention_log is required');

  const entries: LoggedIntervention[] = [];
  let previous = 0;
  for (const raw of log.slice(0, 100)) {
    if (!isRecord(raw) || typeof raw.id !== 'string' || !Number.isInteger(raw.at_seconds)) {
      throw new GradingError('intervention_log entries need an id and integer at_seconds');
    }
    const at = raw.at_seconds as number;
    if (at < previous || at > MAX_REPLAY_SECONDS) throw new GradingError('intervention_log must be in time order');
    previous = at;
    entries.push({ id: raw.id, at_seconds: at });
  }

  const patient = { ...def.initial_state };
  const performed: string[] = [];
  let outcome = null as 'success' | 'failure' | null;
  let elapsed = 0;
  let next = 0;

  const perform = (id: string) => {
    if (outcome || performed.includes(id)) return;
    performed.push(id);
    if (def.target_interventions.every((t) => performed.includes(t))) outcome = 'success';
  };
  const performDueAt = (second: number) => {
    while (next < entries.length && entries[next].at_seconds === second) perform(entries[next++].id);
  };

  performDueAt(0);
  while (!outcome && elapsed < MAX_REPLAY_SECONDS) {
    elapsed++;
    if (!performed.includes('txa') || !performed.includes('oxytocin')) {
      patient.blood_loss_ml += 5;
      if (elapsed % 10 === 0) {
        patient.heart_rate += 1;
        patient.systolic_bp -= 1;
      }
    } else {
      patient.blood_loss_ml += 0.5;
    }
    if (patient.blood_loss_ml > 2500 || elapsed > def.critical_time_limit) {
      outcome = 'failure';
      break;
    }
    performDueAt(elapsed);
    if (next >= entries.length && !outcome) {
      // Nothing more was done: the run would have gone on until it failed.
      outcome = 'failure';
    }
  }

  // A person needs at least a second per required intervention; faster is a forged log.
  if (outcome === 'success' && elapsed < def.target_interventions.length) {
    throw new GradingError('intervention_log is faster than a person can act');
  }
  const perSecond = new Map<number, number>();
  for (const e of entries) perSecond.set(e.at_seconds, (perSecond.get(e.at_seconds) ?? 0) + 1);
  if ([...perSecond.values()].some((n) => n > 2)) throw new GradingError('intervention_log has too many actions in one second');

  let score = 0;
  if (outcome === 'success') {
    score = 100;
    def.target_interventions.forEach((t, i) => {
      const at = performed.indexOf(t);
      if (at !== -1 && at !== i) score -= 10;
    });
    const ratio = elapsed / def.critical_time_limit;
    if (ratio > 0.8) score -= 10;
    if (ratio > 0.9) score -= 20;
    score -= performed.filter((i) => !def.target_interventions.includes(i)).length * 5;
    score = Math.max(0, score);
  }
  return {
    score,
    isPassed: outcome === 'success' && score >= PASS_SCORE,
    details: { outcome, time_elapsed_seconds: elapsed, interventions_performed: performed },
  };
}

export function gradeAssessment(contentType: string, contentData: unknown, assessmentData: unknown): Grade {
  if (contentType === 'quiz') return gradeQuiz(contentData, assessmentData);
  if (contentType === 'scenario') return gradeScenario(contentData, assessmentData);
  throw new GradingError(`${contentType} content has no assessment`);
}
