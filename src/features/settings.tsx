"use client";
import { useState, type FormEvent } from "react";
import { Plus, Trash2, Save } from "lucide-react";
import { PageHeader, State } from "@/components/layout/section";
import { platforms, settings, type Settings, type Rule } from "./contracts";
import { request, useResource } from "./request";

function enabled(data: Settings) {
  return data.exclusions.filter((rule) => rule.enabled);
}
function Editor({ initial }: { initial: Settings }) {
  const [rules, setRules] = useState(() => enabled(initial));
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  function update(index: number, change: Partial<Rule>) {
    setRules(rules.map((r, i) => (i === index ? { ...r, ...change } : r)));
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const queries = String(form.get("queries"))
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!queries.length || queries.length > 20 || queries.some((q) => q.length > 400)) {
      setFeedback("Укажите от 1 до 20 запросов длиной до 400 символов каждый.");
      return;
    }
    setBusy(true);
    setFeedback("");
    try {
      const result = await request("settings", settings, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          timezone: String(form.get("timezone")).trim(),
          dailyTime: form.get("dailyTime"),
          searchQueries: queries,
          exclusions: rules,
        }),
      });
      setRules(enabled(result));
      setFeedback("Настройки сохранены");
    } catch {
      setFeedback("Сохранение не подтверждено. Проверьте часовой пояс, исключения и соединение.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={save} onChange={() => setFeedback("")}>
      <fieldset className="stack" disabled={busy}>
        <section className="panel stack">
          <h2>Ежедневный сбор</h2>
          <div className="row">
            <label>
              Время
              <input required type="time" name="dailyTime" defaultValue={initial.dailyTime} />
            </label>
            <label>
              Часовой пояс IANA
              <input
                required
                name="timezone"
                defaultValue={initial.timezone}
                placeholder="Europe/Moscow"
              />
            </label>
          </div>
          <p className="muted">
            Расписание применяется автоматически, пока запущен обработчик pnpm scheduler или pnpm
            demo.
          </p>
        </section>
        <section className="panel stack">
          <label>
            Поисковые запросы
            <textarea
              required
              rows={5}
              name="queries"
              defaultValue={initial.searchQueries.join("\n")}
            />
          </label>
          <p className="muted">По одному запросу на строку. До 20 запросов по 400 символов.</p>
        </section>
        <section className="panel stack">
          <h2>Исключения</h2>
          <p className="muted">
            Аккаунты и ID проверяются на выбранной площадке. Домены и их поддомены исключаются на
            всех площадках.
          </p>
          {rules.map((r, i) => (
            <fieldset key={i} className="rule">
              <legend>Правило {i + 1}</legend>
              <label>
                Тип
                <select
                  value={r.type}
                  onChange={(e) =>
                    update(i, {
                      type: settings.shape.exclusions.element.shape.type.parse(e.target.value),
                    })
                  }
                >
                  <option value="account">Аккаунт</option>
                  <option value="domain">Домен</option>
                  <option value="id">ID автора</option>
                </select>
              </label>
              <label>
                Площадка
                <select
                  disabled={r.type === "domain"}
                  value={r.type === "domain" ? "" : r.platform}
                  onChange={(e) =>
                    update(i, {
                      platform: settings.shape.exclusions.element.shape.platform.parse(
                        e.target.value,
                      ),
                    })
                  }
                >
                  {r.type === "domain" && <option value="">Все</option>}
                  {Object.entries(platforms).map(([v, name]) => (
                    <option key={v} value={v}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Значение
                <input
                  required
                  maxLength={512}
                  value={r.normalizedAccountOrDomain}
                  onChange={(e) => update(i, { normalizedAccountOrDomain: e.target.value })}
                />
              </label>
              <label>
                Причина
                <input
                  required
                  value={r.reason}
                  onChange={(e) => update(i, { reason: e.target.value })}
                />
              </label>
              <button
                type="button"
                aria-label={"Удалить правило " + (i + 1)}
                onClick={() => {
                  setRules(rules.filter((_, k) => k !== i));
                  setFeedback("");
                }}
              >
                <Trash2 size={17} />
              </button>
            </fieldset>
          ))}
          <button
            type="button"
            disabled={rules.length >= 200}
            onClick={() => {
              setRules([
                ...rules,
                {
                  type: "account",
                  platform: "twitter",
                  normalizedAccountOrDomain: "",
                  reason: "",
                  enabled: true,
                },
              ]);
              setFeedback("");
            }}
          >
            <Plus size={16} />
            Добавить исключение
          </button>
        </section>
        <div className="row">
          <button className="primary">
            <Save size={16} />
            {busy ? "Сохранение…" : "Сохранить настройки"}
          </button>
          <span role="status">{feedback}</span>
        </div>
      </fieldset>
    </form>
  );
}
export function SettingsForm() {
  const result = useResource("settings", settings);
  return (
    <>
      <PageHeader title="Настройки" />
      {result.data ? <Editor initial={result.data} /> : <State {...result} />}
    </>
  );
}
