import { databaseMode } from "../src/server/config/database";
import { seedDemo } from "../src/server/fixtures/seed";

async function main() {
  if (databaseMode.parse(process.env.APP_MODE) !== "demo")
    throw new Error("Для загрузки требуется APP_MODE=demo.");
  const count = await seedDemo();
  console.log(`DEMO: загружено синтетических публикаций — ${count}.`);
}
main().catch(() => {
  console.error(
    "Не удалось загрузить демоданные. Проверьте APP_MODE=demo, миграции и fixtures/manifest.json.",
  );
  process.exitCode = 1;
});
