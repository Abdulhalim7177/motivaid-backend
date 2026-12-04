import request from 'supertest';
import { createTestApp, type TestApp } from './support/test-app.js';

let t: TestApp;
const server = () => t.app.getHttpServer();

beforeAll(async () => {
  t = await createTestApp('auth');
});
afterAll(() => t.close());

describe('auth', () => {
  const email = 'nurse@example.com';
  const password = 'correct-horse-1';

  it('registers, signs in through the real route, and reads the profile', async () => {
    const reg = await request(server())
      .post('/auth/register')
      .send({ email: 'Nurse@Example.com', password, full_name: 'Hauwa Sani' })
      .expect(201);
    expect(reg.body.user).toMatchObject({ email, full_name: 'Hauwa Sani', role: 'midwife' });
    expect(reg.body.user).not.toHaveProperty('password_hash');

    const login = await request(server()).post('/auth/login').send({ email, password }).expect(200);
    await request(server())
      .get('/users/me')
      .set('authorization', `Bearer ${login.body.access_token}`)
      .expect(200)
      .expect((res) => expect(res.body.email).toBe(email));
  });

  it('answers a wrong password and an unknown email the same way', async () => {
    const wrong = await request(server()).post('/auth/login').send({ email, password: 'nope' }).expect(401);
    const unknown = await request(server()).post('/auth/login').send({ email: 'ghost@example.com', password: 'nope' }).expect(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('refuses a duplicate email with 409', () =>
    request(server()).post('/auth/register').send({ email, password, full_name: 'Again' }).expect(409));

  it('needs a token on private routes', () => request(server()).get('/users/me').expect(401));

  it('does not let a user change their own role', async () => {
    const login = await request(server()).post('/auth/login').send({ email, password }).expect(200);
    await request(server())
      .patch('/users/me')
      .set('authorization', `Bearer ${login.body.access_token}`)
      .send({ role: 'admin' })
      .expect(400);
  });

  it('rotates refresh tokens and revokes the family when one is reused', async () => {
    const login = await request(server()).post('/auth/login').send({ email, password }).expect(200);
    const first = await request(server()).post('/auth/refresh').send({ refresh_token: login.body.refresh_token }).expect(200);
    await request(server()).post('/auth/refresh').send({ refresh_token: login.body.refresh_token }).expect(401);
    await request(server()).post('/auth/refresh').send({ refresh_token: first.body.refresh_token }).expect(401);
  });

  it('resets a password with a single-use link', async () => {
    const { PasswordResetService } = await import('@nestjs/authentication');
    const { AppPasswordResetHandler } = await import('../src/auth/password-reset.handler.js');
    // Capture the link the handler would email.
    const links: string[] = [];
    const handler = t.app.get(AppPasswordResetHandler, { strict: false });
    const original = handler.send.bind(handler);
    handler.send = async (link) => {
      links.push(link.url);
    };
    try {
      await request(server()).post('/auth/forgot-password').send({ email }).expect(202);
      await request(server()).post('/auth/forgot-password').send({ email: 'ghost@example.com' }).expect(202);
      await t.app.get(PasswordResetService).onModuleDestroy(); // waits for the requests in flight
    } finally {
      handler.send = original;
    }
    expect(links).toHaveLength(1);
    const token = new URL(links[0]).searchParams.get('token')!;

    await request(server()).post('/auth/reset-password').send({ token, password: 'brand-new-pass-2' }).expect(200);
    await request(server()).post('/auth/reset-password').send({ token, password: 'another-pass-3' }).expect(400);
    await request(server()).post('/auth/login').send({ email, password }).expect(401);
    await request(server()).post('/auth/login').send({ email, password: 'brand-new-pass-2' }).expect(200);
  });
});
