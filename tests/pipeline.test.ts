import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { setup } from "./setup-db";
import { MockProvider } from "../src/server/ai/mock";
import { respond } from "../src/server/api";
import { createCollectors } from "../src/server/collectors/runtime";
import { fixtureCollector } from "../src/server/collectors/fixtures";
import { processNext } from "../src/server/pipeline";
import { claim, enqueue, scheduleDay, touch } from "../src/server/pipeline/queue";
import { initialize } from "../src/server/pipeline/settings";
import { connectDatabase } from "../src/server/repositories/client";

test("SQLite: расписание, конкуренция, recovery, API, повтор, квота, partial и empty", async () => {
  const directory = await mkdtemp(join(tmpdir(), "butcher-pipeline-"));
  setup("demo", directory);
  const db = await connectDatabase("demo", directory);
  const other = await connectDatabase("demo", directory);
  try {
    await initialize(db, "demo");
    const now = new Date("2026-12-17T06:00:00Z");
    const api = (
      endpoint: Parameters<typeof respond>[2],
      method = "GET",
      body?: string,
      id?: string,
      query = "",
    ) =>
      respond(db, "demo", endpoint, new Request("http://localhost/" + query, { method, body }), id);
    expect((await api("latest")).status).toBe(404);
    expect((await api("collect", "POST", '{"mode":"live"}')).status).toBe(400);
    expect((await api("settings", "PATCH", '{"exclusions":[{}]}')).status).toBe(400);
    const rules = [
      {
        platform: "twitter",
        type: "account",
        normalizedAccountOrDomain: "@Studio",
        reason: "demo",
      },
    ];
    expect((await api("settings", "PATCH", JSON.stringify({ exclusions: rules }))).status).toBe(
      200,
    );
    expect(await db.excludedAccount.count()).toBe(1);
    expect((await api("settings", "PATCH", '{"timezone":"bad"}')).status).toBe(400);
    expect((await api("settings", "PATCH", '{"dailyTime":"09:01"}')).status).toBe(200);
    expect(await scheduleDay(db, "demo", now)).toBeUndefined();
    now.setUTCMinutes(1);
    const jobs = await Promise.all([scheduleDay(db, "demo", now), scheduleDay(other, "demo", now)]);
    expect(jobs.filter((j) => j?.created)).toHaveLength(1);
    expect((await api("collect", "POST")).status).toBe(409);
    const old = new Date(Date.now() - 100000);
    const leases = await Promise.all([claim(db, "demo", old), claim(other, "demo", old)]);
    const lease = leases.find((l) => l);
    if (!lease) throw new Error();
    expect(leases.filter(Boolean)).toHaveLength(1);
    await processNext(other, "demo", { now });
    await expect(touch(db, lease)).rejects.toThrow("LEASE_LOST");
    expect(await scheduleDay(db, "demo", now)).toMatchObject({ created: false });
    const first = await db.digest.findFirstOrThrow({ include: { topics: true } });
    expect(first.status).toBe("success");
    expect(await db.publication.count()).toBe(5);
    expect((await api("digest", "GET", undefined, first.id)).status).toBe(200);
    expect(await (await api("latest")).text()).toContain("example.invalid");
    expect(await (await api("runs")).text()).not.toContain("ownerToken");
    expect((await api("digests", "GET", undefined, undefined, "?date=bad")).status).toBe(400);
    expect((await api("collect", "POST", "{}")).status).toBe(202);
    await processNext(db, "demo", { now });
    expect(await db.topic.count()).toBe(first.topics.length);
    expect(await db.digest.findFirst()).toMatchObject({ runId: first.runId });
    const collectors = createCollectors("demo");
    const web = collectors.web;
    collectors.web = {
      async collect(options) {
        const result = await web.collect(options);
        const review = result.publications.find((p) => p.externalId === "review");
        if (!review) throw new Error();
        result.publications.push({
          ...review,
          externalId: "extra",
          originalUrl: "https://web.example.invalid/extra",
          canonicalUrl: "https://web.example.invalid/extra",
          content: "Новый аргумент о прокачке.",
        });
        return result;
      },
    };
    const run = async (options: Parameters<typeof processNext>[2]) => {
      await enqueue(db, "demo", "manual");
      const id = await processNext(db, "demo", { now, ...options });
      return db.collectionRun.findUniqueOrThrow({ where: { id } });
    };
    expect(await run({ collectors, provider: new MockProvider("ai-quota") })).toMatchObject({
      status: "failed",
      errorCode: "QUOTA_EXCEEDED",
    });
    expect(await db.publication.count({ where: { pending: true } })).toBe(1);
    expect(await db.digest.findFirst()).toMatchObject({ runId: first.runId });
    collectors.web = web;
    collectors.reddit = fixtureCollector("reddit", true);
    expect(await run({ collectors })).toMatchObject({ status: "partial" });
    expect(await db.publication.count({ where: { pending: true } })).toBe(0);
    expect(await db.digest.findFirst()).toMatchObject({ status: "partial" });
    expect(await (await api("sources")).text()).toContain("TIMEOUT");
    now.setUTCDate(18);
    await db.source.updateMany({ data: { enabled: false } });
    expect(await run({})).toMatchObject({ status: "failed", errorCode: "NO_SOURCES" });
    expect(await db.digest.count()).toBe(1);
    await db.source.updateMany({ data: { enabled: true } });
    expect(await run({})).toMatchObject({ status: "empty" });
    expect(await db.digest.count()).toBe(2);
    await enqueue(db, "demo", "demo");
    await processNext(db, "demo", { now });
    expect(await db.digest.findFirst({ where: { dateKey: "2026-12-18" } })).toMatchObject({
      status: "success",
    });
    expect(await db.digest.findFirst({ where: { dateKey: "2026-12-17" } })).toMatchObject({
      status: "partial",
    });
  } finally {
    await Promise.all([db.$disconnect(), other.$disconnect()]);
    await rm(directory, { force: true, recursive: true });
  }
}, 60000);
