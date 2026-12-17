import { execFileSync } from "node:child_process";
import type { DatabaseMode } from "../src/server/config/database";
export function setup(mode: DatabaseMode, directory: string) {
  const env = { ...process.env, APP_MODE: mode, DB_DIRECTORY: directory, CHECKPOINT_DISABLE: "1" };
  execFileSync(process.execPath, ["--import", "tsx", "scripts/prepare-db.ts"], { env });
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    env,
    stdio: "pipe",
  });
}
