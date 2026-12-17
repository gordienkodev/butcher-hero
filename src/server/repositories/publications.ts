import { createHash } from "node:crypto";
import type { Prisma } from "../../../generated/prisma/client";

type CommentInput = Pick<
  Prisma.PublicationCommentCreateWithoutPublicationInput,
  "externalId" | "url" | "author" | "text" | "publishedAt" | "collectedAt"
>;
type PublicationInput = Pick<
  Prisma.PublicationUncheckedCreateInput,
  | "sourceType"
  | "externalId"
  | "originalUrl"
  | "canonicalUrl"
  | "title"
  | "author"
  | "publishedAt"
  | "collectedAt"
  | "content"
  | "availability"
  | "metadata"
> & {
  origin: "fixture" | "live";
  comments: CommentInput[];
};

function hash(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

export async function savePublication(tx: Prisma.TransactionClient, input: PublicationInput) {
  const { comments, ...fields } = input;
  const { sourceType, externalId, origin } = fields;
  const data = { ...fields, contentHash: hash(fields.content ?? fields.title) };
  const publication = await tx.publication.upsert({
    where: { sourceType_externalId_origin: { sourceType, externalId, origin } },
    create: data,
    update: data,
  });
  for (const comment of comments) {
    const key = { publicationId: publication.id, externalId: comment.externalId };
    const row = { ...comment, contentHash: hash(comment.text) };
    await tx.publicationComment.upsert({
      where: { publicationId_externalId: key },
      create: { ...row, ...key },
      update: row,
    });
  }
  return publication.id;
}
