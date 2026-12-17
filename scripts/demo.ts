import { execFileSync, fork } from "node:child_process";
import { createServer } from "node:http";
import next from "next";
import { connectDatabase } from "../src/server/repositories/client";
import { initialize } from "../src/server/pipeline/settings";
import { enqueue } from "../src/server/pipeline/queue";
import { processNext } from "../src/server/pipeline";

async function main() {
  process.env.APP_MODE = "demo";
  process.env.NEXT_TELEMETRY_DISABLED = "1";
  process.env.CHECKPOINT_DISABLE = "1";
  execFileSync(process.execPath, ["--import", "tsx", "scripts/prepare-db.ts"], {
    stdio: "inherit",
  });
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    stdio: "inherit",
  });
  const db = await connectDatabase("demo");
  try {
    await initialize(db, "demo");
    await enqueue(db, "demo", "demo");
    await processNext(db, "demo");
    const last = await db.collectionRun.findFirst({ orderBy: { requestedAt: "desc" } });
    if (last?.status !== "success" && last?.status !== "empty")
      console.warn("DEMO", last?.status, last?.errorCode);
  } finally {
    await db.$disconnect();
  }
  const hostname = "127.0.0.1",
    port = Number(process.env.PORT ?? 3000);
  execFileSync(process.execPath, ["node_modules/next/dist/bin/next", "build"], {
    stdio: "inherit",
  });
  const app = next({ dev: false, hostname, port });
  await app.prepare();
  const handler = app.getRequestHandler();
  const server = createServer((req, res) => {
    void handler(req, res);
  });
  const worker = fork("scripts/scheduler.ts", [], { execArgv: ["--import", "tsx"] });
  let closing = false;
  async function close(code: number) {
    if (closing) return;
    closing = true;
    const stopped = new Promise<void>((resolve) => {
      if (!worker.pid || worker.exitCode !== null || worker.signalCode !== null) resolve();
      else worker.once("exit", () => resolve());
    });
    if (worker.connected) worker.disconnect();
    server.close();
    server.closeAllConnections();
    const timer = setTimeout(() => {
      worker.kill();
      process.exit(code);
    }, 5000);
    timer.unref();
    await Promise.all([app.close(), stopped]);
    process.exit(code);
  }
  process.on("SIGINT", () => void close(0));
  process.on("SIGTERM", () => void close(0));
  process.once("disconnect", () => void close(0));
  worker.once("exit", () => void close(1));
  worker.once("error", () => void close(1));
  server.once("error", () => {
    console.error("Ошибка запуска web. Проверьте PORT.");
    void close(1);
  });
  server.listen(port, hostname, () => console.log("DEMO http://" + hostname + ":" + port));
}
main().catch(() => {
  console.error("Ошибка запуска DEMO.");
  process.exitCode = 1;
});
