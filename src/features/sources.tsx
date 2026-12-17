"use client";
import { useState } from "react";
import { RefreshCw } from "lucide-react";
import {
  Coverage,
  EmptyState,
  PageHeader,
  Pages,
  reason,
  State,
  Status,
  time,
} from "@/components/layout/section";
import { history, platforms, sources } from "./contracts";
import { useResource } from "./request";

const triggers: Record<string, string> = {
  manual: "Вручную",
  cron: "По расписанию",
  demo: "Демо",
  cli: "Командная строка",
};
function RunHistory() {
  const [page, setPage] = useState(1);
  const result = useResource("runs?page=" + page, history);
  const list = result.data;
  if (!list) return <State {...result} />;
  if (!list.items.length) return <EmptyState>Сбор ещё не запускался.</EmptyState>;
  return (
    <>
      <div className="panel list">
        {list.items.map((run) => (
          <section className="stack" key={run.id}>
            <div className="spread">
              <strong>
                {time(run.requestedAt)} · {triggers[run.trigger] ?? run.trigger}
              </strong>
              <Status value={run.status} />
            </div>
            {run.errorCode && (
              <p className="danger">
                {run.stage === "analyze" && "Анализ ИИ · "}
                {reason(run.errorCode)}
              </p>
            )}
            <Coverage sources={run.sources} />
          </section>
        ))}
      </div>
      <Pages {...list} onPage={setPage} />
    </>
  );
}
export function Sources() {
  const result = useResource("sources", sources);
  const [version, setVersion] = useState(0);
  const data = result.data;
  return (
    <>
      <PageHeader title="Источники" subtitle="Время указано по часам устройства">
        <button
          onClick={() => {
            result.retry();
            setVersion((v) => v + 1);
          }}
        >
          <RefreshCw size={16} />
          Обновить
        </button>
      </PageHeader>
      {data ? (
        <>
          <p className="muted">{data.limitations.join(" ")}</p>
          <div className="panel tableBox">
            <table>
              <thead>
                <tr>
                  {["Площадка", "Статус", "Проверка", "Последний успех", "Найдено", "Принято"].map(
                    (t) => (
                      <th key={t}>{t}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => {
                  const check = item.runs[0];
                  return (
                    <tr key={item.type}>
                      <th scope="row">{platforms[item.type]}</th>
                      <td data-label="Статус">
                        {!item.enabled ? (
                          "Отключён"
                        ) : check ? (
                          <Status value={check.status} />
                        ) : (
                          "Нет проверок"
                        )}
                        {check?.errorCode && (
                          <div className="danger">{reason(check.errorCode)}</div>
                        )}
                      </td>
                      <td data-label="Проверка">{time(check?.finishedAt ?? null)}</td>
                      <td data-label="Последний успех">{time(item.lastSuccessfulAt)}</td>
                      <td data-label="Найдено">{check?.fetchedCount ?? "—"}</td>
                      <td data-label="Принято">{check?.acceptedCount ?? "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <State {...result} />
      )}
      <h2>История запусков</h2>
      <RunHistory key={version} />
    </>
  );
}
