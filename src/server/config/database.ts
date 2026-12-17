import { resolve } from "node:path";
import { z } from "zod";

export const databaseMode = z.enum(["demo", "live"]).default("demo");
export type DatabaseMode = z.infer<typeof databaseMode>;

export function databasePath(mode: DatabaseMode, directory = process.env.DB_DIRECTORY ?? "data") {
  return resolve(directory, mode + ".sqlite");
}

export function databaseUrl(mode: DatabaseMode, directory?: string) {
  return "file:" + databasePath(mode, directory).replaceAll("\\", "/");
}
