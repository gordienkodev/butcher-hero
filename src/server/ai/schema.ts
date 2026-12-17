import { z } from "zod";

export class AIError extends Error {
  constructor(
    readonly code:
      | "INVALID_RESPONSE"
      | "QUOTA_EXCEEDED"
      | "TIMEOUT"
      | "MODEL_UNAVAILABLE"
      | "INVALID_INPUT"
      | "RATE_LIMITED"
      | "REQUEST_REJECTED",
  ) {
    super(code);
  }
}

const prose = z
  .string()
  .trim()
  .min(1)
  .max(1600)
  .regex(/[а-яё]/i)
  .refine((s) => !/(?:https?:|www\.|\]\()/i.test(s));
const references = z.array(z.string().min(1).max(128)).min(1).max(120);
const point = z.strictObject({ text: prose, sourceReferences: references });
export const topicSchema = z.strictObject({
  titleRu: prose,
  summaryRu: prose,
  category: z.enum(["news", "article", "review", "guide", "video", "discussion"]),
  novelty: prose,
  viewpoints: z.array(point).max(120),
  claims: z.array(point.extend({ type: z.enum(["opinion", "bug_report", "fact"]) })).max(120),
  sourceReferences: references,
  limitations: z.array(prose).max(20),
});
export type Topic = z.infer<typeof topicSchema>;
export interface Material {
  id: string;
  sourceType: string;
  kind: string;
  title: string;
  content: string;
  publishedAt: Date | null;
  availability: "full" | "partial";
  truncated: boolean;
  comments: { id: string; text: string; publishedAt: Date | null }[];
}
export interface AIProvider {
  readonly model: string;
  readonly origin: "fixture" | "live";
  analyze(items: Material[]): Promise<unknown>;
}

export function validate(raw: unknown, items: Material[]) {
  const parsed = z.strictObject({ topics: z.array(topicSchema).min(1).max(12) }).safeParse(raw);
  if (!parsed.success) throw new AIError("INVALID_RESPONSE");
  const owners = new Map<string, string>();
  for (const p of items) {
    owners.set(p.id, p.id);
    for (const c of p.comments) owners.set(c.id, p.id);
  }
  const remaining = new Set(items.map((p) => p.id));
  for (const topic of parsed.data.topics) {
    const ids = new Set(topic.sourceReferences);
    if (ids.size !== topic.sourceReferences.length) throw new AIError("INVALID_RESPONSE");
    if (items.some((p) => ids.has(p.id) && p.kind === "discussion") && !topic.viewpoints.length)
      throw new AIError("INVALID_RESPONSE");
    for (const id of ids) {
      const parent = owners.get(id);
      if (!parent || !ids.has(parent) || (parent === id && !remaining.delete(id)))
        throw new AIError("INVALID_RESPONSE");
    }
    for (const point of [...topic.viewpoints, ...topic.claims]) {
      if (point.sourceReferences.some((id) => !ids.has(id))) throw new AIError("INVALID_RESPONSE");
    }
    for (const claim of topic.claims) {
      if (
        claim.type === "fact" &&
        new Set(claim.sourceReferences.map((id) => owners.get(id))).size < 2
      )
        throw new AIError("INVALID_RESPONSE");
    }
  }
  if (remaining.size) throw new AIError("INVALID_RESPONSE");
  return parsed.data;
}
