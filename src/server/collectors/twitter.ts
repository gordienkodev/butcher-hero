import { z } from "zod";
import { collector, date, endpoint, json, required, title } from "./core";
import { CollectionError, type Transport } from "./http";

const id = z.string().regex(/^\d+$/);
const response = z
  .object({
    meta: z.object({ next_token: z.string().optional(), result_count: z.int().nonnegative() }),
    data: z
      .array(
        z.object({
          id,
          text: title,
          author_id: id.optional(),
          created_at: z.string().optional(),
          conversation_id: id.optional(),
          referenced_tweets: z.array(z.object({ type: title, id })).optional(),
          note_tweet: z.object({ text: title }).optional(),
        }),
      )
      .optional(),
    includes: z.object({ users: z.array(z.object({ id, username: title })).optional() }).optional(),
    errors: z.array(z.unknown()).optional(),
  })
  .refine((r) => (r.data?.length ?? 0) === r.meta.result_count);

export function twitterCollector(token?: string, send?: Transport, clock?: () => Date) {
  return collector(
    "twitter",
    "live",
    async (batch) => {
      const headers = { Authorization: "Bearer " + required(token) };
      const start = Math.max(batch.start, +batch.now - 7 * 86400000 + 1000);
      if (start >= +batch.options.until) throw new CollectionError("OUTSIDE_RECENT_SEARCH");
      if (start > batch.start) batch.mark("RECENT_SEARCH_ONLY");
      for (const query of batch.options.queries)
        await batch.pages(async (next) => {
          const url = endpoint("https://api.x.com/2/tweets/search/recent", {
            query,
            start_time: new Date(start).toISOString(),
            end_time: batch.options.until.toISOString(),
            "tweet.fields": "created_at,author_id,conversation_id,note_tweet,referenced_tweets",
            expansions: "author_id",
            "user.fields": "username",
            max_results: "100",
          });
          if (next) url.searchParams.set("next_token", next);
          const page = response.parse(json(await batch.get(url, headers)));
          if (page.errors?.length) batch.mark("API_ERRORS");
          for (const tweet of page.data ?? []) {
            const name = page.includes?.users?.find((u) => u.id === tweet.author_id)?.username;
            const text = tweet.note_tweet?.text ?? tweet.text;
            const base = "https://x.com/i/status/";
            const p = batch.live(
              tweet.id,
              base + tweet.id,
              text.slice(0, 160),
              name ?? null,
              date(tweet.created_at),
              text,
              "discussion",
            );
            p.metadata.authorId = tweet.author_id ?? null;
            p.metadata.repost =
              tweet.referenced_tweets?.some((ref) => ref.type === "retweeted") ?? false;
            p.metadata.thread = base + (tweet.conversation_id ?? tweet.id);
            batch.add(p);
          }
          return page.meta.next_token;
        });
    },
    send,
    clock,
  );
}
