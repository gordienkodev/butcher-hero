import type { PrismaClient } from "../../../generated/prisma/client";
import { analyzePublications, createProvider } from "../ai";
import { AIError, type AIProvider } from "../ai/schema";
import { createCollectors } from "../collectors/runtime";
import { readConfig } from "../config/runtime";
import type { DatabaseMode } from "../config/database";
import { filterAndSave } from "../filters";
import { canonicalUrl } from "../filters/normalize";
import { loadFixtures } from "../fixtures/loader";
import { claim, touch, type Lease } from "./queue";
import { localTime, platforms, settings } from "./settings";

interface Options {
  collectors?: ReturnType<typeof createCollectors>;
  provider?: AIProvider;
  now?: Date;
  runId?: string;
}

async function collect(
  db: PrismaClient,
  mode: DatabaseMode,
  lease: Lease,
  options: Options,
  signal: AbortSignal,
) {
  const config = await settings(db);
  const collectors = options.collectors ?? createCollectors(mode);
  const startedAt = options.now ?? new Date();
  const until = mode === "demo" ? new Date(loadFixtures().savedAt) : startedAt;
  const sources = await db.source.findMany({
    include: { runs: { orderBy: { startedAt: "asc" }, take: 1, select: { startedAt: true } } },
  });
  const results = await Promise.all(
    platforms.map(async (type) => {
      const source = sources.find((s) => s.type === type);
      if (!source) throw new Error("SOURCE_MISSING");
      const base = { sourceId: source.id, runId: lease.id, startedAt };
      try {
        const result = source.enabled
          ? await collectors[type].collect({
              queries: config.searchQueries,
              from: new Date(
                +(mode === "live" ? (source.runs[0]?.startedAt ?? until) : until) - 86400000,
              ),
              until,
              cursor: mode === "live" ? source.cursor : null,
              lookbackDays: config.lookback,
              maxItems: config.maxItems,
              signal,
            })
          : null;
        // Reject malformed links before the shared cross-platform filter transaction.
        for (const p of result?.publications ?? []) {
          if (p.sourceType !== type || p.origin !== (mode === "demo" ? "fixture" : "live"))
            throw new Error();
          canonicalUrl(p.canonicalUrl);
          canonicalUrl(p.originalUrl);
          for (const comment of p.comments) canonicalUrl(comment.url);
        }
        return {
          type,
          base,
          result,
          error: result?.error ?? (source.enabled ? null : "DISABLED"),
          finishedAt: new Date(),
        };
      } catch {
        return { type, base, result: null, error: "COLLECT_FAILED", finishedAt: new Date() };
      }
    }),
  );
  const complete = results.every((r) => r.result?.status === "success");
  const available = results.some((r) => r.result && r.result.status !== "failed");
  const { dateKey } = localTime(startedAt, config.timezone);
  const key = { mode, dateKey };
  await touch(db, lease, { stage: "filter" });
  const { ids, counters } = await db.$transaction(
    async (tx) => {
      await touch(tx, lease);
      const { decisions, counters } = await filterAndSave(
        tx,
        results.flatMap((r) => r.result?.publications ?? []),
      );
      const changed = decisions.flatMap((d) => ("id" in d && d.status === "updated" ? [d.id] : []));
      if (changed.length)
        await tx.publication.updateMany({
          where: { id: { in: changed } },
          data: { pending: true },
        });
      for (const { base, type, result, error, finishedAt } of results) {
        const data = {
          ...base,
          status: result?.status ?? "failed",
          finishedAt,
          errorCode: error,
          fetchedCount: result?.publications.length ?? 0,
          acceptedCount: decisions.filter(
            (d) => d.sourceType === type && ["created", "updated", "unchanged"].includes(d.status),
          ).length,
        };
        await tx.sourceRun.upsert({
          where: { runId_sourceId: { runId: lease.id, sourceId: base.sourceId } },
          create: data,
          update: data,
        });
        if (result?.status === "success")
          await tx.source.update({
            where: { type },
            data: { lastSuccessfulAt: finishedAt, cursor: result.nextCursor },
          });
      }
      const pending = await tx.publication.findMany({
        where: { origin: mode === "demo" ? "fixture" : "live", pending: true },
        select: { id: true },
        orderBy: { id: "asc" },
      });
      const run = await tx.collectionRun.findUniqueOrThrow({
        where: { id: lease.id },
        select: { trigger: true },
      });
      const sample =
        mode === "demo" && run.trigger === "demo"
          ? decisions.flatMap((d) => ("id" in d ? [d.id] : []))
          : [];
      await touch(tx, lease, {
        stage: "analyze",
        counters: { ...counters, pending: pending.length },
      });
      if (!pending.length && !sample.length) return { ids: [], counters };
      const existing = await tx.topicPublication.findMany({
        where: { topic: { digest: key } },
        select: { publicationId: true },
      });
      return {
        ids: [
          ...new Set([
            ...sample,
            ...pending.map((p) => p.id),
            ...existing.map((p) => p.publicationId),
          ]),
        ].sort(),
        counters,
      };
    },
    { timeout: 30000 },
  );
  return { ids, counters, available, complete, key, timezone: config.timezone };
}

export async function processNext(db: PrismaClient, mode: DatabaseMode, options: Options = {}) {
  const lease = await claim(db, mode, new Date(), options.runId);
  if (!lease) return;
  const abort = new AbortController();
  const interval = setInterval(() => {
    void touch(db, lease).catch(() => abort.abort());
  }, 15000);
  try {
    const { ids, counters, available, complete, key, timezone } = await collect(
      db,
      mode,
      lease,
      options,
      abort.signal,
    );
    if (!available) {
      await touch(db, lease, {
        status: "failed",
        errorCode: "NO_SOURCES",
        stage: "collect",
        endedAt: new Date(),
        ownerToken: null,
      });
      return lease.id;
    }
    const topics: Awaited<ReturnType<typeof analyzePublications>>["topics"] = [];
    if (ids.length) {
      const provider =
        options.provider ?? createProvider(db, readConfig({ ...process.env, APP_MODE: mode }));
      for (let i = 0; i < ids.length; i += 12) {
        await touch(db, lease);
        const result = await analyzePublications(db, ids.slice(i, i + 12), provider);
        topics.push(...result.topics);
      }
    }
    const status = complete ? (topics.length ? "success" : "empty") : "partial";
    await touch(db, lease, { stage: "publish" });
    await db.$transaction(
      async (tx) => {
        await touch(tx, lease, { stage: "publish" });
        const where = { dateKey_mode: key };
        const previous = await tx.digest.findUnique({ where });
        if (topics.length || (complete && (!previous || previous.status === "empty"))) {
          const data = { ...key, timezone, status, runId: lease.id };
          const digest = await tx.digest.upsert({ where, create: data, update: data });
          await tx.topic.deleteMany({ where: { digestId: digest.id } });
          for (const topic of topics) {
            const { evidence, sourceReferences, ...fields } = topic;
            await tx.topic.create({
              data: {
                ...fields,
                digestId: digest.id,
                publications: {
                  create: evidence
                    .filter((e) => !e.commentId && sourceReferences.includes(e.id))
                    .map((e) => ({
                      publicationId: e.id,
                      evidence: evidence.filter((link) => link.publicationId === e.id),
                    })),
                },
              },
            });
          }
          await tx.publication.updateMany({ where: { id: { in: ids } }, data: { pending: false } });
        }
        await touch(tx, lease, {
          status,
          stage: "done",
          counters: { ...counters, pending: 0, topics: topics.length },
          endedAt: new Date(),
          ownerToken: null,
        });
      },
      { timeout: 30000 },
    );
    return lease.id;
  } catch (error) {
    await db.collectionRun.updateMany({
      where: lease,
      data: {
        status: "failed",
        endedAt: new Date(),
        ownerToken: null,
        errorCode: error instanceof AIError ? error.code : "PIPELINE_FAILED",
      },
    });
    return lease.id;
  } finally {
    clearInterval(interval);
  }
}
