import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, expect, onTestFinished, test } from "vitest";
import {
  archive,
  digest,
  history,
  settings,
  sources,
  ticket,
  type Digest,
} from "../src/features/contracts";
import { DigestResult } from "../src/features/digest/dashboard";
import { MockProvider } from "../src/server/ai/mock";
import { respond } from "../src/server/api";
import { createCollectors } from "../src/server/collectors/runtime";
import { fixtureCollector } from "../src/server/collectors/fixtures";
import { databasePath } from "../src/server/config/database";
import { processNext } from "../src/server/pipeline";
import { initialize, platforms } from "../src/server/pipeline/settings";
import { connectDatabase } from "../src/server/repositories/client";
import { setup } from "./setup-db";

const root = await mkdtemp(join(tmpdir(), "butcher-acceptance-"));
beforeAll(() => setup("demo", root), 60000);
afterAll(() => rm(root, { recursive: true, force: true }));

async function scenario() {
  const dir = await mkdtemp(join(root, "case-"));
  await copyFile(databasePath("demo", root), databasePath("demo", dir));
  const db = await connectDatabase("demo", dir);
  onTestFinished(() => db.$disconnect());
  await initialize(db, "demo");
  const api = (endpoint: Parameters<typeof respond>[2], query = "", id?: string) =>
    respond(
      db,
      "demo",
      endpoint,
      new Request("http://localhost/" + query, {
        method: endpoint === "collect" ? "POST" : "GET",
      }),
      id,
    );
  const latest = async () => digest.parse(await (await api("latest")).json());
  const run = async (options: Parameters<typeof processNext>[2] = {}) => {
    const response = await api("collect");
    expect(response.status).toBe(202);
    const { runId } = ticket.parse(await response.json());
    expect(
      await processNext(db, "demo", { now: new Date("2026-12-17T08:00:00Z"), ...options, runId }),
    ).toBe(runId);
    return latest();
  };
  const first = await run();
  expect(first.status).toBe("success");
  return { db, dir, api, run, first };
}
function render(issue: Digest) {
  return renderToStaticMarkup(<DigestResult issue={issue} run={issue.latestRun ?? undefined} />);
}
test("R05 — официальный анонс, зеркало и перепост исключены до публикации", async () => {
  const { db, first } = await scenario();

  const ids = (await db.publication.findMany()).map((p) => p.externalId);
  expect(ids.sort()).toEqual(["guide", "old-thread", "reaction", "review", "video"]);
  expect(render(first)).not.toMatch(/invalid\/(official|repost|mirror|duplicate|namesake)/);
});

test("R06 — независимый разбор анонса сохраняет вклад автора и оригинал в карточке", async () => {
  const { first } = await scenario();

  const html = render(first);
  expect(html).toContain("Сравнил два забега");
  expect(html).toContain('href="https://web.example.invalid/review"');
  expect(html).toContain("tester");
  expect(html).toContain("Только заголовок");
  expect(html).toContain("Сообщение об ошибке");
  expect(html).toContain("Синтетический пример");
  expect(html).toContain("#new-argument");
  expect(html).not.toContain("#repeat");
});

test("R15 — повторный сбор не дублирует данные, после перезапуска доступен архив", async () => {
  const { db, dir, run, first } = await scenario();

  const counts = () =>
    Promise.all([
      db.publication.count(),
      db.publicationComment.count(),
      db.topic.count(),
      db.digest.count(),
      db.topicPublication.count(),
    ]);
  const before = await counts();
  expect(before).toEqual([5, 3, 2, 1, 5]);
  const second = await run();
  expect(second.latestRun?.status).toBe("empty");
  expect(render(second)).toContain("Новых публикаций нет");
  expect(second.topics).toEqual(first.topics);
  expect(await counts()).toEqual(before);
  const tomorrow = await run({ now: new Date("2026-12-18T08:00:00Z") });
  expect(tomorrow.status).toBe("empty");
  expect(render(tomorrow)).toContain("Проверка завершена");
  await db.$disconnect();
  const reopened = await connectDatabase("demo", dir);
  onTestFinished(() => reopened.$disconnect());
  const list = await respond(
    reopened,
    "demo",
    "digests",
    new Request("http://localhost/?date=" + first.dateKey),
  );
  expect(archive.parse(await list.json())).toMatchObject({
    total: 1,
    items: [{ id: first.id, _count: { topics: 2 } }],
  });
  const saved = await respond(
    reopened,
    "demo",
    "digest",
    new Request("http://localhost/"),
    first.id,
  );
  expect(digest.parse(await saved.json()).topics).toEqual(first.topics);
});

test("R17 — квота ИИ видна при успешном сборе, новый ответ сохранён до повтора", async () => {
  const { db, first, run } = await scenario();

  const collectors = createCollectors("demo");
  const reddit = collectors.reddit;
  collectors.reddit = {
    async collect(options) {
      const result = await reddit.collect(options);
      const thread = result.publications.find((p) => p.externalId === "old-thread");
      if (!thread) throw new Error("old-thread");
      thread.comments.push({
        ...thread.comments[0],
        externalId: "followup",
        url: thread.originalUrl + "#followup",
        text: "На пятом этаже ускорение помогло избежать удара.",
        publishedAt: "2026-12-17T07:50:00Z",
      });
      return result;
    },
  };
  const failed = await run({ collectors, provider: new MockProvider("ai-quota") });
  expect(failed.latestRun).toMatchObject({
    status: "failed",
    stage: "analyze",
    errorCode: "QUOTA_EXCEEDED",
  });
  expect(failed.latestRun?.sources.map((s) => s.status)).toEqual(Array(4).fill("success"));
  expect(failed.topics).toEqual(first.topics);
  expect(await db.publication.count({ where: { pending: true, externalId: "old-thread" } })).toBe(
    1,
  );
  expect(await db.publicationComment.count({ where: { externalId: "followup" } })).toBe(1);
  const html = render(failed);
  expect(html).toContain("Исчерпана квота ИИ");
  expect(html).toContain("сохранённый выпуск");
  expect(html).toContain("Сравнил два забега");
  expect(html).not.toContain("Новых публикаций нет");
  const recovered = await run();
  expect(recovered.latestRun?.status).toBe("success");
  expect(render(recovered)).toContain("#followup");
  expect(await db.publication.count({ where: { pending: true } })).toBe(0);
});

test("R16/R18 — частичный и полный отказ источников сохраняют выпуск без вывода об отсутствии новостей", async () => {
  const { first, run } = await scenario();

  const collectors = createCollectors("demo");
  collectors.reddit = fixtureCollector("reddit", true);
  const partial = await run({ collectors });
  expect(partial.latestRun?.status).toBe("partial");
  expect(render(partial)).toContain("Превышено время ожидания");
  expect(render(partial)).not.toContain("Новых публикаций нет");
  for (const type of platforms)
    collectors[type] = {
      async collect() {
        throw new Error("offline");
      },
    };
  const failed = await run({ collectors });
  expect(failed.latestRun).toMatchObject({ status: "failed", errorCode: "NO_SOURCES" });
  expect(failed.latestRun?.sources.map((s) => s.errorCode)).toEqual(
    Array(4).fill("COLLECT_FAILED"),
  );
  expect(failed.topics).toEqual(first.topics);
  expect(render(failed)).toContain("Не удалось проверить источники");
  expect(render(failed)).not.toContain("Новых публикаций нет");
});

test("API — ответы соответствуют схемам клиента, параметры и коды ошибок проверяются", async () => {
  const { api, first } = await scenario();

  expect(settings.parse(await (await api("settings")).json()).dailyTime).toBe("09:00");
  expect(sources.parse(await (await api("sources")).json()).items).toHaveLength(4);
  expect(history.parse(await (await api("runs", "?limit=1")).json()).items).toEqual([
    first.latestRun,
  ]);
  expect(await (await api("run", "", first.runId)).json()).toMatchObject({
    id: first.runId,
    status: "success",
  });
  for (const query of ["?page=0", "?limit=101", "?limit=1&limit=2", "?unknown=1"]) {
    const res = await api("runs", query);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: { code: "INVALID_REQUEST" } });
  }
  for (const endpoint of ["run", "digest"] as const) {
    expect((await api(endpoint, "", "bad/id")).status).toBe(400);
    expect((await api(endpoint, "", "missing")).status).toBe(404);
  }
  const queued = ticket.parse(await (await api("collect")).json());
  const conflict = await api("collect");
  expect(conflict.status).toBe(409);
  expect(await conflict.json()).toEqual({ ...queued, error: { code: "ACTIVE_RUN" } });
});
