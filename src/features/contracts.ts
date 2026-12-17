import { z } from "zod";

const platform = z.enum(["reddit", "twitter", "youtube", "web"]);
export const platforms: Record<z.infer<typeof platform>, string> = {
  reddit: "Reddit",
  twitter: "X",
  youtube: "YouTube",
  web: "Сайты и блоги",
};
const category = z.enum(["news", "article", "review", "guide", "video", "discussion"]);
export const categories: Record<z.infer<typeof category>, string> = {
  news: "Новость",
  article: "Статья",
  review: "Обзор",
  guide: "Гайд",
  video: "Видео",
  discussion: "Обсуждение",
};
const id = z.string().regex(/^[\w-]{1,128}$/);
const date = z.iso.datetime().nullable();
const count = z.int().nonnegative();
const sourceCheck = z.object({
  status: z.enum(["success", "partial", "failed"]),
  finishedAt: date,
  errorCode: z.string().nullable(),
  fetchedCount: count,
  acceptedCount: count,
});
const coverage = z.object({
  sources: z.array(sourceCheck.extend({ source: z.object({ type: platform }) })),
});
const run = coverage.extend({
  id,
  status: z.enum(["success", "partial", "failed", "empty", "queued", "running"]),
  stage: z.string(),
  trigger: z.string(),
  requestedAt: z.iso.datetime(),
  endedAt: date,
  errorCode: z.string().nullable(),
});
export type Run = z.infer<typeof run>;
export const ticket = z.object({ runId: id });
const pagination = { page: count, total: count, limit: count };
export const history = z.object({ ...pagination, items: z.array(run) });
export const sources = z.object({
  limitations: z.array(z.string()),
  items: z.array(
    z.object({
      type: platform,
      enabled: z.boolean(),
      lastSuccessfulAt: date,
      runs: z.array(sourceCheck),
    }),
  ),
});
const issue = z.object({
  id,
  dateKey: z.iso.date(),
  status: z.enum(["success", "partial", "empty"]),
  runId: id,
  run: coverage,
});
export const archive = z.object({
  ...pagination,
  items: z.array(issue.extend({ _count: z.object({ topics: count }) })),
});
const evidence = z.object({
  id,
  sourceType: platform,
  kind: z.string(),
  author: z.string().nullable(),
  title: z.string(),
  publishedAt: date,
  commentId: id.nullable(),
  url: z.string(),
  threadUrl: z.string().nullable(),
  origin: z.enum(["fixture", "live"]),
  availability: z.enum(["full", "partial", "title-only"]),
});
const point = z.object({ text: z.string(), sourceReferences: z.array(id) });
const topic = z.object({
  id,
  category,
  titleRu: z.string(),
  summaryRu: z.string(),
  novelty: z.string(),
  limitations: z.array(z.string()),
  viewpoints: z.array(point),
  claims: z.array(point.extend({ type: z.enum(["fact", "opinion", "bug_report"]) })),
  publications: z.array(z.object({ evidence: z.array(evidence) })),
});
export const digest = issue.extend({ topics: z.array(topic), latestRun: run.nullish() });
export type Digest = z.infer<typeof digest>;
export type Topic = z.infer<typeof topic>;
export type Evidence = z.infer<typeof evidence>;
const rule = z.object({
  platform,
  type: z.enum(["account", "domain", "id"]),
  normalizedAccountOrDomain: z.string(),
  reason: z.string(),
  enabled: z.boolean(),
});
export const settings = z.object({
  dailyTime: z.string(),
  timezone: z.string(),
  searchQueries: z.array(z.string()),
  exclusions: z.array(rule),
});
export type Settings = z.infer<typeof settings>;
export type Rule = z.infer<typeof rule>;
