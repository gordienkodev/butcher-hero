import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaClient } from "../../../generated/prisma/client";
import { databaseUrl, type DatabaseMode } from "../config/database";

export async function connectDatabase(mode: DatabaseMode, directory?: string) {
  const adapter = new PrismaBetterSqlite3({
    url: databaseUrl(mode, directory),
    fileMustExist: true,
    timeout: 5000,
  });
  const db = new PrismaClient({ adapter });
  try {
    await db.$queryRaw`PRAGMA journal_mode = WAL`;
    return db;
  } catch (error) {
    await db.$disconnect();
    throw error;
  }
}
