// Seeds the training content the app ships with (ported from Motivaid-App's
// supabase/seed.sql). Safe to rerun: rows are upserted by title.
//
//   npm run db:seed
import { PrismaPg } from '@prisma/adapter-pg';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaClient, type Prisma } from '../src/generated/prisma/client.js';

interface SeedContent {
  title: string;
  description: string | null;
  content_type: string;
  stage: string;
  module_type: string;
  content_data: Prisma.InputJsonValue;
  required_stage: string | null;
  sequence_order: number;
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is not set');

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
const items: SeedContent[] = JSON.parse(
  readFileSync(join(import.meta.dirname, 'seed-data', 'training-content.json'), 'utf8'),
);

try {
  for (const item of items) {
    const data = {
      description: item.description,
      contentType: item.content_type,
      stage: item.stage,
      moduleType: item.module_type,
      contentData: item.content_data,
      requiredStage: item.required_stage,
      sequenceOrder: item.sequence_order,
      deletedAt: null,
    };
    await prisma.trainingContent.upsert({ where: { title: item.title }, create: { title: item.title, ...data }, update: data });
  }
  console.log(`Seeded ${items.length} training content items.`);
} finally {
  await prisma.$disconnect();
}
