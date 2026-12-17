import { z } from "zod";
import { author, collector, date, endpoint, id, json, required, title } from "./core";
import { CollectionError, type Transport } from "./http";
const publishedAt = z.string().nullish();
const search = z.object({
  nextPageToken: z.string().optional(),
  items: z.array(
    z.object({
      id: z.object({ videoId: id }),
      snippet: z.object({
        publishedAt,
        title,
        description: z.string().optional(),
        channelTitle: z.string().optional(),
        channelId: id.optional(),
      }),
    }),
  ),
});
const threads = z.object({
  nextPageToken: z.string().optional(),
  items: z.array(
    z.object({
      snippet: z.object({
        totalReplyCount: z.number().optional(),
        topLevelComment: z.object({
          id,
          snippet: z.object({
            authorDisplayName: z.string().optional(),
            publishedAt,
            textDisplay: title,
          }),
        }),
      }),
    }),
  ),
});
export function youtubeCollector(key?: string, send?: Transport) {
  return collector(
    "youtube",
    "live",
    async (batch) => {
      const headers = { "X-Goog-Api-Key": required(key) };
      const base = "https://www.googleapis.com/youtube/v3/";
      for (const q of batch.options.queries)
        await batch.pages(async (pageToken) => {
          const url = endpoint(base + "search", {
            part: "snippet",
            type: "video",
            order: "date",
            maxResults: "50",
            q,
            pageToken,
            publishedAfter: new Date(batch.start).toISOString(),
            publishedBefore: batch.options.until.toISOString(),
          });
          const page = search.parse(json(await batch.get(url, headers)));
          for (const {
            id: { videoId },
            snippet: s,
          } of page.items) {
            if (batch.seen.has(videoId) || !batch.inWindow(date(s.publishedAt))) continue;
            const p = batch.live(
              videoId,
              "https://www.youtube.com/watch?v=" + videoId,
              s.title,
              s.channelTitle ?? null,
              date(s.publishedAt),
              s.description ?? null,
              "video",
              true,
            );
            p.metadata.channelId = s.channelId ?? null;
            p.metadata.transcript = false;
            try {
              await batch.pages(async (token) => {
                const url = endpoint(base + "commentThreads", {
                  part: "snippet",
                  videoId,
                  textFormat: "plainText",
                  order: "time",
                  maxResults: "100",
                  pageToken: token,
                });
                const page = threads.parse(json(await batch.get(url, headers)));
                for (const {
                  snippet: { topLevelComment: c, totalReplyCount },
                } of page.items) {
                  if (totalReplyCount) p.metadata.repliesExcluded = true;
                  p.comments.push({
                    externalId: c.id,
                    url: p.canonicalUrl + "&lc=" + c.id,
                    author: author(c.snippet.authorDisplayName),
                    text: c.snippet.textDisplay,
                    publishedAt: date(c.snippet.publishedAt),
                    collectedAt: p.collectedAt,
                  });
                }
                return page.nextPageToken;
              });
            } catch (error) {
              if (!(error instanceof CollectionError) || error.message !== "HTTP_403") throw error;
              p.metadata.commentsUnavailable = true;
              batch.mark("COMMENTS_HTTP_403");
            } finally {
              batch.add(p);
            }
          }
          return page.nextPageToken;
        });
    },
    send,
  );
}
