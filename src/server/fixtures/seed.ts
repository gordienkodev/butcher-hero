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
        const {
          source,
          id,
          url,
          author,
          title,
          content,
          availability,
          publishedAt,
          comments,
          kind,
          ref,
        } = item;
        await savePublication(tx, {
          sourceType: source,
          externalId: id,
          origin: "fixture",
          originalUrl: url,
          canonicalUrl: url,
          author,
          title,
          content,
          availability,
          publishedAt,
          collectedAt: savedAt,
          metadata: { synthetic: true, kind, reference: ref ?? null },
          comments: comments.map((c) => ({
            externalId: c.id,
            url: url + "#" + c.id,
            author: c.author,
            text: c.text,
            publishedAt: c.publishedAt,
            collectedAt: savedAt,
          })),
        });
      }
    });
    return publications.length;
  } finally {
    await db.$disconnect();
  }
}
