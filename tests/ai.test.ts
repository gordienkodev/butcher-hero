import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, expect, vi } from "vitest";
import { analyzePublications, createProvider } from "../src/server/ai";
import { MockProvider } from "../src/server/ai/mock";
import { OpenRouterProvider } from "../src/server/ai/openrouter";
import { validate, type Material } from "../src/server/ai/schema";
import { readConfig } from "../src/server/config/runtime";
import { seedDemo } from "../src/server/fixtures/seed";
import { reserveRequest } from "../src/server/repositories/analysis";
import { connectDatabase } from "../src/server/repositories/client";
import { setup } from "./setup-db";

const input: Material = {
  id: "p",
  sourceType: "web",
  kind: "review",
  title: "Обзор",
  content: "Сравнение сборок",
  publishedAt: null,
  availability: "full",
  truncated: false,
  comments: [{ id: "c", publishedAt: null, text: "Согласен" }],
};
const config = readConfig({
  APP_MODE: "live",
  OPENROUTER_API_KEY: "fake-key",
  OPENROUTER_MODEL: "vendor/model",
});
if (!config.openRouter) throw new Error("config");
const router = config.openRouter;

test("проверка структуры, полноты покрытия и принадлежности ссылок", async () => {
  const items = [input, { ...input, id: "other", comments: [] }];
  const result = await new MockProvider().analyze(items);
  const [first, second] = result.topics;
  expect(validate(result, items)).toEqual(result);
  for (const topics of [
    [first],
    [first, first, second],
    [{ ...first, sourceReferences: ["p", "other", "c"] }, second],
    [{ ...first, sourceReferences: ["p", "missing"] }, second],
    [{ ...first, url: "https://example.org" }, second],
    [{ ...first, claims: [{ text: "Факт", type: "fact", sourceReferences: ["p"] }] }, second],
    [
      { ...first, claims: [{ text: "Мнение", type: "opinion", sourceReferences: ["other"] }] },
      second,
    ],
  ]) {
    expect(() => validate({ topics }, items)).toThrow("INVALID_RESPONSE");
  }
});

test("OpenRouter передаёт ключ только в заголовке, учитывает повторы и проверяет JSON", async () => {
  const result = await new MockProvider().analyze([input]);
  const reserve = vi.fn(async () => true);
  const provider = new OpenRouterProvider(
    router,
    reserve,
    async (url, headers, signal, payload) => {
      expect(url.host).toBe("openrouter.ai");
      expect(headers.Authorization).toBe("Bearer fake-key");
      expect(signal.aborted).toBe(false);
      expect(payload).not.toContain("fake-key");
      expect(payload).toContain(input.content);
      if (reserve.mock.calls.length === 1) return { status: 429, body: "" };
      return {
        status: 200,
        body: JSON.stringify({ choices: [{ message: { content: JSON.stringify(result) } }] }),
      };
    },
  );
  expect(validate(await provider.analyze([input]), [input])).toEqual(result);
  expect(reserve).toHaveBeenCalledTimes(2);
  expect(() =>
    readConfig({
      APP_MODE: "live",
      OPENROUTER_URL: "https://example.org",
      OPENROUTER_API_KEY: "a",
      OPENROUTER_MODEL: "b",
    }),
  ).toThrow("OPENROUTER_URL");
});

test.each([
  [402, "QUOTA_EXCEEDED"],
  [408, "TIMEOUT"],
  [503, "MODEL_UNAVAILABLE"],
  [429, "RATE_LIMITED"],
  [200, "INVALID_RESPONSE"],
  [302, "REQUEST_REJECTED"],
] as const)("безопасная ошибка HTTP %i", async (status, code) => {
  const provider = new OpenRouterProvider(
    { ...router, OPENROUTER_RETRIES: 0 },
    async () => true,
    async () => ({ status, body: "private" }),
  );
  await expect(provider.analyze([input])).rejects.toThrow(new RegExp("^" + code + "$"));
});

test("демо, проверяемые ссылки, кеш, обновления, лимит и сохранность выпуска при квоте", async () => {
  const dir = await mkdtemp(join(tmpdir(), "butcher-ai-"));
  try {
    setup("demo", dir);
    await seedDemo(dir);
    const db = await connectDatabase("demo", dir);
    try {
      const rows = await db.publication.findMany({ include: { comments: true } });
      const ids = rows.map((p) => p.id);
      const provider = createProvider(db, readConfig({}));
      const run = () => analyzePublications(db, ids, provider);
      const first = await run();
      expect(first.topics).toHaveLength(2);
      const [tower, video] = first.topics;
      expect(new Set(tower.evidence.map((e) => e.sourceType))).toEqual(
        new Set(["reddit", "twitter", "web"]),
      );
      expect(tower.evidence.map((e) => e.url)).toContain(
        "https://reddit.example.invalid/old-thread#new-argument",
      );
      expect(tower.evidence.some((e) => e.url.endsWith("#repeat"))).toBe(false);
      expect(tower.claims.filter((c) => c.type === "bug_report")).toHaveLength(1);
      expect(tower.novelty).toContain("смены сборки");
      expect(tower.summaryRu).toContain("два забега");
      expect(video).toMatchObject({
        category: "video",
        summaryRu: "Доступен только заголовок",
        claims: [],
      });
      expect(await analyzePublications(db, [...ids].reverse(), provider)).toEqual({
        ...first,
        cached: true,
      });
      const thread = rows.find((p) => p.externalId === "old-thread");
      if (!thread) throw new Error("thread");
      const runRow = await db.collectionRun.create({
        data: { mode: "demo", trigger: "manual", status: "success" },
      });
      const previous = await db.digest.create({
        data: {
          dateKey: "2026-12-17",
          timezone: "UTC",
          mode: "demo",
          status: "success",
          runId: runRow.id,
        },
      });
      await db.publicationComment.create({
        data: {
          publicationId: thread.id,
          externalId: "new",
          url: thread.originalUrl + "#new",
          text: "Новая проверка скорости",
          contentHash: "new",
          publishedAt: new Date("2026-12-18"),
          collectedAt: new Date("2026-12-18"),
        },
      });
      await expect(analyzePublications(db, ids, new MockProvider("ai-quota"))).rejects.toThrow(
        "QUOTA_EXCEEDED",
      );
      expect(await db.digest.findFirst()).toEqual(previous);
      expect(await db.publicationComment.count()).toBe(4);
      await expect(
        analyzePublications(db, ids, {
          origin: "fixture",
          model: provider.model,
          analyze: async () => ({ topics: [] }),
        }),
      ).rejects.toThrow("INVALID_RESPONSE");
      expect(await db.analysis.count()).toBe(1);
      const next = await run();
      expect(next.cached).toBe(false);
      expect(next.topics[0].novelty).toContain("Новая проверка");
      expect(await db.analysis.count()).toBe(2);
      const videoId = video.evidence[0].publicationId;
      const description = "Автор показывает выбор оружия.";
      await db.publication.update({
        where: { id: videoId },
        data: { availability: "partial", content: description, contentHash: "description" },
      });
      const partial = await run();
      expect(partial.topics).toHaveLength(2);
      expect(partial.topics.find((t) => t.category === "video")).toMatchObject({
        summaryRu: description,
        limitations: expect.arrayContaining(["Доступно только описание видео без транскрипта."]),
      });
      const day = new Date("2026-12-17");
      expect(
        (await Promise.all([reserveRequest(db, 1, day), reserveRequest(db, 1, day)])).filter(
          Boolean,
        ),
      ).toHaveLength(1);
      expect(await reserveRequest(db, 1, new Date("2026-12-18"))).toBe(true);
      await expect(analyzePublications(db, ids, createProvider(db, config))).rejects.toThrow(
        "INVALID_INPUT",
      );
    } finally {
      await db.$disconnect();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}, 60000);
