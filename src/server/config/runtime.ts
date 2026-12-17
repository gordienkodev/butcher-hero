import { z } from "zod";
import { databaseMode } from "./database";
const liveSchema = z.object({
  OPENROUTER_API_KEY: z.string().trim().min(1),
  OPENROUTER_MODEL: z.string().trim().min(1).max(200),
  OPENROUTER_URL: z
    .string()
    .regex(/^https:\/\/openrouter\.ai\/api\/v1\/chat\/completions\/?$/)
    .default("https://openrouter.ai/api/v1/chat/completions"),
  OPENROUTER_DAILY_REQUESTS: z.coerce.number().int().min(1).max(10000).default(20),
  OPENROUTER_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(30000),
  OPENROUTER_RETRIES: z.coerce.number().int().min(0).max(2).default(1),
  OPENROUTER_MAX_TOKENS: z.coerce.number().int().min(256).max(16384).default(4096),
});
export type RouterConfig = z.infer<typeof liveSchema>;

export function readConfig(env: Record<string, string | undefined> = process.env) {
  const mode = databaseMode.safeParse(env.APP_MODE);
  if (!mode.success) throw new Error("APP_MODE должен быть demo или live.");
  if (mode.data === "demo") return { mode: mode.data };
  const credentials = liveSchema.safeParse(env);
  if (!credentials.success) {
    const fields = credentials.error.issues.map((issue) => issue.path[0]);
    throw new Error(`Для live заполните ${fields.join(", ")}.`);
  }
  return { mode: mode.data, openRouter: credentials.data };
}
