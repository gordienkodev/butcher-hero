"use client";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { ArrowLeft, ChevronRight, CalendarDays } from "lucide-react";
import { PageHeader, day, EmptyState, Pages, State, Status } from "@/components/layout/section";
import { archive, digest } from "./contracts";
import { Feed } from "./digest/feed";
import { useResource } from "./request";

export function Issue() {
  const { id } = useParams<{ id: string }>();
  const result = useResource("digests/" + encodeURIComponent(id), digest);
  const issue = result.data;
  return (
    <>
      <Link className="row" href="/archive">
        <ArrowLeft size={17} />
        Все выпуски
      </Link>
      {issue ? (
        <>
          <PageHeader title={day(issue.dateKey)} subtitle={<Status value={issue.status} />} />
          <Feed issue={issue} />
        </>
      ) : (
        <State {...result} />
      )}
    </>
  );
}
export function Archive() {
  const [page, setPage] = useState(1);
  const [date, setDate] = useState("");
  const result = useResource("digests?page=" + page + (date ? "&date=" + date : ""), archive);
  const list = result.data;
  return (
    <>
      <PageHeader title="Архив" subtitle="Выпуски по дате сбора">
        <label>
          Дата выпуска
          <input
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setPage(1);
            }}
          />
        </label>
      </PageHeader>
      {list ? (
        <>
          {!list.items.length ? (
            <EmptyState>
              {date ? "За эту дату выпуска нет." : "Выпусков пока нет."}
              {date && <button onClick={() => setDate("")}>Все даты</button>}
            </EmptyState>
          ) : (
            <div className="panel list">
              {list.items.map((item) => (
                <Link className="spread" key={item.id} href={"/archive/" + item.id}>
                  <strong className="row">
                    <CalendarDays size={18} />
                    {day(item.dateKey)}
                  </strong>
                  <span className="row">
                    <Status value={item.status} />
                    Тем · {item._count.topics}
                    <ChevronRight size={17} />
                  </span>
                </Link>
              ))}
            </div>
          )}
          <Pages {...list} onPage={setPage} />
        </>
      ) : (
        <State {...result} />
      )}
    </>
  );
}
