import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, type TestApp } from './support/test-app.js';

let t: TestApp;
const server = () => t.app.getHttpServer();
let token: string;
const ids: Record<string, string> = {};

const push = (changes: unknown[]) =>
  request(server()).post('/sync/push').set('authorization', `Bearer ${token}`).send({ changes }).expect(200);
const evaluate = () =>
  request(server()).post('/training/progression').set('authorization', `Bearer ${token}`).expect(200);
const complete = (key: string) => ({
  table: 'training_progress',
  op: 'INSERT',
  record_id: randomUUID(),
  data: { content_id: ids[key], status: 'Completed', updated_at: new Date().toISOString() },
});
/** The app's claimed score is ignored: the server grades assessment_data. */
const assessment = (key: string, assessmentData: unknown, claimedScore = 100) => ({
  table: 'training_assessments',
  op: 'INSERT',
  record_id: randomUUID(),
  data: { content_id: ids[key], score: claimedScore, is_passed: 1, attempt_number: 1, assessment_data: JSON.stringify(assessmentData) },
});
const QUIZ = {
  questions: [
    { id: 'q1', options: ['a', 'b'], correctIndex: 1 },
    { id: 'q2', options: ['a', 'b'], correctIndex: 0 },
  ],
};
const SCENARIO = {
  definition: {
    initial_state: { heart_rate: 110, shock_index: 1.15, systolic_bp: 95, diastolic_bp: 60, is_conscious: true, blood_loss_ml: 550 },
    critical_time_limit: 120,
    target_interventions: ['massage', 'oxytocin', 'txa'],
  },
};

beforeAll(async () => {
  t = await createTestApp('progression');
  const res = await request(server())
    .post('/auth/register')
    .send({ email: 'trainee@example.com', password: 'progression-pass-1', full_name: 'Trainee' })
    .expect(201);
  token = res.body.access_token;

  const prisma = t.app.get(PrismaService);
  const items: [string, string, string, number, object][] = [
    ['basics', 'text', 'Beginner', 1, {}],
    ['quiz', 'quiz', 'Intermediate', 2, QUIZ],
    ['scenario', 'scenario', 'Advanced', 3, SCENARIO],
  ];
  for (const [key, contentType, stage, order, contentData] of items) {
    const row = await prisma.trainingContent.create({
      data: { title: key, contentType, stage, moduleType: 'E-MOTIVE_Steps', contentData, sequenceOrder: order },
    });
    ids[key] = row.id;
  }
});
afterAll(() => t.close());

describe('training progression', () => {
  it('refuses certificates and stage changes pushed by the app', async () => {
    const res = await push([
      {
        table: 'certificates',
        op: 'INSERT',
        record_id: randomUUID(),
        data: { certificate_type: 'E-MOTIVE Master', issue_date: new Date().toISOString(), identifier: 'CERT-FAKE' },
      },
      { table: 'profiles', op: 'UPDATE', record_id: (await evaluate()).body.profile.id, data: { current_training_stage: 'Advanced', training_completion_percentage: 100 } },
    ]);
    expect(res.body.results.map((r: { status: string; reason?: string }) => r.reason ?? r.status)).toEqual(['read_only', 'applied']);
    const { profile, certificates } = (await evaluate()).body;
    expect(profile).toMatchObject({ current_training_stage: 'Beginner', training_completion_percentage: 0 });
    expect(certificates).toEqual([]);
    await request(server())
      .patch('/users/me')
      .set('authorization', `Bearer ${token}`)
      .send({ current_training_stage: 'Advanced' })
      .expect(400);
  });

  it('advances a stage when every item in it is complete', async () => {
    await push([complete('basics')]);
    const body = (await evaluate()).body;
    expect(body.advanced_to).toBe('Intermediate');
    expect(body.profile).toMatchObject({ current_training_stage: 'Intermediate', training_completion_percentage: 33 });
  });

  it('grades quizzes itself and ignores the score the app claims', async () => {
    const res = await push([complete('quiz'), assessment('quiz', { answers: [1, 1] }, 100)]);
    expect(res.body.results.map((r: { status: string }) => r.status)).toEqual(['applied', 'applied']);
    expect((await evaluate()).body.profile.current_training_stage).toBe('Intermediate');
    const pulled = await request(server()).get('/sync/pull').set('authorization', `Bearer ${token}`).expect(200);
    expect(pulled.body.tables.training_assessments[0]).toMatchObject({ score: 50, is_passed: false });

    const missing = await push([assessment('quiz', {}, 100)]);
    expect(missing.body.results[0]).toMatchObject({ status: 'rejected', reason: 'invalid' });

    await push([assessment('quiz', { answers: { q1: 1, q2: 0 } }, 0)]);
    expect((await evaluate()).body.advanced_to).toBe('Advanced');
  });

  it('replays scenarios: a run that would have failed scores 0', async () => {
    // Too slow: the 120 s limit passes before the last intervention.
    await push([
      complete('scenario'),
      assessment('scenario', { intervention_log: [{ id: 'massage', at_seconds: 5 }, { id: 'oxytocin', at_seconds: 10 }, { id: 'txa', at_seconds: 130 }] }),
    ]);
    const body = (await evaluate()).body;
    expect(body.certificates).toEqual([]);
    expect(body.profile.training_completion_percentage).toBe(67);
  });

  it('issues the master certificate once, with a server-made identifier', async () => {
    await push([
      assessment('scenario', { intervention_log: [{ id: 'massage', at_seconds: 5 }, { id: 'oxytocin', at_seconds: 12 }, { id: 'txa', at_seconds: 20 }] }),
    ]);
    const first = (await evaluate()).body;
    expect(first.certificates_issued).toEqual(['E-MOTIVE Master']);
    expect(first.profile.training_completion_percentage).toBe(100);
    expect(first.certificates).toHaveLength(1);
    expect(first.certificates[0]).toMatchObject({ certificate_type: 'E-MOTIVE Master', score: 100 });
    expect(first.certificates[0].identifier).toMatch(/^CERT-[A-Z2-9]{12}$/);

    const [again, concurrent] = await Promise.all([evaluate(), evaluate()]);
    expect(again.body.certificates_issued).toEqual([]);
    expect(concurrent.body.certificates).toHaveLength(1);

    const pulled = await request(server()).get('/sync/pull').set('authorization', `Bearer ${token}`).expect(200);
    expect(pulled.body.tables.certificates[0].identifier).toBe(first.certificates[0].identifier);
  });
});

describe('assessment attempts', () => {
  it('never re-grades an assessment and caps attempts per hour, even in parallel', async () => {
    const res = await request(server())
      .post('/auth/register')
      .send({ email: 'limits@example.com', password: 'progression-pass-1', full_name: 'Limits' })
      .expect(201);
    const auth = `Bearer ${res.body.access_token}`;
    const send = (changes: unknown[]) => request(server()).post('/sync/push').set('authorization', auth).send({ changes }).expect(200);

    const first = assessment('quiz', { answers: [0, 0] });
    await send([first]);
    // Same id again with right answers: a duplicate, still graded 50.
    const again = await send([{ ...first, data: { ...first.data, assessment_data: JSON.stringify({ answers: [1, 0] }) } }]);
    expect(again.body.results[0]).toMatchObject({ status: 'skipped', reason: 'duplicate' });

    const results = await Promise.all(Array.from({ length: 12 }, () => send([assessment('quiz', { answers: [1, 0] })])));
    const statuses = results.map((r) => r.body.results[0].status);
    expect(statuses.filter((s) => s === 'applied')).toHaveLength(9);
    expect(statuses.filter((s) => s === 'rejected')).toHaveLength(3);
  });
});
