import { createHash } from "node:crypto";

export function canonicalUrl(input: string) {
  const url = new URL(input);
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
    throw new Error("Недопустимый URL публикации");
  url.hostname = url.hostname.replace(/\.$/, "");
  url.hash = "";
  for (const key of new Set(url.searchParams.keys())) {
    if (/^(utm_.+|fbclid|gclid|yclid|msclkid)$/i.test(key)) url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return url.href;
}

export function normalize(text: string) {
  return text.normalize("NFKC").trim().toLowerCase().replace(/\s+/gu, " ");
}

export function hash(text: string) {
  return createHash("sha256").update(normalize(text)).digest("hex");
}

export function copyHash(text: string | null) {
  if (!text) return null;
  const body = text
    .replace(/^RT\s+@[\w]+:\s*/i, "")
    .replace(/https?:\/\/\S+/gi, "")
    .trim();
  return body ? hash(body) : null;
}
