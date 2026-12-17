import { z } from "zod";
import { searchQueries } from "../filters/game";
import { CollectionError, http, request, type Transport } from "./http";
import type { SourceCollector, SourceType, Publication, CollectResult } from "./types";

const optionsSchema = z
  .object({
    queries: z.array(z.string().trim().min(1).max(400)).min(1).max(20).default(searchQueries),
    from: z.date(),
    until: z.date(),
    cursor: z.iso.datetime().nullish(),
    maxRequests: z.int().min(1).max(200).default(50),
    maxPages: z.int().min(1).max(20).default(3),
    maxItems: z.int().min(1).max(500).default(100),
    lookbackDays: z.int().min(0).max(365).default(60),
  })
  .refine((o) => o.from < o.until && (!o.cursor || Date.parse(o.cursor) < +o.until));

export const id = z.string().regex(/^[\w-]+$/);
export const title = z.string().trim().min(1);
export function author(value?: string | null) {
  return value?.trim().replace(/^@/, "") || null;
}
export function date(value?: string | number | null) {
  if (value == null) return null;
  const time = new Date(typeof value === "number" ? value * 1000 : value);
  return Number.isFinite(+time) ? time.toISOString() : null;
}
export function endpoint(base: string, params: Record<string, string>) {
  const url = new URL(base);
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }
  return url;
}
export function required(value?: string) {
  if (!value?.trim()) throw new CollectionError("NOT_CONFIGURED");
  return value.trim();
}
export function json(body: string): unknown {
  return JSON.parse(body);
}

export class Batch {
  readonly get: ReturnType<typeof http>;
  readonly start: number;
  readonly oldest: number;
  readonly seen = new Set<string>();
  constructor(
    readonly options: z.infer<typeof optionsSchema>,
    readonly result: CollectResult,
    readonly now: Date,
    readonly signal: AbortSignal,
    send: Transport,
  ) {
    this.get = http(send, signal, options.maxRequests, result.counters);
    this.start = options.cursor ? Date.parse(options.cursor) : +options.from;
    this.oldest = this.start - options.lookbackDays * 86400000;
  }
  mark(code: string) {
    this.result.error ??= code;
  }
  inWindow(timestamp: string | null, start = this.start) {
    return (
      timestamp === null ||
      (Date.parse(timestamp) >= start && Date.parse(timestamp) < +this.options.until)
    );
  }
  add(p: Publication) {
    this.signal.throwIfAborted();
    if (this.seen.has(p.externalId)) return;
    p.comments = p.comments.filter((c) => this.inWindow(c.publishedAt));
    if (!this.inWindow(p.publishedAt) && !p.comments.length) return;
    if (this.seen.size >= this.options.maxItems) throw new CollectionError("ITEM_LIMIT");
    this.seen.add(p.externalId);
    this.result.publications.push(p);
    this.result.counters.publications++;
    this.result.counters.comments += p.comments.length;
  }
  async pages(read: (token: string) => Promise<string | null | undefined>) {
    let token = "";
    for (let i = 0; i < this.options.maxPages; i++) {
      this.signal.throwIfAborted();
      this.result.counters.pages++;
      const next = await read(token);
      if (!next) return;
      token = next;
    }
    this.mark("PAGE_LIMIT");
  }
  live(
    externalId: string,
    url: string,
    name: string,
    by: string | null,
    publishedAt: string | null,
    body: string | null,
    kind: string,
    partial = false,
  ): Publication {
    const content = body?.trim() || null;
    return {
      sourceType: this.result.source,
      externalId,
      origin: "live",
      originalUrl: url,
      canonicalUrl: url,
      title: name.trim(),
      author: author(by),
      publishedAt,
      content,
      availability: content ? (partial ? "partial" : "full") : "title-only",
      metadata: { kind },
      collectedAt: this.now.toISOString(),
      comments: [],
    };
  }
}
export function collector(
  source: SourceType,
  origin: Publication["origin"],
  run: (batch: Batch) => Promise<void>,
  send = request,
  clock = () => new Date(),
): SourceCollector {
  return {
    async collect(input) {
      const result: CollectResult = {
        source,
        origin,
        status: "failed",
        nextCursor: null,
        error: null,
        publications: [],
        counters: { requests: 0, retries: 0, pages: 0, publications: 0, comments: 0 },
      };
      const timer = AbortSignal.timeout(60000);
      try {
        const parsed = optionsSchema.safeParse(input);
        if (!parsed.success) throw new CollectionError("INVALID_OPTIONS");
        const signal = input.signal ? AbortSignal.any([input.signal, timer]) : timer;
        signal.throwIfAborted();
        await run(new Batch(parsed.data, result, clock(), signal, send));
        signal.throwIfAborted();
        if (!result.error) result.nextCursor = input.until.toISOString();
      } catch (error) {
        result.error = input.signal?.aborted
          ? "ABORTED"
          : timer.aborted
            ? "TIMEOUT"
            : error instanceof CollectionError
              ? error.message
              : "INVALID_RESPONSE";
      }
      result.status = !result.error ? "success" : result.publications.length ? "partial" : "failed";
      return result;
    },
  };
}
