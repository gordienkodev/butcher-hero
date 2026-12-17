import { schedule } from "node-cron";
import { setTimeout as delay } from "node:timers/promises";
import { databaseMode } from "../src/server/config/database";
import { connectDatabase } from "../src/server/repositories/client";
import { initialize } from "../src/server/pipeline/settings";
import { scheduleDay } from "../src/server/pipeline/queue";
import { processNext } from "../src/server/pipeline";

async function main() {
  const mode = databaseMode.parse(process.env.APP_MODE);
  const db = await connectDatabase(mode);
  try {
    await initialize(db, mode);
    let stopping = false;
    const task = schedule(
      "* * * * *",
      async ({ date }) => {
        try {
          await scheduleDay(db, mode, date);
        } catch {
          console.error("Ошибка постановки ежедневного задания.");
        }
      },
      { timezone: "UTC" },
    );
    function stop() {
      stopping = true;
      void task.destroy();
    }
    process.once("SIGTERM", stop);
    process.once("SIGINT", stop);
    process.once("disconnect", stop);
    console.log("Worker", mode);
    while (!stopping) {
      try {
        await processNext(db, mode);
      } catch {
        console.error("Ошибка обработки очереди.");
      }
      if (!stopping) await delay(1000);
    }
  } finally {
    await db.$disconnect();
  }
}
main().catch(() => {
  console.error("Worker не запущен. Проверьте миграции.");
  process.exitCode = 1;
});
