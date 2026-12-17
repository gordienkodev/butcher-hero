import { z } from "zod";
import { collector, date, endpoint, id, json, required, title, type Batch } from "./core";
import type { Transport } from "./http";
import type { Publication } from "./types";

const fields = { id, author: z.string().nullish(), created_utc: z.number().nullish() };
const posts = z.object({
  data: z.object({
    after: z.string().nullable(),
    children: z.array(
      z.object({
        data: z.object({
          ...fields,
          title,
          selftext: z.string().optional(),
          url: z.string().optional(),
        }),
      }),
    ),
  }),
});
const listing = z.object({
  data: z.object({ children: z.array(z.object({ kind: z.string(), data: z.unknown() })) }),
});
const comment = z.object({ ...fields, body: title, replies: z.unknown().optional() });
function redditAuthor(name?: string | null) {
  return name === "[deleted]" ? null : (name ?? null);
}
function comments(batch: Batch, p: Publication, root: unknown) {
  const stack = [root];
  while (stack.length) {
    for (const child of listing.parse(stack.pop()).data.children) {
      if (child.kind !== "t1") {
        batch.mark("INCOMPLETE_COMMENTS");
        continue;
      }
      const c = comment.parse(child.data);
      if (c.replies) stack.push(c.replies);
      if (c.body === "[removed]" || c.body === "[deleted]") continue;
      p.comments.push({
        externalId: c.id,
        url: p.canonicalUrl + "_/" + c.id + "/",
        author: redditAuthor(c.author),
        text: c.body,
        publishedAt: date(c.created_utc),
        collectedAt: p.collectedAt,
      });
    }
  }
}
export function redditCollector(token?: string, userAgent?: string, send?: Transport) {
  return collector(
    "reddit",
    "live",
    async (batch) => {
      const headers = {
        Authorization: "Bearer " + required(token),
        "User-Agent": required(userAgent),
      };
      const visited = new Set<string>();
      for (const q of batch.options.queries)
        await batch.pages(async (after) => {
          const url = endpoint("https://oauth.reddit.com/search", {
            q,
            sort: "new",
            type: "link",
            limit: "100",
            raw_json: "1",
            after,
          });
          const { data } = posts.parse(json(await batch.get(url, headers)));
          for (const { data: item } of data.children) {
            const published = date(item.created_utc);
            if (!batch.inWindow(published, batch.oldest) || visited.has(item.id)) continue;
            visited.add(item.id);
            const p = batch.live(
              item.id,
              "https://www.reddit.com/comments/" + item.id + "/",
              item.title,
              redditAuthor(item.author),
              published,
              item.selftext ?? null,
              "discussion",
            );
            if (item.url && z.url({ protocol: /^https?$/ }).safeParse(item.url).success)
              p.metadata.link = item.url;
            try {
              const thread = endpoint("https://oauth.reddit.com/comments/" + item.id, {
                sort: "new",
                limit: "100",
                raw_json: "1",
              });
              const [, tree] = z
                .tuple([listing, listing])
                .parse(json(await batch.get(thread, headers)));
              comments(batch, p, tree);
            } finally {
              batch.add(p);
            }
          }
          return data.after;
        });
    },
    send,
  );
}
