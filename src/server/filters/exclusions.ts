import { z } from "zod";
import type { Publication, SourceType } from "../collectors/types";
import { canonicalUrl, normalize } from "./normalize";

const platform = z.enum(["web", "youtube", "twitter", "reddit"]);
const rule = z.object({
  platform,
  type: z.enum(["account", "domain", "id"]),
  normalizedAccountOrDomain: z.string().trim().min(1).max(512),
  reason: z.string().trim().min(1),
  enabled: z.boolean().default(true),
});

function account(source: SourceType, value: string) {
  const name = normalize(value).replace(/^@/, "");
  return source === "reddit" ? name.replace(/^\/?u\//, "") : name;
}

export function exclusion(input: unknown) {
  const data = rule.parse(input);
  let name = data.normalizedAccountOrDomain;
  if (data.type === "domain") {
    const url = new URL(canonicalUrl(/^https?:\/\//i.test(name) ? name : "https://" + name));
    name = url.hostname;
    if (!name.includes(".") || url.pathname !== "/" || url.search || url.port)
      throw new Error("Ожидается домен");
  }
  if (data.type === "account") name = account(data.platform, name);
  return { ...data, normalizedAccountOrDomain: z.string().min(1).parse(name) };
}

export function exclusions(rows: { id: string }[]) {
  const rules = rows.map((row) => ({ ...exclusion(row), id: row.id })).filter((r) => r.enabled);
  function domain(url: string) {
    const host = new URL(url).hostname.replace(/\.$/, "");
    return rules.find(
      (r) =>
        r.type === "domain" &&
        (host === r.normalizedAccountOrDomain || host.endsWith("." + r.normalizedAccountOrDomain)),
    );
  }
  function author(source: SourceType, name: string | null, id?: unknown) {
    return rules.find(
      (r) =>
        r.platform === source &&
        ((r.type === "account" && name && account(source, name) === r.normalizedAccountOrDomain) ||
          (r.type === "id" && id === r.normalizedAccountOrDomain)),
    );
  }
  function official(p: Publication) {
    return (
      domain(p.canonicalUrl) ??
      domain(p.originalUrl) ??
      author(p.sourceType, p.author, p.metadata.channelId ?? p.metadata.authorId)
    );
  }
  function repost(p: Publication) {
    if (
      p.metadata.repost === true ||
      (p.sourceType === "twitter" && /^RT @\w+:/i.test(p.content ?? ""))
    )
      return true;
    if (p.content?.replace(/https?:\/\/\S+/gi, "").trim()) return false;
    const links: string[] = p.content?.match(/https?:\/\/\S+/gi) ?? [];
    if (typeof p.metadata.link === "string") links.push(p.metadata.link);
    return links.some((link) => URL.canParse(link) && domain(link));
  }
  return { domain, author, official, repost };
}
