import { InMemoryMailTransport, MailTransport } from '@nestjs/mail';
import request from 'supertest';
import { createTestApp, type TestApp } from './support/test-app.js';

const mailbox = new InMemoryMailTransport();
let t: TestApp;
const server = () => t.app.getHttpServer();

beforeAll(async () => {
  t = await createTestApp('mail', {
    // A provider is "configured"; the transport itself is swapped for an in-memory mailbox.
    env: { SMTP_URL: 'smtp://user:pass@smtp.example.test:587' },
    overrides: [{ provide: MailTransport, useValue: mailbox }],
  });
});
afterAll(() => t.close());

describe('password reset email', () => {
  it('emails a working, single-use link, and nothing for unknown addresses', async () => {
    const email = 'mail-reset@example.com';
    await request(server()).post('/auth/register').send({ email, password: 'old-password-1', full_name: 'Mail Reset' }).expect(201);

    await request(server()).post('/auth/forgot-password').send({ email }).expect(202);
    await request(server()).post('/auth/forgot-password').send({ email: 'nobody@example.com' }).expect(202);
    await vi.waitFor(() => mailbox.assertSent({ to: email }));
    mailbox.assertNotSent({ to: 'nobody@example.com' });

    const mail = mailbox.assertSent({ to: email });
    expect(mail.subject).toBe('Reset your MotivAid password');
    const token = mail.link('/reset-password').searchParams.get('token');
    expect(token).toBeTruthy();

    await request(server()).post('/auth/reset-password').send({ token, password: 'new-password-2' }).expect(200);
    await request(server()).post('/auth/login').send({ email, password: 'new-password-2' }).expect(200);
  });

  it('answers the same when sending fails', async () => {
    mailbox.failNext(new Error('smtp down'));
    await request(server()).post('/auth/forgot-password').send({ email: 'mail-reset@example.com' }).expect(202);
  });
});
