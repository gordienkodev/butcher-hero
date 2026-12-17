"use client";
import { useEffect, useState } from "react";
import { z } from "zod";
import Link from "next/link";
import { CalendarDays, RefreshCw } from "lucide-react";
import {
  Coverage,
  day,
  EmptyState,
  PageHeader,
  reason,
  State,
  Status,
  time,
} from "@/components/layout/section";
import { digest, history, ticket, type Digest, type Run } from "../contracts";
import { request } from "../request";
import { Feed } from "./feed";

const latest = z.union([
  digest,
  z.object({ error: z.object({ code: z.literal("DIGEST_NOT_FOUND") }) }),
]);
const stages: Record<string, string> = {
  queued: "Ожидание обработчика. Для сбора нужен запущенный pnpm scheduler или pnpm demo.",
  collect: "Проверяем источники",
  filter: "Отбираем публикации",
  analyze: "Анализируем материалы",
  publish: "Формируем выпуск",
};
function active(run?: Run) {
  return run?.status === "running" || run?.status === "queued";
}
function Progress({ run }: { run: Run }) {
  return (
    <div className="panel compact stack" role="status">
      <div className="spread">
        <div className="row">
          <Status value={run.status} />
          Проверка · {time(run.endedAt ?? run.requestedAt)}
        </div>
        <Link href="/sources">История запусков →</Link>
      </div>
      {active(run) && <p>{stages[run.stage]}</p>}
      {run.status === "empty" && <p>Новых публикаций нет.</p>}
      {run.errorCode && (
        <p className="danger">
          {run.stage === "analyze" && "Анализ ИИ · "}
          {reason(run.errorCode)}
        </p>
      )}
      <Coverage sources={run.sources} />
    </div>
  );
}
export function DigestResult({ issue, run }: { issue?: Digest; run?: Run }) {
  return (
    <>
      {run && run.id !== issue?.runId && (
        <>
          <Progress run={run} />
          {issue && (
            <p className="muted">Ниже показан сохранённый выпуск от {day(issue.dateKey)}.</p>
          )}
        </>
      )}
      {issue ? (
        <Feed issue={issue} />
      ) : (
        <EmptyState>
          {run
            ? "Выпуск пока не сформирован."
            : "Сбор публикаций не запускался. Запустите первый сбор."}
        </EmptyState>
      )}
    </>
  );
}
export function Dashboard() {
  const [snapshot, setSnapshot] = useState<{ issue?: Digest; run?: Run }>();
  const [version, refresh] = useState(0);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const { issue, run } = snapshot ?? {};
  useEffect(() => {
    let current = true;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const result = await request("digests/latest", latest, {}, [404]);
        const issue = "topics" in result ? result : undefined;
        const run = issue?.latestRun ?? (await request("runs?limit=1", history)).items[0];
        if (!current) return;
        setSnapshot({ issue, run });
        setError("");
        setSending(false);
        if (active(run)) timer = setTimeout(load, 2000);
      } catch {
        if (current) {
          setSending(false);
          setError("Не удалось обновить выпуск и статус сбора.");
        }
      }
    }
    void load();
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [version]);
  async function collect() {
    setSending(true);
    try {
      await request("collect", ticket, { method: "POST" }, [409]);
      refresh((v) => v + 1);
    } catch {
      setSending(false);
      setError("Не удалось подтвердить запуск. Проверьте статус сбора.");
    }
  }
  function retry() {
    setError("");
    refresh((v) => v + 1);
  }
  const busy = sending || active(run);
  return (
    <>
      <PageHeader
        title="Дайджест"
        subtitle={
          issue && (
            <>
              <CalendarDays size={16} />
              {day(issue.dateKey)}
              <Status value={issue.status} />
            </>
          )
        }
      >
        <button className="primary" onClick={collect} disabled={busy || !snapshot || !!error}>
          <RefreshCw size={17} className={busy ? "animate-spin" : ""} />
          {busy ? "Идёт сбор…" : "Собрать сейчас"}
        </button>
      </PageHeader>
      {!snapshot ? (
        <State error={!!error} retry={retry} />
      ) : (
        <>
          {error && (
            <div role="alert" className="row danger">
              {error}
              <button onClick={retry}>Обновить</button>
            </div>
          )}
          <DigestResult issue={issue} run={run} />
        </>
      )}
    </>
  );
}
