import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { databasePath, type DatabaseMode } from "../src/server/config/database";
import { loadFixtures } from "../src/server/fixtures/loader";
import { mockAnalysis } from "../src/server/fixtures/mock-ai";
import { seedDemo } from "../src/server/fixtures/seed";
import { connectDatabase } from "../src/server/repositories/client";

function setup(mode: DatabaseMode, directory: string) {
  const env = { ...process.env, APP_MODE: mode, DB_DIRECTORY: directory };
  execFileSync(process.execPath, ["--import", "tsx", "scripts/prepare-db.ts"], { env });
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    env,
    stdio: "pipe",
  });
}

test("миграции, повторный seed, перезапуск, изоляция live и откат", async () => {
  const directory = await mkdtemp(join(tmpdir(), "butcher test-"));
  try {
    setup("live", directory);
    const live = await connectDatabase("live", directory);
    try {
      await live.source.create({ data: { type: "web", cursor: "keep" } });
    } finally {
      await live.$disconnect();
    }
    const liveFile = databasePath("live", directory);
    const before = await readFile(liveFile);

    setup("demo", directory);
    await seedDemo(directory);
    const first = await connectDatabase("demo", directory);
    const rows = async (db: typeof first) =>
      db.publication.findMany({
        orderBy: { externalId: "asc" },
        include: { comments: { orderBy: { externalId: "asc" } } },
      });
    const initial = await (async () => {
      try {
        await first.source.update({ where: { type: "reddit" }, data: { enabled: false } });
        return await rows(first);
      } finally {
        await first.$disconnect();
      }
    })();
    expect(initial).toHaveLength(10);
    expect(initial.flatMap((p) => p.comments)).toHaveLength(3);
    expect(initial.every((p) => p.origin === "fixture")).toBe(true);
    expect(
      initial.find((p) => p.externalId === "old-thread")?.comments[0].publishedAt?.toISOString(),
    ).toBe("2026-12-17T07:00:00.000Z");
    setup("demo", directory);
    await seedDemo(directory);
    expect(await readFile(liveFile)).toEqual(before);
    const db = await connectDatabase("demo", directory);
    try {
      expect(await rows(db)).toEqual(initial);
      expect(await db.source.count()).toBe(4);
      expect(await db.source.findUnique({ where: { type: "reddit" } })).toMatchObject({
        enabled: false,
      });
      await expect(
        db.$transaction(async (tx) => {
          await tx.source.update({ where: { type: "reddit" }, data: { cursor: "rollback" } });
          await tx.source.create({ data: { type: "reddit" } });
        }),
      ).rejects.toMatchObject({ code: "P2002" });
      expect(await db.source.findUnique({ where: { type: "reddit" } })).toMatchObject({
        cursor: null,
      });
    } finally {
      await db.$disconnect();
    }
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
}, 60000);

test("синтетические сценарии проверяются и воспроизводятся без сети", () => {
  const fixtures = loadFixtures();
  const { publications, failures } = fixtures;
  expect(publications.map((p) => p.id)).toEqual(
    expect.arrayContaining([
      "official",
      "mirror",
      "repost",
      "review",
      "duplicate",
      "namesake",
      "old-thread",
      "video",
    ]),
  );
  expect(failures[0]).toMatchObject({ source: "reddit", code: "TIMEOUT" });
  expect(() => loadFixtures({ ...fixtures, mode: "live" })).toThrow();
  expect(() =>
    loadFixtures({ ...fixtures, publications: [...publications, publications[0]] }),
  ).toThrow();
  expect(() =>
    loadFixtures({ ...fixtures, publications: [{ ...publications[0], url: "http://localhost/" }] }),
  ).toThrow();
  expect(publications.map((p) => mockAnalysis(p))).toEqual(
    loadFixtures().publications.map((p) => mockAnalysis(p)),
  );
  expect(mockAnalysis(publications[0], "ai-quota")).toEqual({
    status: "error",
    code: "QUOTA_EXCEEDED",
  });
  const video = publications.find((p) => p.id === "video");
  if (!video) throw new Error("Нет видео");
  expect(mockAnalysis(video)).toMatchObject({
    summaryRu: null,
    limitations: ["Доступен только заголовок"],
  });
});
