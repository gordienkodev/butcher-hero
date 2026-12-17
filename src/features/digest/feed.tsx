"use client";
import { useState, type ReactNode } from "react";
import { ArrowUpRight, Files, Layers, Radio, Lightbulb, ChevronDown } from "lucide-react";
import { Coverage, day, EmptyState } from "@/components/layout/section";
import { categories, platforms, type Digest, type Topic, type Evidence } from "../contracts";

function External({ href, children }: { href: string; children: ReactNode }) {
  if (!URL.canParse(href)) return <span>{children} (ссылка недоступна)</span>;
  const url = new URL(href);
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password)
    return <span>{children} (небезопасная ссылка)</span>;
  return (
    <a className="external" href={url.href} target="_blank" rel="noopener noreferrer">
      {children}
      <ArrowUpRight size={15} />
    </a>
  );
}
function Source({ item }: { item: Evidence }) {
  const kind = Object.entries(categories).find(([key]) => key === item.kind)?.[1] ?? item.kind;
  return (
    <li className="reference">
      <div className="row muted">
        <strong>{platforms[item.sourceType]}</strong>· {item.commentId ? "Комментарий" : kind}{" "}
        {item.author && "· " + item.author} ·{" "}
        {item.publishedAt ? day(item.publishedAt) : "Дата неизвестна"}
        {item.origin === "fixture" && <span className="badge">Демо</span>}
        {item.availability !== "full" && (
          <span className="badge partial">
            {item.availability === "partial" ? "Неполный текст" : "Только заголовок"}
          </span>
        )}
      </div>
      <div className="row">
        <External href={item.url}>
          {item.commentId ? "Открыть комментарий" : item.title || "Оригинал"}
        </External>
        {item.threadUrl && item.threadUrl !== item.url && !item.commentId && (
          <External href={item.threadUrl}>Ветка</External>
        )}
      </div>
    </li>
  );
}
const claims = {
  opinion: "Мнение",
  bug_report: "Сообщение об ошибке",
  fact: "Подтверждённый факт",
};
function links(topic: Topic) {
  return topic.publications.flatMap((p) => p.evidence);
}
function headlineOnly(topic: Topic) {
  return links(topic).every((item) => item.availability === "title-only");
}
function Card({ topic, date }: { topic: Topic; date: string }) {
  const items = links(topic);
  const points = [
    ...topic.viewpoints.map((p) => ({ ...p, label: "Позиция" })),
    ...topic.claims.map((p) => ({ ...p, label: claims[p.type] })),
  ];
  return (
    <article className="panel stack topic" data-category={topic.category}>
      <div className="spread">
        <span className="label">{categories[topic.category]}</span>
        <span className="muted">{day(date)}</span>
      </div>
      <h2>{topic.titleRu}</h2>
      <p>{topic.summaryRu}</p>
      {!headlineOnly(topic) && topic.novelty !== topic.summaryRu && (
        <div className="novelty">
          <strong className="row">
            <Lightbulb size={17} />
            Что нового
          </strong>
          {topic.novelty}
        </div>
      )}
      {topic.limitations
        .filter((l) => l !== topic.summaryRu)
        .map((l) => (
          <p className="muted" key={l}>
            {l}
          </p>
        ))}
      {points.length > 0 && (
        <details>
          <summary>
            Позиции и утверждения <ChevronDown size={18} />
          </summary>
          <ul>
            {points.map((point, i) => (
              <li className="reference" key={i}>
                <strong>{point.label}</strong>
                <p>{point.text}</p>
                <div className="row">
                  {items
                    .filter((e) => point.sourceReferences.includes(e.id))
                    .map((e) => (
                      <External key={e.id} href={e.url}>
                        {platforms[e.sourceType]} ·{" "}
                        {e.author || (e.commentId ? "Ответ" : "Оригинал")}
                      </External>
                    ))}
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
      <h3>Первоисточники</h3>
      <ul>
        {items.map((e) => (
          <Source key={e.id} item={e} />
        ))}
      </ul>
      {!items.length && <p className="muted">Ссылки недоступны</p>}
    </article>
  );
}
function Statistics({ issue }: { issue: Digest }) {
  const checks = issue.run.sources;
  const stats = [
    { Icon: Layers, title: "Темы", value: issue.topics.length },
    {
      Icon: Files,
      title: "Публикации",
      value: new Set(
        issue.topics
          .flatMap(links)
          .filter((e) => !e.commentId)
          .map((e) => e.id),
      ).size,
    },
    {
      Icon: Radio,
      title: "Проверено источников",
      value: checks.filter((c) => c.status === "success").length + " / " + checks.length,
    },
  ];
  return (
    <section className="panel compact stack" aria-label="Статистика выпуска">
      <div className="stats">
        {stats.map(({ Icon, title, value }) => (
          <div key={title}>
            <span className="symbol">
              <Icon size={20} />
            </span>
            <div>
              <span className="muted">{title}</span>
              <b>{value}</b>
            </div>
          </div>
        ))}
      </div>
      <Coverage sources={checks} />
    </section>
  );
}
export function Feed({ issue }: { issue: Digest }) {
  const [category, setCategory] = useState("");
  const [platform, setPlatform] = useState("");
  const topics = issue.topics
    .filter(
      (t) =>
        (!category || t.category === category) &&
        (!platform || links(t).some((l) => l.sourceType === platform)),
    )
    .sort((a, b) => Number(headlineOnly(a)) - Number(headlineOnly(b)));
  return (
    <>
      <Statistics issue={issue} />
      {issue.topics.length > 0 && (
        <div className="spread filters">
          <h2>
            Темы выпуска <span className="muted">{topics.length}</span>
          </h2>
          <div className="row">
            <select
              aria-label="Категория"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">Все категории</option>
              {Object.entries(categories).map(([v, name]) => (
                <option key={v} value={v}>
                  {name}
                </option>
              ))}
            </select>
            <select
              aria-label="Площадка"
              value={platform}
              onChange={(e) => setPlatform(e.target.value)}
            >
              <option value="">Все площадки</option>
              {Object.entries(platforms).map(([v, name]) => (
                <option key={v} value={v}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}
      <div className="topics">
        {topics.map((t) => (
          <Card topic={t} key={t.id} date={issue.dateKey} />
        ))}
      </div>
      {!topics.length && (
        <EmptyState>
          {issue.topics.length ? (
            <>
              <p>Нет тем с такими фильтрами.</p>
              <button
                onClick={() => {
                  setCategory("");
                  setPlatform("");
                }}
              >
                Сбросить фильтры
              </button>
            </>
          ) : issue.status === "empty" ? (
            "За " + day(issue.dateKey) + " новых публикаций не обнаружено. Проверка завершена."
          ) : (
            "Проверка неполная. Темы недоступны."
          )}
        </EmptyState>
      )}
    </>
  );
}
