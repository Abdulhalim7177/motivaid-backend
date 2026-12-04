import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, type TestApp } from './support/test-app.js';

let t: TestApp;
const server = () => t.app.getHttpServer();
const auth = (token: string) => ({ authorization: `Bearer ${token}` });

/** `facility` is the admin-assigned facility id (what npm run user:role --facility sets). */
async function account(email: string, facility: string | null, role?: 'supervisor' | 'admin') {
  const res = await request(server())
    .post('/auth/register')
    .send({ email, password: 'supervisor-pass-1', full_name: email.split('@')[0] })
    .expect(201);
  await t.app.get(PrismaService).user.update({ where: { id: res.body.user.id }, data: { facilityId: facility, ...(role && { role }) } });
  return { id: res.body.user.id as string, token: res.body.access_token as string };
}

async function addCase(token: string, data: Record<string, unknown>) {
  const profileId = randomUUID();
  const caseId = randomUUID();
  await request(server())
    .post('/sync/push')
    .set(auth(token))
    .send({
      changes: [
        { table: 'maternal_profiles', op: 'INSERT', record_id: profileId, data: { patient_name: 'P', age: 30, risk_level: data.risk ?? 'low' } },
        { table: 'pph_cases', op: 'INSERT', record_id: caseId, data: { maternal_profile_id: profileId, status: 'monitoring', ...data, risk: undefined } },
      ],
    })
    .expect(200);
  return caseId;
}

let midwifeA: { id: string; token: string };
let midwifeB: { id: string; token: string };
let supervisor: { id: string; token: string };
let admin: { id: string; token: string };

beforeAll(async () => {
  t = await createTestApp('supervisor');
  midwifeA = await account('a@clinic-one.test', 'clinic-one');
  midwifeB = await account('b@clinic-two.test', 'clinic-two');
  supervisor = await account('sup@clinic-one.test', 'clinic-one', 'supervisor');
  admin = await account('admin@motivaid.test', null, 'admin');

  await addCase(midwifeA.token, { risk: 'high' });
  await addCase(midwifeA.token, { outcome: 'resolved', status: 'resolved' });
  await addCase(midwifeB.token, { escalated: 1 });
});
afterAll(() => t.close());

describe('supervisor API', () => {
  it('is forbidden to midwives', async () => {
    await request(server()).get('/supervisor/summary').set(auth(midwifeA.token)).expect(403);
    await request(server()).get('/supervisor/cases').set(auth(midwifeA.token)).expect(403);
    await request(server()).get('/supervisor/summary').expect(401);
  });

  it("shows a supervisor only their own facility's cases", async () => {
    const summary = (await request(server()).get('/supervisor/summary').set(auth(supervisor.token)).expect(200)).body;
    expect(summary.scope).toEqual({ facility: 'clinic-one' });
    expect(summary.cases).toMatchObject({ total: 2, active: 1, resolved: 1, active_high_risk: 1, escalated: 0 });
    expect(summary.midwives).toEqual([{ id: midwifeA.id, full_name: 'a', cases: 2, active: 1 }]);

    const list = (await request(server()).get('/supervisor/cases?status=active').set(auth(supervisor.token)).expect(200)).body;
    expect(list.cases).toHaveLength(1);
    expect(list.cases[0]).toMatchObject({ midwife: { id: midwifeA.id }, patient: { risk_level: 'high' } });
  });

  it('shows an admin every facility, with paging', async () => {
    const summary = (await request(server()).get('/supervisor/summary').set(auth(admin.token)).expect(200)).body;
    expect(summary.cases.total).toBe(3);

    const first = (await request(server()).get('/supervisor/cases?limit=2').set(auth(admin.token)).expect(200)).body;
    expect(first.cases).toHaveLength(2);
    const second = (await request(server()).get(`/supervisor/cases?limit=2&cursor=${first.next_cursor}`).set(auth(admin.token)).expect(200)).body;
    expect(second.cases).toHaveLength(1);
    expect(second.next_cursor).toBeNull();
    const ids = [...first.cases, ...second.cases].map((c: { id: string }) => c.id);
    expect(new Set(ids).size).toBe(3);
  });

  it("can't be widened by editing the free-text facility on the profile", async () => {
    await request(server()).patch('/users/me').set(auth(supervisor.token)).send({ facility_location: 'Clinic Two' }).expect(200);
    await request(server()).patch('/users/me').set(auth(supervisor.token)).send({ facility_id: 'clinic-two' }).expect(400);
    await request(server())
      .post('/sync/push')
      .set(auth(supervisor.token))
      .send({ changes: [{ table: 'profiles', op: 'UPDATE', record_id: supervisor.id, data: { facility_id: 'clinic-two' } }] })
      .expect(200);
    const summary = (await request(server()).get('/supervisor/summary').set(auth(supervisor.token)).expect(200)).body;
    expect(summary.scope).toEqual({ facility: 'clinic-one' });
    expect(summary.cases.total).toBe(2);
  });

  it('shows a supervisor with no facility nothing, not everything', async () => {
    const lost = await account('lost@nowhere.test', null, 'supervisor');
    const summary = (await request(server()).get('/supervisor/summary').set(auth(lost.token)).expect(200)).body;
    expect(summary.cases.total).toBe(0);
  });

  it('leaves the other routes as they were', async () => {
    await request(server()).get('/users/me').set(auth(midwifeA.token)).expect(200);
    await request(server()).get('/health').expect(200);
  });
});
