import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import Home from "../src/app/page";
import { readConfig } from "../src/server/config/env";

vi.mock("server-only", () => ({}));

test("оболочка запускается без ключей и не заявляет об успешной проверке", () => {
  expect(readConfig({})).toEqual({ mode: "demo" });
  const html = renderToStaticMarkup(<Home />);
  expect(html).toContain("Дайджест");
  expect(html).toContain("Загрузка данных");
  expect(html).not.toContain("Новых публикаций нет");
});

test("demo не включает переданные ключи", () => {
  expect(readConfig({ APP_MODE: "demo", OPENROUTER_API_KEY: "test-value" })).toEqual({
    mode: "demo",
  });
});

test("ошибки содержат только имена полей и фиксированный текст", () => {
  expect(() => readConfig({ APP_MODE: "test-value" })).toThrow(
    /^APP_MODE должен быть demo или live\.$/,
  );
  expect(() => readConfig({ APP_MODE: "live", OPENROUTER_API_KEY: "test-value" })).toThrow(
    /^Для live заполните OPENROUTER_MODEL\.$/,
  );
  expect(() =>
    readConfig({ APP_MODE: "live", OPENROUTER_API_KEY: " ", OPENROUTER_MODEL: "model" }),
  ).toThrow(/OPENROUTER_API_KEY/);
});

test("live принимает заполненные параметры", () => {
  expect(
    readConfig({ APP_MODE: "live", OPENROUTER_API_KEY: "test-value", OPENROUTER_MODEL: "model" })
      .mode,
  ).toBe("live");
});
