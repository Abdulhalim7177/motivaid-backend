/**
 * Sets a user's role (there is no admin UI yet).
 *   npm run user:role -- nurse@example.com supervisor
 * Roles: midwife (default), supervisor (sees their facility's cases), admin (sees all).
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

try {
  process.loadEnvFile();
} catch {
  // Use the real environment.
}

const [email, role] = process.argv.slice(2);
const roles = ['midwife', 'supervisor', 'admin'] as const;
if (!email || !roles.includes(role as (typeof roles)[number])) {
  console.error(`Usage: npm run user:role -- <email> <${roles.join('|')}>`);
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
try {
  const user = await prisma.user.update({
    where: { email: email.trim().toLowerCase() },
    data: { role: role as (typeof roles)[number] },
    select: { email: true, role: true, facilityLocation: true },
  });
  console.log(`${user.email} is now ${user.role}${user.facilityLocation ? ` (facility: ${user.facilityLocation})` : ''}.`);
  if (user.role === 'supervisor' && !user.facilityLocation) {
    console.warn('This supervisor has no facility_location, so they will see no cases until one is set.');
  }
} catch (error) {
  console.error((error as { code?: string }).code === 'P2025' ? `No user with email ${email}` : error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
