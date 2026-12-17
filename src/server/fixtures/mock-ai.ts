import { loadFixtures, type FixturePublication } from "./loader";

export function mockAnalysis(
  item: FixturePublication,
  scenario: "success" | "ai-quota" = "success",
) {
  if (scenario === "ai-quota")
    return { status: "error", code: loadFixtures().failures[1].code } as const;
  return {
    status: "success",
    synthetic: true,
    sourceId: item.id,
    titleRu: item.title,
    summaryRu: item.content?.split(/(?<=\.)\s/)[0] ?? null,
    limitations: item.content === null ? ["Доступен только заголовок"] : [],
  } as const;
}
