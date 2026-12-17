import { loadFixtures, type FixturePublication } from "../fixtures/loader";
import { collector } from "./core";
import { CollectionError } from "./http";
import type { Publication, SourceType } from "./types";

export function fixturePublication(item: FixturePublication, collectedAt: string): Publication {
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
  return {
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
    collectedAt,
    metadata: { synthetic: true, kind, reference: ref ?? null },
    comments: comments.map((c) => ({
      externalId: c.id,
      url: url + "#" + c.id,
      author: c.author,
      text: c.text,
      publishedAt: c.publishedAt,
      collectedAt,
    })),
  };
}
export function fixtureCollector(source: SourceType, simulateFailure = false) {
  return collector(source, "fixture", async (batch) => {
    const { publications, savedAt, failures } = loadFixtures();
    if (simulateFailure && source === failures[0].source)
      throw new CollectionError(failures[0].code);
    for (const p of publications) {
      if (p.source !== source || !batch.inWindow(p.publishedAt, batch.oldest)) continue;
      const text = [p.title, p.content, ...p.comments.map((c) => c.text)].join(" ").toLowerCase();
      if (batch.options.queries.some((q) => text.includes(q.toLowerCase())))
        batch.add(fixturePublication(p, savedAt));
    }
  });
}
