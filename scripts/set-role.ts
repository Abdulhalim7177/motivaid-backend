/**
 * Sets a user's role and facility (there is no admin UI yet).
 *   npm run user:role -- nurse@example.com supervisor --facility clinic-one
 *   npm run user:role -- midwife@example.com midwife --facility clinic-one
 * Roles: midwife (default), supervisor (sees the cases of midwives with the same
 * facility), admin (sees all). The facility id is any stable key you choose;
 * users can't change it (unlike their free-text facility_location).
 */
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';

try {
  process.loadEnvFile();
} catch {
  // Use the real environment.
}

const args = process.argv.slice(2);
const facilityFlag = args.indexOf('--facility');
const facilityId = facilityFlag === -1 ? undefined : args[facilityFlag + 1]?.trim();
if (facilityFlag !== -1 && !facilityId) {
  console.error('--facility needs a value');
  process.exit(1);
}
const [email, role] = args.filter((_, i) => facilityFlag === -1 || (i !== facilityFlag && i !== facilityFlag + 1));
const roles = ['midwife', 'supervisor', 'admin'] as const;
if (!email || !roles.includes(role as (typeof roles)[number])) {
  console.error(`Usage: npm run user:role -- <email> <${roles.join('|')}>`);
  process.exit(1);
}

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
try {
  const user = await prisma.user.update({
    where: { email: email.trim().toLowerCase() },
    data: { role: role as (typeof roles)[number], ...(facilityId !== undefined && { facilityId }) },
    select: { email: true, role: true, facilityId: true },
  });
  console.log(`${user.email} is now ${user.role}${user.facilityId ? ` (facility: ${user.facilityId})` : ''}.`);
  if (user.role === 'supervisor' && !user.facilityId) {
    console.warn('This supervisor has no facility, so they see no cases until one is set with --facility.');
  }
} catch (error) {
  console.error((error as { code?: string }).code === 'P2025' ? `No user with email ${email}` : error);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
