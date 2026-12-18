import * as argon2 from "@node-rs/argon2";

/**
 * Modern Argon2id password hashing implementation.
 * Follows OWASP recommendations:
 * - Argon2id variant
 * - Memory cost: 19456 KiB (~19MB)
 * - Time cost / iterations: 2
 * - Parallelism: 1
 */
export async function hashPassword(password: string): Promise<string> {
  return await argon2.hash(password, {
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
    algorithm: argon2.Algorithm.Argon2id,
  });
}

/**
 * Verifies a plain text password against an Argon2 hash.
 * If the existing hash was created by an older algorithm, it attempts verification.
 */
export async function verifyPassword({
  hash,
  password,
}: {
  hash: string;
  password: string;
}): Promise<boolean> {
  try {
    if (hash.startsWith("$argon2")) {
      return await argon2.verify(hash, password);
    }

    // Fallback if Better Auth default PBKDF2 format exists
    if (hash.includes(":")) {
      const { verifyPassword: baVerify } = await import("better-auth/crypto");
      return await baVerify({ hash, password });
    }

    return false;
  } catch (error) {
    console.error("Password verification error:", error);
    return false;
  }
}
