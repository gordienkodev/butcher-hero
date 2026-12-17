import { z } from "zod";
import type { PrismaClient } from "../../generated/prisma/client";
import { databaseMode, type DatabaseMode } from "./config/database";
import { connectDatabase } from "./repositories/client";
import { initialize, settings, settingsSchema } from "./pipeline/settings";
import { enqueue } from "./pipeline/queue";
import { exclusion } from "./filters/exclusions";
import { setExclusion } from "./filters";

const pagination = {
  page: z.coerce.number().int().min(1).max(100000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};
const patch = settingsSchema
  .partial()
  .extend({ exclusions: z.array(z.unknown()).max(200).optional() })
  .refine((data) => Object.keys(data).length > 0);
const sources = { include: { source: { select: { type: true } } } };
const runFields = {
  id: true,
  mode: true,
  trigger: true,
  status: true,
  stage: true,
  requestedAt: true,
  startedAt: true,
  heartbeatAt: true,
  endedAt: true,
  counters: true,
  errorCode: true,
  sources,
} as const;
const coverage = { run: { select: { sources } } };
function failure(status: number, code: string, runId?: string) {
  return Response.json({ error: { code }, runId }, { status });
}
async function body(req: Request) {
  const origin = req.headers.get("origin");
  if (
    origin &&
    new URL(req.url).origin !== origin &&
    new URL(origin).host !== req.headers.get("host")
  )
    throw new Error();
  const raw = await req.text();
  if (raw.length > 65536) throw new Error();
  return raw ? (JSON.parse(raw) as unknown) : {};
}
async function readSettings(db: PrismaClient) {
  return {
    ...(await settings(db)),
    exclusions: await db.excludedAccount.findMany({ orderBy: { id: "asc" } }),
  };
}
type Endpoint =
  | "digests"
  | "latest"
  | "digest"
  | "runs"
  | "run"
  | "sources"
  | "settings"
  | "collect";
export async function respond(
  db: PrismaClient,
  mode: DatabaseMode,
  endpoint: Endpoint,
  request: Request,
  id?: string,
) {
  const bad = failure(400, "INVALID_REQUEST");
  const query = new URL(request.url).searchParams;
  if (new Set(query.keys()).size !== query.size) return bad;
  const params = Object.fromEntries(query);
  if (endpoint !== "digests" && endpoint !== "runs" && query.size) return bad;
  if (
    (endpoint === "run" || endpoint === "digest") &&
    !z
      .string()
      .regex(/^[\w-]{1,128}$/)
      .safeParse(id).success
  )
    return bad;
  switch (endpoint) {
    case "collect": {
      try {
        z.strictObject({}).parse(await body(request));
      } catch {
        return bad;
      }
      const result = await enqueue(db, mode, "manual");
      return result.created
        ? Response.json({ runId: result.runId }, { status: 202 })
        : failure(409, "ACTIVE_RUN", result.runId);
    }
    case "settings": {
      if (request.method === "PATCH") {
        let data;
        try {
          const { exclusions, ...changes } = patch.parse(await body(request));
          data = { changes, rules: exclusions?.map(exclusion) };
        } catch {
          return bad;
        }
        const { changes, rules } = data;
        await db.$transaction(async (tx) => {
          await tx.appSettings.update({ where: { id: 1 }, data: changes });
          if (rules) {
            await tx.excludedAccount.updateMany({ data: { enabled: false } });
            for (const rule of rules) await setExclusion(tx, rule);
          }
        });
      }
      return Response.json({ mode, ...(await readSettings(db)) });
    }
    case "sources": {
      const items = await db.source.findMany({
        select: {
          type: true,
          enabled: true,
          lastSuccessfulAt: true,
          runs: { orderBy: { finishedAt: "desc" }, take: 1 },
        },
      });
      return Response.json({
        mode,
        items,
        limitations:
          mode === "demo"
            ? ["Синтетические данные без сети."]
            : [
                "Доступность зависит от конфигурации и квот API.",
                "YouTube без транскриптов. Web ограничен RSS.",
              ],
      });
    }
    case "runs": {
      const parsed = z.strictObject(pagination).safeParse(params);
      if (!parsed.success) return bad;
      const { page, limit } = parsed.data;
      const items = await db.collectionRun.findMany({
        where: { mode },
        select: runFields,
        orderBy: [{ requestedAt: "desc" }, { id: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
      });
      return Response.json({
        mode,
        items,
        page,
        limit,
        total: await db.collectionRun.count({ where: { mode } }),
      });
    }
    case "run": {
      const run = await db.collectionRun.findFirst({ where: { id, mode }, select: runFields });
      return run ? Response.json(run) : failure(404, "RUN_NOT_FOUND");
    }
    case "digests": {
      const parsed = z
        .strictObject({ ...pagination, date: z.iso.date().optional() })
        .safeParse(params);
      if (!parsed.success) return bad;
      const { page, limit, date } = parsed.data;
      const where = { mode, dateKey: date };
      const items = await db.digest.findMany({
        where,
        orderBy: { dateKey: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: { ...coverage, _count: { select: { topics: true } } },
      });
      return Response.json({ mode, items, page, limit, total: await db.digest.count({ where }) });
    }
    case "digest":
    case "latest": {
      const digest = await db.digest.findFirst({
        where: { mode, id },
        orderBy: { dateKey: "desc" },
        include: {
          ...coverage,
          topics: {
            include: { publications: { select: { publicationId: true, evidence: true } } },
          },
        },
      });
      if (!digest) return failure(404, "DIGEST_NOT_FOUND");
      const latestRun =
        endpoint === "latest"
          ? await db.collectionRun.findFirst({
              where: { mode },
              orderBy: { requestedAt: "desc" },
              select: runFields,
            })
          : undefined;
      return Response.json({ ...digest, latestRun });
    }
  }
}
async function open(mode: DatabaseMode) {
  const db = await connectDatabase(mode);
  try {
    await initialize(db, mode);
    return db;
  } catch (error) {
    await db.$disconnect();
    throw error;
  }
}
let connection: Promise<PrismaClient> | undefined;
export async function api(endpoint: Endpoint, request: Request, id?: string) {
  // Access request data outside the error boundary for Next.js dynamic rendering.
  void request.url;
  try {
    const mode = databaseMode.parse(process.env.APP_MODE);
    connection ??= open(mode).catch((error) => {
      connection = undefined;
      throw error;
    });
    return await respond(await connection, mode, endpoint, request, id);
  } catch {
    return failure(500, "INTERNAL_ERROR");
  }
}
