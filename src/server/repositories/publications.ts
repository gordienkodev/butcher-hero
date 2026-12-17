import type { Prisma } from "../../../generated/prisma/client";
import type { Publication } from "../collectors/types";
import { hash, normalize } from "../filters/normalize";

const quality = new Map([
  ["title-only", 0],
  ["partial", 1],
  ["full", 2],
]);

export async function savePublication(tx: Prisma.TransactionClient, input: Publication) {
  const { comments, ...fields } = input;
  const { sourceType, externalId, origin, canonicalUrl } = fields;
  const identity = { sourceType, externalId, origin };
  const previous =
    (await tx.publication.findUnique({
      where: { sourceType_externalId_origin: identity },
    })) ?? (await tx.publication.findFirst({ where: { origin, canonicalUrl } }));
  const contentHash = hash(fields.content ?? fields.title);
  const duplicate =
    !previous && fields.content && fields.availability === "full"
      ? await tx.publication.findFirst({
          where: { origin, contentHash, availability: "full" },
        })
      : null;
  const inferior =
    previous && (quality.get(previous.availability) ?? 0) > (quality.get(fields.availability) ?? 0);
  const data = { ...fields, contentHash };
  async function persist() {
    if (duplicate) return duplicate;
    if (!previous) return tx.publication.create({ data });
    if (inferior) return previous;
    return tx.publication.update({
      where: { id: previous.id },
      data: {
        ...data,
        externalId: previous.externalId,
        sourceType: previous.sourceType,
        publishedAt: fields.publishedAt ?? previous.publishedAt,
        author: fields.author ?? previous.author,
      },
    });
  }
  const row = await persist();
  const changes: { externalId: string; status: "created" | "updated" | "repeat" }[] = [];
  if (comments.length) {
    const stored = await tx.publicationComment.findMany({
      where: { publicationId: row.id },
      select: { externalId: true, contentHash: true },
    });
    const known = new Map(stored.map((c) => [c.externalId, c.contentHash]));
    const seen = new Set([row.contentHash, ...known.values()]);
    for (const comment of comments) {
      // Copies may have independent replies with platform-local IDs.
      const commentId = duplicate
        ? JSON.stringify([sourceType, externalId, comment.externalId])
        : comment.externalId;
      const key = { publicationId: row.id, externalId: commentId };
      const digest = hash(comment.text);
      const old = known.get(commentId);
      if (old === digest) continue;
      const value = { ...comment, externalId: commentId, contentHash: digest };
      await tx.publicationComment.upsert({
        where: { publicationId_externalId: key },
        create: { ...value, ...key },
        update: value,
      });
      changes.push({
        externalId: commentId,
        status: seen.has(digest) ? "repeat" : old ? "updated" : "created",
      });
      known.set(commentId, digest);
      seen.add(digest);
    }
  }
  const changed =
    previous &&
    (previous.contentHash !== row.contentHash ||
      normalize(previous.title) !== normalize(row.title) ||
      previous.availability !== row.availability);
  function outcome() {
    if (!previous && !duplicate) return "created";
    if (changed || changes.some((c) => c.status !== "repeat")) return "updated";
    if (duplicate) return "duplicateContent";
    if (previous?.externalId !== externalId || previous.sourceType !== sourceType)
      return "duplicateUrl";
    return "unchanged";
  }
  const status = outcome();
  return { status, id: row.id, changes } as const;
}
