import { fixturePublication } from "../collectors/fixtures";
import { connectDatabase } from "../repositories/client";
import { savePublication } from "../repositories/publications";
import { loadFixtures } from "./loader";

export async function seedDemo(directory?: string) {
  const { publications, savedAt, mode } = loadFixtures();
  const db = await connectDatabase(mode, directory);
  try {
    await db.$transaction(async (tx) => {
      for (const type of new Set(publications.map((p) => p.source))) {
        await tx.source.upsert({ where: { type }, create: { type }, update: {} });
      }
      for (const item of publications) {
        await savePublication(tx, fixturePublication(item, savedAt));
      }
    });
    return publications.length;
  } finally {
    await db.$disconnect();
  }
}
