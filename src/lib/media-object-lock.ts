import type { Prisma } from '@prisma/client';

// All object-reference creation and deletion transactions acquire the same transaction-scoped lock.
export async function lockMediaObject(tx: Prisma.TransactionClient, bucket: string, objectKey: string) {
  const resource = bucket + '\\0' + objectKey;
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${resource}, 0))::text`;
}
