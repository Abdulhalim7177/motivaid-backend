import { randomUUID } from 'node:crypto';
import { InMemoryDisk, STORAGE_MODULE_OPTIONS } from '@nestjs/storage';
import request from 'supertest';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestApp, type TestApp } from './support/test-app.js';

const disk = new InMemoryDisk();
let t: TestApp;
const server = () => t.app.getHttpServer();
const auth = (token: string) => ({ authorization: `Bearer ${token}` });

// The first bytes of a JPEG (SOI + JFIF APP0): enough for type detection.
const JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
  Buffer.alloc(64, 0),
  Buffer.from([0xff, 0xd9]),
]);

async function account(email: string, facilityId: string | null, role?: 'supervisor') {
  const res = await request(server()).post('/auth/register').send({ email, password: 'uploads-pass-1', full_name: 'U' }).expect(201);
  await t.app.get(PrismaService).user.update({ where: { id: res.body.user.id }, data: { facilityId, ...(role && { role }) } });
  return { id: res.body.user.id as string, token: res.body.access_token as string };
}

let owner: { id: string; token: string };
let other: { id: string; token: string };
let supervisor: { id: string; token: string };
let uploaded: { key: string; ref: string };

beforeAll(async () => {
  t = await createTestApp('uploads', { overrides: [{ provide: STORAGE_MODULE_OPTIONS, useValue: { default: 'images', disks: { images: disk } } }] });
  owner = await account('owner@clinic.test', 'clinic-1');
  other = await account('other@elsewhere.test', 'clinic-2');
  supervisor = await account('sup@clinic.test', 'clinic-1', 'supervisor');
});
afterAll(() => t.close());

describe('blood-loss photo uploads', () => {
  it("stores a photo under the caller's own key", async () => {
    const res = await request(server()).post('/uploads/blood-loss').set(auth(owner.token)).attach('image', JPEG, 'photo.jpg').expect(201);
    expect(res.body.key).toMatch(new RegExp(`^users/${owner.id}/blood-loss/[0-9a-f-]{36}\\.jpg$`));
    expect(res.body).toMatchObject({ content_type: 'image/jpeg', ref: `upload:${res.body.key}` });
    expect(disk.keys()).toContain(res.body.key);
    uploaded = res.body;
  });

  it('refuses files that are not images, whatever they claim to be', async () => {
    await request(server())
      .post('/uploads/blood-loss')
      .set(auth(owner.token))
      .attach('image', Buffer.from('<script>alert(1)</script>'), { filename: 'x.jpg', contentType: 'image/jpeg' })
      .expect(415);
    await request(server()).post('/uploads/blood-loss').attach('image', JPEG, 'photo.jpg').expect(401);
  });

  it('serves a photo to its owner and their facility supervisor only', async () => {
    const path = `/uploads/blood-loss/${uploaded.key.split('/')[1]}/${uploaded.key.split('/')[3]}`;
    const mine = await request(server()).get(path).set(auth(owner.token)).expect(200);
    expect(mine.headers['content-type']).toBe('image/jpeg');
    expect(mine.headers['x-content-type-options']).toBe('nosniff');
    await request(server()).get(path).set(auth(supervisor.token)).expect(200);
    await request(server()).get(path).set(auth(other.token)).expect(403);
    await request(server()).get(`/uploads/blood-loss/${owner.id}/..%2F..%2Fsecret`).set(auth(owner.token)).expect(400);
  });

  it("won't sync a device path or a reference to someone else's photo", async () => {
    const caseId = randomUUID();
    const push = (token: string, changes: unknown[]) =>
      request(server()).post('/sync/push').set(auth(token)).send({ changes }).expect(200);
    await push(other.token, [{ table: 'pph_cases', op: 'INSERT', record_id: caseId, data: { status: 'monitoring' } }]);

    const res = await push(other.token, [
      { table: 'vital_signs', op: 'INSERT', record_id: randomUUID(), data: { pph_case_id: caseId, blood_loss_image_uri: uploaded.ref } },
      { table: 'vital_signs', op: 'INSERT', record_id: randomUUID(), data: { pph_case_id: caseId, blood_loss_image_uri: 'file:///data/photo.jpg' } },
      { table: 'vital_signs', op: 'INSERT', record_id: randomUUID(), data: { pph_case_id: caseId, blood_loss_image_uri: null } },
    ]);
    expect(res.body.results.map((r: { status: string }) => r.status)).toEqual(['rejected', 'rejected', 'applied']);
  });
});
