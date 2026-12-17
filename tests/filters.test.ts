import { expect, test } from "vitest";
import { fixturePublication } from "../src/server/collectors/fixtures";
import { twitterCollector } from "../src/server/collectors/twitter";
import { loadFixtures } from "../src/server/fixtures/loader";
import { exclusion, exclusions } from "../src/server/filters/exclusions";
import { relevance, searchQueries } from "../src/server/filters/game";
import { canonicalUrl } from "../src/server/filters/normalize";

const { publications, savedAt } = loadFixtures();
const sample = fixturePublication(publications[0], savedAt);
const rules = exclusions([
  {
    ...exclusion({
      type: "domain",
      platform: "web",
      normalizedAccountOrDomain: "https://Studio.invalid/",
      reason: "demo",
    }),
    id: "1",
  },
  {
    ...exclusion({
      type: "account",
      platform: "twitter",
      normalizedAccountOrDomain: " @StuDio ",
      reason: "demo",
    }),
    id: "2",
  },
]);

test("официальные авторы и поддомены исключаются с учётом границ имени и платформы", () => {
  expect(rules.official(sample)?.id).toBe("2");
  expect(rules.official({ ...sample, sourceType: "reddit" })).toBeUndefined();
  expect(rules.domain("https://news.studio.invalid./post")?.id).toBe("1");
  expect(rules.domain("https://notstudio.invalid/")).toBeUndefined();
  expect(rules.domain("https://studio.invalid.other.invalid/")).toBeUndefined();
  expect(rules.repost({ ...sample, content: "https://studio.invalid/post" })).toBe(true);
  expect(
    rules.repost({ ...sample, content: "Не согласен с выводом https://studio.invalid/post" }),
  ).toBe(false);
});

test("варианты названия, механики с контекстом, одноимённая игра и общие слова", () => {
  const check = (title: string) => relevance({ ...sample, title, content: null });
  expect(check("ButcherHero: сборка")).toBeNull();
  expect(check("Батчер Хиро — башня")).toBeNull();
  expect(check("Multicast Games Tower")).toBeNull();
  expect(check("Butcher Hero: сборка без карт")).toBeNull();
  expect(check("Butcher Hero board game")).toBe("namesake");
  expect(check("Tower build")).toBe("irrelevant");
  expect(check("Butcher Heroes")).toBe("irrelevant");
});

test("канонизация сохраняет параметры материала", () => {
  const url = canonicalUrl("https://SITE.invalid:443/watch?v=b&utm_source=x&list=1&fbclid=2#top");
  expect(url).toBe("https://site.invalid/watch?list=1&v=b");
  expect(canonicalUrl("https://site.invalid/watch?v=c&list=1")).not.toBe(url);
});

test("X отправляет запросы по умолчанию и отличает репост от цитаты", async () => {
  const sent: string[] = [];
  const now = new Date(savedAt);
  const api = twitterCollector(
    "test",
    async (url) => {
      sent.push(url.searchParams.get("query") ?? "");
      return {
        status: 200,
        body: JSON.stringify({
          meta: { result_count: 2 },
          data: ["retweeted", "quoted"].map((type, i) => ({
            id: String(i + 1),
            text: "Butcher Hero: новый аргумент",
            referenced_tweets: [{ type, id: "9" }],
          })),
        }),
      };
    },
    () => now,
  );
  const result = await api.collect({ from: new Date(+now - 60000), until: now });
  expect(sent).toEqual(searchQueries);
  expect(sent).toContain("Multicast Games Tower");
  expect(result.publications.map(rules.repost)).toEqual([true, false]);
});
