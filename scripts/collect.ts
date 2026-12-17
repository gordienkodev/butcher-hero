import { setTimeout as delay } from "node:timers/promises";
import { databaseMode } from "../src/server/config/database";
import { connectDatabase } from "../src/server/repositories/client";
import { initialize } from "../src/server/pipeline/settings";
import { enqueue } from "../src/server/pipeline/queue";
import { processNext } from "../src/server/pipeline";

async function main() {
  const mode = databaseMode.parse(process.env.APP_MODE);
  const db = await connectDatabase(mode);
  try {
    await initialize(db, mode);
    const { created, runId } = await enqueue(db, mode, "cli");
    if (!created || !runId) {
      console.error("ACTIVE_RUN", runId);
      process.exitCode = 1;
      return;
    }
    for (;;) {
      await processNext(db, mode, { runId });
      const result = await db.collectionRun.findUniqueOrThrow({
        where: { id: runId },
        select: {
          id: true,
          status: true,
          errorCode: true,
          counters: true,
          sources: {
            select: { status: true, errorCode: true, source: { select: { type: true } } },
          },
        },
      });
      if (!["queued", "running"].includes(result.status)) {
        console.log(JSON.stringify(result));
        if (result.status === "failed") process.exitCode = 1;
        return;
      }
      await delay(1000);
    }
  } finally {
    await db.$disconnect();
  }
}
main().catch(() => {
  console.error("Ошибка запуска сбора. Проверьте конфигурацию и миграции.");
  process.exitCode = 1;
});
