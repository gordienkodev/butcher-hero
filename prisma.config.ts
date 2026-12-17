import { defineConfig } from "prisma/config";
import { databaseMode, databaseUrl } from "./src/server/config/database";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: {
    url: databaseUrl(databaseMode.parse(process.env.APP_MODE), process.env.DB_DIRECTORY),
  },
});
