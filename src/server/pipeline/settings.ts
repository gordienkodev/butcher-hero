import { z } from "zod";
import type { PrismaClient } from "../../../generated/prisma/client";
import type { DatabaseMode } from "../config/database";
import { searchQueries } from "../filters/game";
import { setExclusion } from "../filters";

export const platforms = ["twitter", "reddit", "youtube", "web"] as const;
export const settingsSchema = z.strictObject({
  timezone: z
    .string()
    .regex(/^[A-Za-z][A-Za-z0-9_+/-]*$/)
    .refine((timeZone) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone });
        return true;
      } catch {
        return false;
      }
    }),
  dailyTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  searchQueries: z.array(z.string().trim().min(1).max(400)).min(1).max(20),
  lookback: z.int().min(0).max(365),
  maxItems: z.int().min(1).max(500),
});
export async function settings(db: PrismaClient) {
  const {
    timezone,
    dailyTime,
    searchQueries: queries,
    lookback,
    maxItems,
  } = await db.appSettings.findUniqueOrThrow({ where: { id: 1 } });
  return settingsSchema.parse({ timezone, dailyTime, searchQueries: queries, lookback, maxItems });
}
export async function initialize(db: PrismaClient, mode: DatabaseMode) {
  await db.$transaction(async (tx) => {
    await tx.appSettings.upsert({
      where: { id: 1 },
      update: {},
      create: {
        id: 1,
        timezone: "Europe/Moscow",
        dailyTime: "09:00",
        searchQueries,
        lookback: 60,
        maxItems: 100,
      },
    });
    for (const type of platforms)
      await tx.source.upsert({ where: { type }, create: { type }, update: {} });
    if (
      mode === "demo" &&
      !(await tx.excludedAccount.findFirst({
        where: { platform: "twitter", type: "account", normalizedAccountOrDomain: "studio" },
      }))
    )
      await setExclusion(tx, {
        platform: "twitter",
        type: "account",
        normalizedAccountOrDomain: "studio",
        reason: "Синтетический аккаунт из manifest.json",
      });
  });
}
export function localTime(now: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const fields = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return {
    dateKey: [fields.year, fields.month, fields.day].join("-"),
    time: fields.hour + ":" + fields.minute,
  };
}
