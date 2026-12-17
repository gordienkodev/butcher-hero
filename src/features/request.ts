import { useEffect, useState } from "react";
import { z } from "zod";

export async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  options: RequestInit = {},
  allowed: number[] = [],
) {
  const response = await fetch("/api/" + path, {
    cache: "no-store",
    ...options,
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok && !allowed.includes(response.status))
    throw new Error(
      response.status === 400
        ? "Проверьте значения полей и формат данных."
        : "Сервер не ответил на запрос.",
    );
  return schema.parse(await response.json());
}

export function useResource<T>(path: string, schema: z.ZodType<T>) {
  const [result, setResult] = useState<{ path: string; data?: T; error?: boolean }>();
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let current = true;
    request(path, schema)
      .then((data) => {
        if (current) setResult({ path, data });
      })
      .catch(() => {
        if (current) setResult({ path, error: true });
      });
    return () => {
      current = false;
    };
  }, [path, schema, version]);
  return { ...(result?.path === path ? result : {}), retry: () => setVersion((v) => v + 1) };
}
