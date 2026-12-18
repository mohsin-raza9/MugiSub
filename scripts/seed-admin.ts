import "dotenv/config";
import pg from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import * as argon2 from "@node-rs/argon2";

async function seedAdmin() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("❌ ERROR: DATABASE_URL environment variable is not defined.");
    process.exit(1);
  }

  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword?.trim()) {
    console.error("ADMIN_PASSWORD environment variable is required.");
    process.exit(1);
  }

  const pool = new pg.Pool({ connectionString: databaseUrl });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  const adminEmail = process.env.ADMIN_EMAIL || "admin@mugisub.com";
  const adminUsername = process.env.ADMIN_USERNAME || "admin";
  console.log(`🔍 Checking existing admin accounts for: ${adminEmail}...`);

  try {
    const existingUser = await prisma.user.findFirst({
      where: {
        OR: [
          { email: adminEmail },
          { username: adminUsername },
          { role: "SuperAdmin" },
        ],
      },
    });

    if (existingUser) {
      console.log(`ℹ️ An administrative user already exists (ID: ${existingUser.id}, Email: ${existingUser.email}, Role: ${existingUser.role}).`);
      console.log("No further seeding necessary.");
      await pool.end();
      process.exit(0);
    }

    console.log("⏳ Hashing password using Argon2id...");
    const hashedPassword = await argon2.hash(adminPassword, {
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
      algorithm: argon2.Algorithm.Argon2id,
    });

    console.log("⏳ Creating SuperAdmin user record...");
    const user = await prisma.user.create({
      data: {
        name: "Platform Administrator",
        username: adminUsername,
        displayUsername: adminUsername,
        email: adminEmail,
        emailVerified: true,
        role: "SuperAdmin",
        profile: {
          create: {
            displayName: "Administrator",
            bio: "Official MugiSub Platform Administrator",
            language: "en",
            timezone: "UTC",
          },
        },
        accounts: {
          create: {
            accountId: adminEmail,
            providerId: "credential",
            password: hashedPassword,
          },
        },
        auditLogs: {
          create: {
            action: "AUTH_REGISTER",
            details: { role: "SuperAdmin", seeded: true },
          },
        },
      },
    });

    console.log("==================================================");
    console.log("✅ SuperAdmin successfully seeded!");
    console.log(`ID:       ${user.id}`);
    console.log(`Username: ${user.username}`);
    console.log(`Email:    ${user.email}`);
    console.log(`Role:     ${user.role}`);
    console.log("==================================================");

    await pool.end();
  } catch (error) {
    console.error("❌ Failed to seed administrator:", error);
    await pool.end();
    process.exit(1);
  }
}

seedAdmin();
