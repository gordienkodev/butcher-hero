import { AIError, type AIProvider, type Material, type Topic, topicSchema } from "./schema";

function subject(p: Material) {
  const text = p.title + " " + p.content;
  if (/щит/i.test(text) && /ускорен|скорост|башн/i.test(text)) return "tower";
  return p.id;
}

export class MockProvider implements AIProvider {
  readonly origin = "fixture";
  readonly model = "synthetic-v1";
  constructor(private scenario: "success" | "ai-quota" = "success") {}
  async analyze(items: Material[]) {
    if (this.scenario === "ai-quota") throw new AIError("QUOTA_EXCEEDED");
    const topics: Topic[] = [];
    for (const [key, group] of Object.entries(Object.groupBy(items, subject))) {
      if (!group) continue;
      const claims: Topic["claims"] = group.flatMap((p) =>
        [{ id: p.id, text: p.content }, ...p.comments].map(({ id, text }) => ({
          text: text.slice(0, 1000),
          sourceReferences: [id],
          type: /ошибк|\bbug\b|баг/i.test(text) ? ("bug_report" as const) : ("opinion" as const),
        })),
      );
      const discussion = group.some((p) => p.kind === "discussion");
      const category = topicSchema.shape.category.safeParse(group[0].kind);
      const observations = group
        .flatMap((p) => p.comments)
        .sort((a, b) => (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0));
      const summary = group
        .map((p) => p.content)
        .join(" ")
        .slice(0, 1200);
      topics.push({
        titleRu: key === "tower" ? "Щит или скорость в Башне?" : group[0].title,
        summaryRu: summary,
        category: discussion ? "discussion" : category.success ? category.data : "article",
        novelty:
          observations
            .map((c) => c.text)
            .join(" ")
            .slice(0, 1200) || summary,
        viewpoints: discussion
          ? claims.map(({ text, sourceReferences }) => ({ text, sourceReferences }))
          : [],
        claims,
        sourceReferences: claims.flatMap((c) => c.sourceReferences),
        limitations: ["Синтетический пример. Наблюдения игроков независимо не подтверждены."],
      });
    }
    return { topics };
  }
}
