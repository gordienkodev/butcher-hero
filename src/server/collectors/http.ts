import { lookup } from "node:dns";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import ipaddr from "ipaddr.js";

export class CollectionError extends Error {}
export function allowedUrl(url: URL) {
  if (
    url.protocol !== "https:" ||
    url.port ||
    url.username ||
    url.password ||
    isIP(url.hostname.replace(/^\[|\]$/g, "")) ||
    !url.hostname.includes(".") ||
    /(^|\.)(localhost|local)\.?$/i.test(url.hostname)
  )
    throw new CollectionError("UNSAFE_URL");
  return url;
}
export function publicAddress(ip: string) {
  return isIP(ip) === 4 && ipaddr.parse(ip).range() === "unicast";
}
type Headers = Record<string, string>;
export type Transport = (
  url: URL,
  headers: Headers,
  signal: AbortSignal,
  payload?: string,
) => Promise<{ status: number; body: string; retryAfter?: string }>;

export const request: Transport = (url, headers, signal, payload) =>
  new Promise((resolve, reject) => {
    const req = httpsRequest(
      allowedUrl(url),
      {
        headers,
        method: payload === undefined ? "GET" : "POST",
        signal,
        agent: false,
        family: 4,
        // Check the actual address supplied to the socket, preserving TLS hostname verification.
        lookup(host, _, done) {
          lookup(host, { family: 4 }, (error, address, family) => {
            if (error) return done(error, "", 4);
            if (!publicAddress(address)) return done(new CollectionError("UNSAFE_ADDRESS"), "", 4);
            done(null, address, family);
          });
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status !== 200) {
          resolve({ status, body: "", retryAfter: res.headers["retry-after"] });
          res.destroy();
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("error", reject);
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 2_000_000) res.destroy(new CollectionError("BODY_LIMIT"));
          else chunks.push(chunk);
        });
        res.on("end", () => resolve({ status, body: Buffer.concat(chunks).toString("utf8") }));
      },
    );
    req.on("error", reject);
    req.end(payload);
  });

export function http(
  send: Transport,
  signal: AbortSignal,
  max: number,
  stats: { requests: number; retries: number },
) {
  return async (url: URL, headers: Headers = {}) => {
    allowedUrl(url);
    for (let attempt = 0; ; attempt++) {
      signal.throwIfAborted();
      if (stats.requests >= max) throw new CollectionError("REQUEST_LIMIT");
      stats.requests++;
      if (attempt) stats.retries++;
      const timer = AbortSignal.timeout(8000);
      const response = await send(url, headers, AbortSignal.any([signal, timer])).catch(
        (error: unknown) => {
          if (error instanceof CollectionError) throw error;
          return { status: timer.aborted ? 408 : 0, body: "", retryAfter: undefined };
        },
      );
      signal.throwIfAborted();
      const { status, body, retryAfter } = response;
      if (status === 200) return body;
      const code = status === 0 ? "NETWORK" : status === 408 ? "TIMEOUT" : "HTTP_" + status;
      const wait = retryAfter
        ? /^\d+$/.test(retryAfter)
          ? Number(retryAfter) * 1000
          : Date.parse(retryAfter) - Date.now()
        : 0;
      if (
        attempt >= 2 ||
        stats.requests >= max ||
        ![0, 408, 429, 500, 502, 503, 504].includes(status) ||
        !Number.isFinite(wait) ||
        wait > 5000
      )
        throw new CollectionError(code);
      await delay(Math.max(200 * 2 ** attempt, wait), undefined, { signal });
    }
  };
}
