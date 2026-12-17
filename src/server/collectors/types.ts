export type SourceType = "reddit" | "youtube" | "twitter" | "web";
export type Availability = "full" | "partial" | "title-only";
export interface CollectOptions {
  queries?: string[];
  from: Date;
  until: Date;
  cursor?: string | null;
  lookbackDays?: number;
  maxItems?: number;
  maxPages?: number;
  maxRequests?: number;
  signal?: AbortSignal;
}
export interface Observation {
  externalId: string;
  author: string | null;
  publishedAt: string | null;
  collectedAt: string;
}
export interface Publication extends Observation {
  sourceType: SourceType;
  origin: "fixture" | "live";
  originalUrl: string;
  canonicalUrl: string;
  title: string;
  content: string | null;
  availability: Availability;
  metadata: Record<string, string | boolean | null>;
  comments: (Observation & { url: string; text: string })[];
}
export interface CollectResult {
  source: SourceType;
  origin: Publication["origin"];
  publications: Publication[];
  nextCursor: string | null;
  status: "success" | "partial" | "failed";
  counters: {
    requests: number;
    retries: number;
    pages: number;
    publications: number;
    comments: number;
  };
  error: string | null;
}
export interface SourceCollector {
  collect(options: CollectOptions): Promise<CollectResult>;
}
