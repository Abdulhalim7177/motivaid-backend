import { GradingError, gradeQuiz, gradeScenario } from './assessment-grading.js';

const scenario = {
  definition: {
    initial_state: { heart_rate: 110, shock_index: 1.15, systolic_bp: 95, diastolic_bp: 60, is_conscious: true, blood_loss_ml: 550 },
    critical_time_limit: 100,
    target_interventions: ['massage', 'oxytocin', 'txa'],
  },
};
const run = (log: [string, number][]) =>
  gradeScenario(scenario, { intervention_log: log.map(([id, at_seconds]) => ({ id, at_seconds })) });

describe('gradeQuiz', () => {
  const quiz = { questions: [{ id: 'a', correctIndex: 2 }, { id: 'b', correctIndex: 0 }, { id: 'c', correctIndex: 1 }] };

  it('scores answers given in order or by question id', () => {
    expect(gradeQuiz(quiz, { answers: [2, 0, 1] })).toMatchObject({ score: 100, isPassed: true });
    expect(gradeQuiz(quiz, { answers: { a: 2, b: 1 } })).toMatchObject({ score: 33.33, isPassed: false });
  });

  it('refuses an assessment without answers', () => {
    expect(() => gradeQuiz(quiz, { correctAnswers: 3 })).toThrow(GradingError);
  });
});

describe('gradeScenario', () => {
  it('scores a quick run in the right order as 100', () => {
    expect(run([['massage', 3], ['oxytocin', 8], ['txa', 15]])).toMatchObject({ score: 100, isPassed: true });
  });

  it('applies the same penalties as the app (order, time, extra interventions)', () => {
    // All three targets out of position (the extra one shifts txa too), one unnecessary: 100 - 30 - 5.
    expect(run([['oxytocin', 3], ['massage', 5], ['fundal', 6], ['txa', 9]]).score).toBe(65);
    // Finished at 85% of the time limit: -10.
    expect(run([['massage', 3], ['oxytocin', 8], ['txa', 85]]).score).toBe(90);
  });

  it('fails a run that runs out of time or stops early', () => {
    expect(run([['massage', 3], ['oxytocin', 8], ['txa', 101]])).toMatchObject({ score: 0, isPassed: false });
    expect(run([['massage', 3]])).toMatchObject({ score: 0, details: expect.objectContaining({ outcome: 'failure' }) });
  });

  it('refuses logs no person could produce', () => {
    expect(() => run([['massage', 0], ['oxytocin', 0], ['txa', 1]])).toThrow(GradingError);
    expect(() => run([['massage', 1], ['oxytocin', 1], ['txa', 1]])).toThrow(GradingError);
  });

  it('refuses logs out of time order', () => {
    expect(() => run([['massage', 9], ['txa', 3]])).toThrow(GradingError);
  });
});
