import type { Publication } from "../collectors/types";

const variants = ["Butcher Hero", "ButcherHero", "Butcher-Hero", "Батчер Хиро"];
const mechanics = ["Башня", "прокачка", "сборка", "Tower", "build", "upgrade"];
export const searchQueries = [...variants, ...mechanics.map((term) => "Multicast Games " + term)];

function words(text: string) {
  return (
    " " +
    text
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim() +
    " "
  );
}

export function relevance(p: Publication) {
  const title = words(p.title);
  const text = title + words(p.content ?? "");
  const studio = text.includes(" multicast games ");
  const named = variants.some((name) => text.includes(words(name)));
  const mechanic = mechanics.some((term) => text.includes(words(term)));
  const tabletop = / (?:настольная игра|карточная игра|board game|tabletop game|card game) /u;
  if (!studio && (tabletop.test(title) || (tabletop.test(text) && !mechanic))) return "namesake";
  return named || (studio && mechanic) ? null : "irrelevant";
}
