import type { PrismaClient } from "../../../generated/prisma/client";

export async function reserveRequest(db: PrismaClient, limit: number, now = new Date()) {
  const day = now.toISOString().slice(0, 10);
  const changed =
    await db.$executeRaw`INSERT INTO "AIRequestBudget" ("day","used") VALUES (${day},1)
 ON CONFLICT("day") DO UPDATE SET "used"="used"+1 WHERE "used"<${limit}`;
  return changed === 1;
}

export function analysisInputs(db: PrismaClient, ids: string[], origin: string) {
  return db.publication.findMany({
    where: { id: { in: ids }, origin },
    orderBy: [{ sourceType: "asc" }, { externalId: "asc" }],
    include: { comments: { orderBy: [{ publishedAt: "desc" }, { externalId: "asc" }], take: 9 } },
  });
}
