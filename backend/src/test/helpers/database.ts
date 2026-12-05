import type { prisma } from '../../lib/prisma.js';

type PrismaClient = typeof prisma;

export async function cleanupTestUser(
  db: PrismaClient,
  userId: string,
): Promise<void> {
  await db.$executeRaw`
    DELETE FROM "session"
    WHERE sess ->> 'userId' = ${userId}
  `;

  await db.user.deleteMany({
    where: { id: userId },
  });
}
