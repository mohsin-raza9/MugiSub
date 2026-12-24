// Run only after normal signup and email verification. No password handling.
import 'dotenv/config';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';

async function main() {
  if (!process.argv.includes('--apply')) throw new Error('Explicit --apply is required to promote the verified account.');
  const designatedEmail = process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
  if (!designatedEmail) throw new Error('INITIAL_ADMIN_EMAIL is required.');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  const db = new PrismaClient({ adapter: new PrismaPg(pool) });
  try {
    await db.$transaction(async tx => {
      const user = await tx.user.findUnique({ where: { email: designatedEmail } });
      if (!user || !user.emailVerified || user.banned) throw new Error('The designated account must exist, be verified, and not be banned.');
      if (user.role === 'SuperAdmin') return;
      if (await tx.user.count({ where: { role: 'SuperAdmin' } })) throw new Error('A SuperAdmin already exists. Use existing user management.');
      await tx.user.update({ where: { id: user.id }, data: { role: 'SuperAdmin' } });
      await tx.auditLog.create({ data: { userId: user.id, action: 'AUTH_REGISTER', details: { initialAdminPromotion: true } } });
    }, { isolationLevel: 'Serializable' });
    console.log('Designated admin account is configured.');
  } finally { await db.$disconnect(); await pool.end(); }
}
main().catch(() => { console.error('Admin setup failed. Verify the account and database target; no credentials are printed.'); process.exitCode = 1; });
