import type { ConfigService } from '@nestjs/config';
import pg from 'pg';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { createTestDatabase, type TestDatabase } from './support/test-db.js';

/**
 * The pg driver adapter sends a Date without its offset, so Postgres reads it
 * in the session timezone. PrismaService pins the session to UTC; this checks
 * it on a database whose default timezone is not UTC.
 */
let db: TestDatabase;
let prisma: PrismaService;

beforeAll(async () => {
  db = await createTestDatabase('timezone');
  const client = new pg.Client({ connectionString: db.url });
  await client.connect();
  const name = new URL(db.url).pathname.slice(1);
  await client.query(`ALTER DATABASE "${name}" SET timezone TO 'Africa/Lagos'`);
  await client.end();
  prisma = new PrismaService({ getOrThrow: () => db.url } as unknown as ConfigService);
});

afterAll(async () => {
  await prisma.$disconnect();
  await db.drop();
});

it('stores a client timestamp as the same instant', async () => {
  const sent = new Date('2026-12-04T17:48:10.623Z');
  const [row] = await prisma.$queryRaw<{ epoch: number }[]>`
    SELECT extract(epoch FROM ${sent}::timestamptz)::float8 AS epoch`;
  expect(row.epoch * 1000).toBe(sent.getTime());
});

it('reads a database-generated timestamp as the same instant', async () => {
  const [row] = await prisma.$queryRaw<{ now: Date; epoch: number }[]>`
    SELECT now() AS now, extract(epoch FROM now())::float8 AS epoch`;
  expect(Math.abs(row.now.getTime() - row.epoch * 1000)).toBeLessThan(1);
});
