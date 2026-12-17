import { mkdirSync, closeSync, openSync } from "node:fs";
import { dirname } from "node:path";
import { databaseMode, databasePath } from "../src/server/config/database";

// Prisma migrate deploy on Windows requires the SQLite file to exist.
const path = databasePath(databaseMode.parse(process.env.APP_MODE));
mkdirSync(dirname(path), { recursive: true });
closeSync(openSync(path, "a"));
