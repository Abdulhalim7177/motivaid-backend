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
const assessment = (key: string, score: number) => ({
  table: 'training_assessments',
  op: 'INSERT',
  record_id: randomUUID(),
  data: { content_id: ids[key], score, is_passed: score >= 85, attempt_number: 1, assessment_data: '{}' },
});

beforeAll(async () => {
  t = await createTestApp('progression');
  const res = await request(server())
    .post('/auth/register')
    .send({ email: 'trainee@example.com', password: 'progression-pass-1', full_name: 'Trainee' })
    .expect(201);
  token = res.body.access_token;

  const prisma = t.app.get(PrismaService);
  const items: [string, string, string, number][] = [
    ['basics', 'text', 'Beginner', 1],
    ['quiz', 'quiz', 'Intermediate', 2],
    ['scenario', 'scenario', 'Advanced', 3],
  ];
  for (const [key, contentType, stage, order] of items) {
    const row = await prisma.trainingContent.create({
      data: { title: key, contentType, stage, moduleType: 'E-MOTIVE_Steps', contentData: {}, sequenceOrder: order },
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

  it('needs a passed assessment before a quiz counts as complete', async () => {
    await push([complete('quiz'), assessment('quiz', 60)]);
    expect((await evaluate()).body.profile.current_training_stage).toBe('Intermediate');
    await push([assessment('quiz', 90)]);
    expect((await evaluate()).body.advanced_to).toBe('Advanced');
  });

  it('issues the master certificate once, with a server-made identifier', async () => {
    await push([complete('scenario'), assessment('scenario', 92)]);
    const first = (await evaluate()).body;
    expect(first.certificates_issued).toEqual(['E-MOTIVE Master']);
    expect(first.profile.training_completion_percentage).toBe(100);
    expect(first.certificates).toHaveLength(1);
    expect(first.certificates[0]).toMatchObject({ certificate_type: 'E-MOTIVE Master', score: 92 });
    expect(first.certificates[0].identifier).toMatch(/^CERT-[A-Z2-9]{12}$/);

    const [again, concurrent] = await Promise.all([evaluate(), evaluate()]);
    expect(again.body.certificates_issued).toEqual([]);
    expect(concurrent.body.certificates).toHaveLength(1);

    const pulled = await request(server()).get('/sync/pull').set('authorization', `Bearer ${token}`).expect(200);
    expect(pulled.body.tables.certificates[0].identifier).toBe(first.certificates[0].identifier);
  });
});
