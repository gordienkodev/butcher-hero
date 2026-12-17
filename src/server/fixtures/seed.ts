import { fixturePublication } from "../collectors/fixtures";
import { connectDatabase } from "../repositories/client";
import { filterAndSave } from "../filters";
import { loadFixtures } from "./loader";

export async function seedDemo(directory?: string) {
  const { publications, savedAt, mode } = loadFixtures();
  const db = await connectDatabase(mode, directory);
  try {
    return await db.$transaction(async (tx) => {
      for (const type of new Set(publications.map((p) => p.source))) {
        await tx.source.upsert({ where: { type }, create: { type }, update: {} });
      }
      const rule = { platform: "twitter", type: "account", normalizedAccountOrDomain: "studio" };
      await tx.excludedAccount.upsert({
        where: { platform_type_normalizedAccountOrDomain: rule },
        create: { ...rule, reason: "Синтетический аккаунт из manifest.json" },
        update: {},
      });
      const { counters } = await filterAndSave(
        tx,
        publications.map((item) => fixturePublication(item, savedAt)),
      );
      return counters.created + counters.updated + counters.unchanged;
    });
  } finally {
    await db.$disconnect();
  }
}
