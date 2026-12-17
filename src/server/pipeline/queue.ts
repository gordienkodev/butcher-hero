import { randomUUID } from "node:crypto";
import type { PrismaClient, Prisma } from "../../../generated/prisma/client";
import type { DatabaseMode } from "../config/database";
import { localTime, settings } from "./settings";

export async function enqueue(
  db: PrismaClient,
  mode: DatabaseMode,
  trigger: "manual" | "cli" | "cron" | "demo",
  scheduledDay?: string,
) {
  try {
    const run = await db.collectionRun.create({
      data: { mode, trigger, scheduledDay, status: "queued", stage: "queued" },
    });
    return { created: true, runId: run.id };
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "P2002")) throw error;
    const run = await db.collectionRun.findFirst({
      where: {
        mode,
        OR: [
          { status: { in: ["queued", "running"] } },
          ...(scheduledDay ? [{ scheduledDay }] : []),
        ],
      },
    });
    return { created: false, runId: run?.id };
  }
}
export async function scheduleDay(db: PrismaClient, mode: DatabaseMode, now: Date) {
  const { timezone, dailyTime } = await settings(db);
  const { dateKey, time } = localTime(now, timezone);
  if (time === dailyTime) return enqueue(db, mode, "cron", dateKey);
}
export async function claim(db: PrismaClient, mode: DatabaseMode, now = new Date(), id?: string) {
  const ownerToken = randomUUID();
  const [run] = await db.collectionRun.updateManyAndReturn({
    where: {
      mode,
      id,
      OR: [
        { status: "queued" },
        { status: "running", heartbeatAt: { lt: new Date(+now - 90000) } },
        { status: "running", heartbeatAt: null },
      ],
    },
    data: { status: "running", stage: "collect", startedAt: now, ownerToken, heartbeatAt: now },
    select: { id: true },
  });
  if (run) return { id: run.id, ownerToken, status: "running" };
}
export type Lease = NonNullable<Awaited<ReturnType<typeof claim>>>;
export async function touch(
  db: Prisma.TransactionClient,
  lease: Lease,
  data: Prisma.CollectionRunUpdateManyMutationInput = {},
) {
  const { count } = await db.collectionRun.updateMany({
    where: lease,
    data: { heartbeatAt: new Date(), ...data },
  });
  if (!count) throw new Error("LEASE_LOST");
}
