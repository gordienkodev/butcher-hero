import "server-only";
import { fixtureCollector } from "./fixtures";
import { redditCollector } from "./reddit";
import { twitterCollector } from "./twitter";
import { webCollector } from "./web";
import { youtubeCollector } from "./youtube";
import type { SourceCollector, SourceType } from "./types";

export type * from "./types";

export function createCollectors(
  mode: "demo" | "live",
  env: Record<string, string | undefined> = process.env,
): Record<SourceType, SourceCollector> {
  if (mode === "demo")
    return {
      reddit: fixtureCollector("reddit"),
      twitter: fixtureCollector("twitter"),
      youtube: fixtureCollector("youtube"),
      web: fixtureCollector("web"),
    };
  return {
    reddit: redditCollector(env.REDDIT_ACCESS_TOKEN, env.REDDIT_USER_AGENT),
    twitter: twitterCollector(env.X_BEARER_TOKEN),
    youtube: youtubeCollector(env.YOUTUBE_API_KEY),
    web: webCollector(
      env.WEB_FEEDS?.split(",")
        .map((url) => url.trim())
        .filter(Boolean) ?? [],
    ),
  };
}
