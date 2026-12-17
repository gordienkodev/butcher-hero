import { createHash } from "node:crypto";
import { z } from "zod";
import type { PrismaClient } from "../../../generated/prisma/client";
import { readConfig } from "../config/runtime";
import { analysisInputs, reserveRequest } from "../repositories/analysis";
import { MockProvider } from "./mock";
import { OpenRouterProvider, promptVersion } from "./openrouter";
import {
  AIError,
  validate,
  type AIProvider,
  type Material,
  type Topic,
  topicSchema,
} from "./schema";

export function createProvider(db: PrismaClient, config = readConfig()): AIProvider {
  if (config.mode === "demo") return new MockProvider();
  const c = config.openRouter;
  return new OpenRouterProvider(c, () => reserveRequest(db, c.OPENROUTER_DAILY_REQUESTS));
}

function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
type Row = Awaited<ReturnType<typeof analysisInputs>>[number];
function kind(p: Row) {
  const data = z.object({ kind: z.string().max(40) }).safeParse(p.metadata);
  return data.success ? data.data.kind : "article";
}
function prepare(p: Row): Material | null {
  if (!p.content?.trim() || p.availability === "title-only") return null;
  const seen = new Set([p.contentHash]);
  const comments = p.comments.slice(0, 8).filter((c) => {
    if (seen.has(c.contentHash)) return false;
    seen.add(c.contentHash);
    return true;
  });
  return {
    id: p.id,
    sourceType: p.sourceType,
    kind: kind(p),
    publishedAt: p.publishedAt,
    title: p.title.slice(0, 300),
    content: p.content.slice(0, 2400),
    availability: p.availability === "full" ? "full" : "partial",
    truncated:
      p.title.length > 300 ||
      p.content.length > 2400 ||
      p.comments.length > 8 ||
      comments.some((c) => c.text.length > 400),
    comments: comments.map((c) => ({
      id: c.id,
      publishedAt: c.publishedAt,
      text: c.text.slice(0, 400),
    })),
  };
}
function headline(p: Row): Topic {
  const category = topicSchema.shape.category.safeParse(kind(p));
  return {
    titleRu: p.title,
    summaryRu: "Доступен только заголовок",
    category: category.success ? category.data : "article",
    novelty: "Содержание недоступно для анализа.",
    viewpoints: [],
    claims: [],
    sourceReferences: [p.id],
    limitations: [
      "Доступен только заголовок",
      ...(p.comments.length ? ["Комментарии не анализировались."] : []),
    ],
  };
}

async function cachedAnalysis(
  db: PrismaClient,
  provider: AIProvider,
  items: Material[],
  hashes: string[][],
) {
  const inputHash = digest([provider.origin, items, hashes]);
  const key = { inputHash, model: provider.model, promptVersion };
  const where = { inputHash_promptVersion_model: key };
  const stored = await db.analysis.findUnique({ where });
  if (stored?.status === "success") {
    try {
      return { ...validate(stored.result, items), cached: true };
    } catch (error) {
      if (!(error instanceof AIError)) throw error;
    }
  }
  const result = validate(await provider.analyze(items), items);
  const data = { result, status: "success", fingerprint: digest(items.map((p) => p.id)) };
  await db.analysis.upsert({ where, create: { ...key, ...data }, update: data });
  return { ...result, cached: false };
}

export async function analyzePublications(
  db: PrismaClient,
  ids: string[],
  provider: AIProvider = createProvider(db),
) {
  const unique = [...new Set(ids)];
  if (unique.length > 12) throw new AIError("INVALID_INPUT");
  const rows = await analysisInputs(db, unique, provider.origin);
  if (rows.length !== unique.length) throw new AIError("INVALID_INPUT");
  const evidence = new Map<
    string,
    {
      publicationId: string;
      author: string | null;
      title: string;
      publishedAt: string | null;
      kind: string;
      origin: string;
      commentId: string | null;
      url: string;
      threadUrl: string | null;
      availability: string;
      sourceType: string;
    }
  >();
  const items: Material[] = [];
  const hashes: string[][] = [];
  const headlines: Topic[] = [];
  for (const p of rows) {
    const item = prepare(p);
    const thread = z.object({ thread: z.url({ protocol: /^https?$/ }) }).safeParse(p.metadata);
    const base = {
      publicationId: p.id,
      author: p.author,
      title: p.title,
      publishedAt: p.publishedAt?.toISOString() ?? null,
      kind: kind(p),
      origin: p.origin,
      threadUrl: thread.success ? thread.data.thread : null,
      sourceType: p.sourceType,
      availability: item?.availability ?? "title-only",
    };
    evidence.set(p.id, { ...base, commentId: null, url: p.originalUrl });
    if (item) {
      items.push(item);
      hashes.push([p.contentHash, ...p.comments.slice(0, 8).map((c) => c.contentHash)]);
      for (const c of p.comments)
        evidence.set(c.id, {
          ...base,
          author: c.author,
          publishedAt: c.publishedAt?.toISOString() ?? null,
          commentId: c.id,
          url: c.url,
        });
    } else headlines.push(headline(p));
  }
  const result = items.length
    ? await cachedAnalysis(db, provider, items, hashes)
    : { topics: [], cached: false };
  const topics = [...result.topics, ...headlines].map((topic) => {
    const limitations = new Set(topic.limitations);
    for (const item of items) {
      if (!topic.sourceReferences.includes(item.id)) continue;
      if (item.availability === "partial")
        limitations.add(
          item.sourceType === "youtube"
            ? "Доступно только описание видео без транскрипта."
            : "Текст доступен частично.",
        );
      if (item.truncated) limitations.add("Объём текста или число комментариев ограничены.");
    }
    const links = topic.sourceReferences.map((id) => {
      const link = evidence.get(id);
      if (!link || !z.url({ protocol: /^https?$/ }).safeParse(link.url).success)
        throw new AIError("INVALID_INPUT");
      return { id, ...link };
    });
    return {
      ...topic,
      limitations: [...limitations],
      evidence: links,
      fingerprint: digest(
        links
          .filter((l) => !l.commentId)
          .map((l) => l.id)
          .sort(),
      ),
    };
  });
  return { topics, cached: result.cached, origin: provider.origin, model: provider.model };
}
