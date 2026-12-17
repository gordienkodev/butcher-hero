import { expect, test, vi } from "vitest";
import { createCollectors } from "../src/server/collectors";
import { fixtureCollector } from "../src/server/collectors/fixtures";
import { publicAddress } from "../src/server/collectors/http";
import { redditCollector } from "../src/server/collectors/reddit";
import { youtubeCollector } from "../src/server/collectors/youtube";
import { twitterCollector } from "../src/server/collectors/twitter";
import { webCollector } from "../src/server/collectors/web";

vi.mock("server-only", () => ({}));
const from = new Date("2026-12-17T00:00:00Z");
const until = new Date("2026-12-17T08:00:00Z");
const options = { from, until, queries: ["Butcher Hero"] };
const ok = (data: unknown) => ({ status: 200, body: JSON.stringify(data) });
const clock = () => new Date("2026-12-17T09:00:00Z");

test("all four demo sources use offline data, failure stays isolated", async () => {
  const sources = createCollectors("demo");
  const results = await Promise.all(Object.values(sources).map((c) => c.collect(options)));
  expect(
    results.every(
      (r) =>
        r.status === "success" &&
        r.origin === "fixture" &&
        !r.counters.requests &&
        r.nextCursor === until.toISOString() &&
        r.publications.length,
    ),
  ).toBe(true);
  expect(results.flatMap((r) => r.publications)).toHaveLength(10);
  expect(results.reduce((sum, r) => sum + r.counters.comments, 0)).toBe(3);
  const [failed, other] = await Promise.all([
    fixtureCollector("reddit", true).collect(options),
    sources.web.collect(options),
  ]);
  expect(failed).toMatchObject({ status: "failed", error: "TIMEOUT", nextCursor: null });
  expect(other.status).toBe("success");
  expect((await sources.reddit.collect({ ...options, lookbackDays: 1 })).publications).toEqual([]);
  expect(await sources.web.collect({ ...options, maxItems: 1 })).toMatchObject({
    status: "partial",
    error: "ITEM_LIMIT",
    nextCursor: null,
  });
});
test("missing live config and cancellation never return fixtures", async () => {
  for (const c of Object.values(createCollectors("live", {}))) {
    expect(await c.collect(options)).toMatchObject({
      error: "NOT_CONFIGURED",
      origin: "live",
      publications: [],
      nextCursor: null,
    });
  }
  expect(
    await fixtureCollector("web").collect({ ...options, signal: AbortSignal.abort() }),
  ).toMatchObject({ error: "ABORTED" });
});
test("Reddit revisits an old post and keeps nested comments since cursor", async () => {
  const post = { id: "abc", title: "Butcher Hero", created_utc: +from / 1000 - 864000 };
  const listing = (children: unknown[]) => ({ data: { after: null, children } });
  const reply = { kind: "t1", data: { id: "reply", body: "new", created_utc: +from / 1000 + 120 } };
  const root = {
    kind: "t1",
    data: { id: "parent", body: "old", created_utc: +from / 1000, replies: listing([reply]) },
  };
  const api = redditCollector("token", "agent", async (url) =>
    url.pathname === "/search" ? ok(listing([{ data: post }])) : ok([listing([]), listing([root])]),
  );
  const r = await api.collect({ ...options, cursor: new Date(+from + 60000).toISOString() });
  expect(r.status).toBe("success");
  expect(r.publications[0].comments).toMatchObject([
    { externalId: "reply", url: "https://www.reddit.com/comments/abc/_/reply/" },
  ]);
  expect((await api.collect({ ...options, lookbackDays: 2 })).counters.requests).toBe(1);
});
test("YouTube sends query variants and retains title-only and description with evidence", async () => {
  const queries: string[] = [];
  const api = youtubeCollector("key", async (url) => {
    if (url.pathname.endsWith("/search")) {
      queries.push(url.searchParams.get("q") ?? "");
      return ok({
        items: ["", "description"].map((description, i) => ({
          id: { videoId: "v" + i },
          snippet: { title: "video", description, channelTitle: " @new " },
        })),
      });
    }
    return ok({
      items: [{ snippet: { topLevelComment: { id: "c", snippet: { textDisplay: "hello" } } } }],
    });
  });
  const variants = ["ButcherHero", "Башня"];
  const r = await api.collect({ ...options, queries: variants });
  expect(queries).toEqual(variants);
  expect(r.publications).toMatchObject([
    {
      availability: "title-only",
      publishedAt: null,
      author: "new",
      comments: [{ url: "https://www.youtube.com/watch?v=v0&lc=c" }],
    },
    { availability: "partial", metadata: { transcript: false } },
  ]);
});
test("X preserves thread and marks truncated search and errors", async () => {
  const api = twitterCollector(
    "token",
    async () =>
      ok({
        meta: { result_count: 1, next_token: "more" },
        data: [{ id: "2", conversation_id: "1", text: "reply", author_id: "3" }],
        includes: { users: [{ id: "3", username: "unknown" }] },
      }),
    clock,
  );
  expect(await api.collect({ ...options, maxPages: 1 })).toMatchObject({
    status: "partial",
    nextCursor: null,
    error: "PAGE_LIMIT",
    publications: [{ author: "unknown", metadata: { thread: "https://x.com/i/status/1" } }],
  });
  expect((await api.collect({ ...options, from: new Date("2026-12-01") })).error).toBe(
    "RECENT_SEARCH_ONLY",
  );
  const invalid = twitterCollector("token", async () => ok({ secret: "token" }), clock);
  expect(await invalid.collect(options)).toMatchObject({
    error: "INVALID_RESPONSE",
    nextCursor: null,
  });
});
const feed = "https://games.example/feed";
const rss = (link: string) => ({
  status: 200,
  body:
    "<rss><channel><item><title>Butcher Hero</title><link>" +
    link +
    "</link><description>intro</description></item></channel></rss>",
});
test("RSS extracts text without scripts, preserves meaningful parameters and missing date", async () => {
  const r = await webCollector([feed], async (url) =>
    url.href === feed
      ? rss("/post?id=1#test")
      : { status: 200, body: "<article>Hello <script>bad()</script>world</article>" },
  ).collect(options);
  expect(r.publications).toMatchObject([
    {
      canonicalUrl: "https://games.example/post?id=1",
      publishedAt: null,
      content: "Hello world",
      availability: "full",
    },
  ]);
  const partial = await webCollector([feed], async () => rss("/post")).collect({
    ...options,
    maxRequests: 1,
  });
  expect(partial).toMatchObject({
    status: "partial",
    nextCursor: null,
    error: "REQUEST_LIMIT",
    publications: [{ content: "intro", availability: "partial" }],
  });
});
test("unsafe addresses, redirects and off-site links are blocked", async () => {
  for (const ip of [
    "10.0.0.1",
    "127.0.0.1",
    "169.254.169.254",
    "192.168.1.1",
    "172.16.0.1",
    "::1",
    "::ffff:127.0.0.1",
  ])
    expect(publicAddress(ip)).toBe(false);
  for (const link of [
    "http://games.example",
    "https://127.1",
    "file:///tmp/x",
    "https://other.example/x",
  ]) {
    const r = await webCollector([feed], async () => rss(link)).collect(options);
    expect(r.status).toBe("failed");
    expect(r.counters.requests).toBe(1);
  }
  expect(
    await webCollector([feed], async () => ({ status: 302, body: "" })).collect(options),
  ).toMatchObject({ error: "HTTP_302", counters: { requests: 1 } });
});
test("429 respects backoff and long Retry-After, no sensitive errors", async () => {
  let count = 0;
  const api = youtubeCollector("secret", async () =>
    count++ ? ok({ items: [] }) : { status: 429, retryAfter: "0", body: "secret" },
  );
  expect(await api.collect(options)).toMatchObject({
    status: "success",
    counters: { requests: 2, retries: 1 },
  });
  const denied = await youtubeCollector("secret", async () => ({
    status: 429,
    retryAfter: "60",
    body: "secret",
  })).collect(options);
  expect(denied).toMatchObject({ error: "HTTP_429", counters: { requests: 1 }, nextCursor: null });
  expect(JSON.stringify(denied)).not.toContain("secret");
});

test("тайм-аут источника ограничивает повторы и не сдвигает курсор", async () => {
  const api = youtubeCollector("test", async () => ({ status: 408, body: "" }));
  expect(await api.collect({ ...options, maxRequests: 2 })).toMatchObject({
    status: "failed",
    error: "TIMEOUT",
    nextCursor: null,
    counters: { requests: 2, retries: 1 },
  });
});

test("YouTube keeps other videos after a forbidden comment request", async () => {
  const api = youtubeCollector("key", async (url) =>
    url.pathname.endsWith("/search")
      ? ok({
          items: ["first", "second"].map((videoId) => ({
            id: { videoId },
            snippet: { title: videoId },
          })),
        })
      : url.searchParams.get("videoId") === "first"
        ? { status: 403, body: "" }
        : ok({ items: [] }),
  );
  expect(await api.collect(options)).toMatchObject({
    status: "partial",
    nextCursor: null,
    error: "COMMENTS_HTTP_403",
    counters: { publications: 2 },
  });
});
