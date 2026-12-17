import { createHash } from "node:crypto";
import { load } from "cheerio";
import { z } from "zod";
import { canonicalUrl } from "../filters/normalize";
import { collector, date, title } from "./core";
import { allowedUrl, CollectionError, type Transport } from "./http";

function page(html: string) {
  const $ = load(html);
  $("script,style,noscript,template,svg,iframe,form,nav,footer,aside,[hidden]").remove();
  return $;
}
function clean(text: string) {
  return text.replace(/\s+/g, " ").trim();
}
export function webCollector(feeds: string[], send?: Transport) {
  return collector(
    "web",
    "live",
    async (batch) => {
      if (!feeds.length) throw new CollectionError("NOT_CONFIGURED");
      for (const feed of z.array(z.url()).max(20).parse(feeds)) {
        const base = allowedUrl(new URL(feed));
        const xml = await batch.get(base);
        if (/<!DOCTYPE/i.test(xml) || !/<\/(rss|feed)>\s*$/.test(xml))
          throw new CollectionError("INVALID_FEED");
        const $ = load(xml, { xml: true });
        if (!$("rss > channel, feed").length) throw new CollectionError("INVALID_FEED");
        batch.result.counters.pages++;
        for (const node of $("channel > item, feed > entry").toArray()) {
          const item = $(node);
          const name = title.parse(item.children("title").first().text());
          const summary = clean(
            page(item.children("description,summary,content").first().text())("body").text(),
          );
          const haystack = (name + " " + summary).toLowerCase();
          if (!batch.options.queries.some((q) => haystack.includes(q.toLowerCase()))) continue;
          const published = date(item.children("pubDate,published").first().text());
          if (!batch.inWindow(published)) continue;
          const link = item.children('link:not([rel]),link[rel="alternate"]').first();
          const url = allowedUrl(new URL(title.parse(link.attr("href") ?? link.text()), base));
          if (url.origin !== base.origin) {
            batch.mark("UNAPPROVED_ORIGIN");
            continue;
          }
          const original = url.href;
          url.hash = "";
          const by =
            item.find("author > name").text() ||
            item.children("author,dc\\:creator").first().text();
          const canonical = canonicalUrl(url.href);
          const externalId = createHash("sha256").update(canonical).digest("hex");
          if (batch.seen.has(externalId)) continue;
          const p = batch.live(
            externalId,
            canonical,
            name,
            by,
            published,
            summary,
            "article",
            true,
          );
          p.originalUrl = original;
          try {
            const doc = page(await batch.get(url));
            const article = doc("article").first();
            const text = clean((article.length ? article : doc("main").first()).text());
            if (text) {
              p.content = text;
              p.availability = article.length ? "full" : "partial";
            } else batch.mark("NO_ARTICLE_TEXT");
          } finally {
            batch.add(p);
          }
        }
      }
    },
    send,
  );
}
