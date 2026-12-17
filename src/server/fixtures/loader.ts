import { z } from "zod";
import manifest from "../../../fixtures/manifest.json";

const id = z.string().regex(/^[a-z0-9-]+$/);
const date = z.iso.datetime();
const source = z.enum(["web", "twitter", "reddit", "youtube"]);
const comment = z.strictObject({ id, author: id, text: z.string().min(1), publishedAt: date });
const publication = z
  .strictObject({
    id,
    source,
    kind: z.enum(["news", "article", "review", "discussion", "video", "guide"]),
    author: id,
    url: z.url(),
    title: z.string().min(1),
    content: z.string().min(1).nullable(),
    availability: z.enum(["full", "title-only"]),
    publishedAt: date,
    ref: id.optional(),
    comments: z.array(comment),
  })
  .refine(
    (p) =>
      p.url === `https://${p.source}.example.invalid/${p.id}` &&
      (p.availability === "title-only") === (p.content === null) &&
      new Set(p.comments.map((c) => c.id)).size === p.comments.length,
  );

const schema = z
  .strictObject({
    mode: z.literal("demo"),
    synthetic: z.literal(true),
    savedAt: date,
    attribution: z.string().min(1),
    failures: z.tuple([
      z.strictObject({ id: z.literal("source-failure"), source, code: z.literal("TIMEOUT") }),
      z.strictObject({
        id: z.literal("ai-quota"),
        source: z.literal("ai"),
        code: z.literal("QUOTA_EXCEEDED"),
      }),
    ]),
    publications: z.array(publication).min(1),
  })
  .refine(({ publications }) => {
    const ids = new Set(publications.map((p) => p.id));
    return ids.size === publications.length && publications.every((p) => !p.ref || ids.has(p.ref));
  });

export function loadFixtures(input: unknown = manifest) {
  return schema.parse(input);
}
export type FixturePublication = z.infer<typeof publication>;
