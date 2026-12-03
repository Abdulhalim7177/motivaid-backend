import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, type TestApp } from './support/test-app.js';

let t: TestApp;
const server = () => t.app.getHttpServer();

async function signUp(email: string) {
  const res = await request(server())
    .post('/auth/register')
    .send({ email, password: 'sync-test-pass-1', full_name: email.split('@')[0] })
    .expect(201);
  return { token: res.body.access_token as string, id: res.body.user.id as string };
}

const push = (token: string, changes: unknown[]) =>
  request(server()).post('/sync/push').set('authorization', `Bearer ${token}`).send({ changes }).expect(200);

const pull = (token: string, since?: string) =>
  request(server())
    .get('/sync/pull')
    .query(since ? { since } : {})
    .set('authorization', `Bearer ${token}`)
    .expect(200);

const statuses = (res: request.Response) =>
  res.body.results.map((r: { status: string; reason?: string }) => (r.reason ? `${r.status}:${r.reason}` : r.status));

let alice: { token: string; id: string };
let bob: { token: string; id: string };
const profileId = randomUUID();
const caseId = randomUUID();

beforeAll(async () => {
  t = await createTestApp('sync');
  alice = await signUp('alice@example.com');
  bob = await signUp('bob@example.com');
});
afterAll(() => t.close());

describe('sync', () => {
  it('round-trips a case written offline, in the shape SQLite stores it', async () => {
    const vitalId = randomUUID();
    const res = await push(alice.token, [
      {
        table: 'maternal_profiles',
        op: 'INSERT',
        record_id: profileId,
        data: {
          id: profileId,
          patient_name: 'Fatima Musa',
          age: 29,
          parity: 2,
          has_anemia: 1,
          other_risk_factors: '["obesity"]',
          risk_level: 'high',
          created_by: bob.id, // the server ignores this
          created_at: '2026-12-03 10:00:00',
          is_synced: 0,
        },
      },
      {
        table: 'pph_cases',
        op: 'INSERT',
        record_id: caseId,
        data: {
          maternal_profile_id: profileId,
          status: 'monitoring',
          blood_loss_ml: 350,
          cause_tone: 1,
          updated_at: '2026-12-03T10:05:00.000Z',
        },
      },
      {
        table: 'vital_signs',
        op: 'INSERT',
        record_id: vitalId,
        data: { pph_case_id: caseId, heart_rate: 96, blood_loss_ml: 420, blood_loss_method: 'ai_camera' },
      },
    ]);
    expect(statuses(res)).toEqual(['applied', 'applied', 'applied']);

    const { tables } = (await pull(alice.token)).body;
    expect(tables.maternal_profiles).toHaveLength(1);
    expect(tables.maternal_profiles[0]).toMatchObject({
      id: profileId,
      created_by: alice.id,
      has_anemia: true,
      other_risk_factors: ['obesity'],
      created_at: '2026-12-03T10:00:00.000Z',
    });
    expect(tables.pph_cases[0]).toMatchObject({ id: caseId, midwife_id: alice.id, cause_tone: true, blood_loss_ml: 350 });
    expect(tables.vital_signs[0]).toMatchObject({ id: vitalId, recorded_by: alice.id, blood_loss_method: 'ai_camera' });
    expect(tables.profiles[0].id).toBe(alice.id);
  });

  it('keeps the newest write (last write wins on updated_at)', async () => {
    const res = await push(alice.token, [
      { table: 'pph_cases', op: 'UPDATE', record_id: caseId, data: { status: 'active', updated_at: '2026-12-03T09:00:00.000Z' } },
      { table: 'pph_cases', op: 'UPDATE', record_id: caseId, data: { status: 'resolved', blood_loss_ml: 600, updated_at: '2026-12-03T10:10:00.000Z' } },
    ]);
    expect(statuses(res)).toEqual(['skipped:stale', 'applied']);
    expect((await pull(alice.token)).body.tables.pph_cases[0]).toMatchObject({ status: 'resolved', blood_loss_ml: 600 });
  });

  it("isolates users: no reading, overwriting or attaching to another user's rows", async () => {
    expect((await pull(bob.token)).body.tables.pph_cases).toHaveLength(0);

    const res = await push(bob.token, [
      { table: 'pph_cases', op: 'UPDATE', record_id: caseId, data: { status: 'hijacked', updated_at: '2030-01-01T00:00:00.000Z' } },
      { table: 'interventions', op: 'INSERT', record_id: randomUUID(), data: { pph_case_id: caseId, name: 'Oxytocin' } },
      { table: 'pph_cases', op: 'DELETE', record_id: caseId },
    ]);
    expect(statuses(res)).toEqual(['rejected:forbidden', 'rejected:parent_missing', 'rejected:forbidden']);
    expect((await pull(alice.token)).body.tables.pph_cases[0].status).toBe('resolved');
  });

  it('rejects invalid rows without blocking the rest of the batch', async () => {
    const res = await push(alice.token, [
      {
        table: 'identification_checks',
        op: 'INSERT',
        record_id: randomUUID(),
        data: { pph_case_id: caseId, check_number: 9, check_time: '2026-12-03T10:07:00Z', blood_loss_this_check: 10, cumulative_blood_loss: 360 },
      },
      {
        table: 'identification_checks',
        op: 'INSERT',
        record_id: randomUUID(),
        data: { pph_case_id: caseId, check_number: 1, check_time: '2026-12-03T10:07:00Z', blood_loss_this_check: 10, cumulative_blood_loss: 360 },
      },
    ]);
    expect(statuses(res)).toEqual(['rejected:invalid', 'applied']);
    expect(res.body.results[0].error).toContain('check_number');
  });

  it('sends deletions to other devices on an incremental pull', async () => {
    const before = (await pull(alice.token)).body;
    const interventionId = randomUUID();
    await push(alice.token, [
      { table: 'interventions', op: 'INSERT', record_id: interventionId, data: { pph_case_id: caseId, name: 'Uterine massage' } },
    ]);
    await push(alice.token, [{ table: 'interventions', op: 'DELETE', record_id: interventionId }]);

    const after = (await pull(alice.token, before.next_since)).body;
    const row = after.tables.interventions.find((r: { id: string }) => r.id === interventionId);
    expect(row.deleted_at).not.toBeNull();
    // A full pull leaves deleted rows out.
    expect((await pull(alice.token)).body.tables.interventions.some((r: { id: string }) => r.id === interventionId)).toBe(false);
  });

  it('merges training progress created on two devices for the same content', async () => {
    const prisma = t.app.get(PrismaService);
    const content = await prisma.trainingContent.create({
      data: { title: 'E-MOTIVE basics', contentType: 'text', stage: 'Beginner', moduleType: 'E-MOTIVE_Steps', contentData: { body: 'x' }, sequenceOrder: 1 },
    });
    const phone = randomUUID();
    const tablet = randomUUID();
    const res = await push(alice.token, [
      { table: 'training_progress', op: 'INSERT', record_id: phone, data: { content_id: content.id, status: 'In Progress', updated_at: '2026-12-03T10:00:00.000Z' } },
      { table: 'training_progress', op: 'INSERT', record_id: tablet, data: { content_id: content.id, status: 'Completed', updated_at: '2026-12-03T11:00:00.000Z' } },
    ]);
    expect(statuses(res)).toEqual(['applied', 'applied']);
    const rows = (await pull(alice.token)).body.tables.training_progress;
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ content_id: content.id, status: 'Completed' });
    expect((await pull(alice.token)).body.tables.training_content.map((c: { title: string }) => c.title)).toContain('E-MOTIVE basics');
  });

  it("updates the caller's own profile only, never role or email", async () => {
    const res = await push(alice.token, [
      { table: 'profiles', op: 'UPDATE', record_id: alice.id, data: { voice_enabled: 0, voice_speed: 1.1, role: 'admin', email: 'x@y.z' } },
      { table: 'profiles', op: 'UPDATE', record_id: bob.id, data: { full_name: 'Not Bob' } },
    ]);
    expect(statuses(res)).toEqual(['applied', 'rejected:forbidden']);
    expect((await pull(alice.token)).body.tables.profiles[0]).toMatchObject({
      role: 'midwife',
      email: 'alice@example.com',
      voice_enabled: false,
      voice_speed: 1.1,
    });
  });

  it('validates the batch envelope', async () => {
    await request(server())
      .post('/sync/push')
      .set('authorization', `Bearer ${alice.token}`)
      .send({ changes: [{ table: 'users', op: 'INSERT', record_id: randomUUID() }] })
      .expect(400);
    await request(server()).post('/sync/push').send({ changes: [] }).expect(401);
  });
});
