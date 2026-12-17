import { Inbox, AlertCircle, ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { platforms, type Run } from "@/features/contracts";

export function day(value: string) {
  return new Date(value).toLocaleDateString("ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
export function time(value: string | null) {
  return value
    ? new Date(value).toLocaleString("ru-RU", { dateStyle: "short", timeStyle: "short" })
    : "—";
}
export function PageHeader({
  title,
  children,
  subtitle,
}: {
  title: string;
  subtitle?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <header className="hero">
      <div>
        <p className="label">
          Butcher Hero <span aria-hidden>◆</span> Intel
        </p>
        <h1>{title}</h1>
        {subtitle && <div className="muted row">{subtitle}</div>}
      </div>
      {children}
    </header>
  );
}
export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <div className="panel blank">
      <Inbox size={28} />
      {children}
    </div>
  );
}
export function State({ error, retry }: { error?: boolean; retry: () => void }) {
  return error ? (
    <div className="panel blank" role="alert">
      <AlertCircle />
      Не удалось загрузить данные. Проверьте соединение и настройку базы.
      <button onClick={retry}>Повторить</button>
    </div>
  ) : (
    <div role="status" className="stack">
      <span className="sr-only">Загрузка данных</span>
      <div className="panel skeleton" />
      <div className="panel skeleton" />
    </div>
  );
}
export function Pages({
  page,
  total,
  limit,
  onPage,
}: {
  page: number;
  total: number;
  limit: number;
  onPage: (n: number) => void;
}) {
  if (total <= limit) return null;
  return (
    <div className="row justify-center">
      <button aria-label="Назад" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        <ChevronLeft />
      </button>
      {page} из {Math.ceil(total / limit)}
      <button aria-label="Вперёд" disabled={page * limit >= total} onClick={() => onPage(page + 1)}>
        <ChevronRight />
      </button>
    </div>
  );
}
export const labels = {
  success: "Успешно",
  failed: "Ошибка",
  partial: "Частично",
  empty: "Без новых публикаций",
  running: "В работе",
  queued: "В очереди",
};
export function Status({ value }: { value: Run["status"] }) {
  return <span className={"badge " + value}>{labels[value]}</span>;
}
const errors: Record<string, string> = {
  QUOTA_EXCEEDED: "Исчерпана квота ИИ. Материалы сохранены для повторного анализа.",
  NO_SOURCES: "Не удалось проверить источники.",
  DISABLED: "Отключён",
  COLLECT_FAILED: "Ошибка сбора",
  TIMEOUT: "Превышено время ожидания",
  RATE_LIMITED: "Лимит запросов",
  HTTP_429: "Лимит запросов",
  PIPELINE_FAILED: "Сбой обработки",
  INVALID_RESPONSE: "Некорректный ответ",
  MODEL_UNAVAILABLE: "Модель недоступна",
  REQUEST_REJECTED: "Запрос отклонён",
};
export function reason(code: string | null) {
  return code && (errors[code] ?? code);
}
export function Coverage({ sources }: { sources: Run["sources"] }) {
  return (
    <div className="row">
      {sources.map((s) => (
        <span key={s.source.type} className={"source " + s.status}>
          {platforms[s.source.type]} · {s.status === "success" ? "Проверено" : labels[s.status]}
          {s.errorCode && " · " + reason(s.errorCode)}
        </span>
      ))}
    </div>
  );
}
