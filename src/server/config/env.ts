import "server-only";
import { z } from "zod";

const modeSchema = z.enum(["demo", "live"]).default("demo");
const liveSchema = z.object({
  OPENROUTER_API_KEY: z.string().trim().min(1),
  OPENROUTER_MODEL: z.string().trim().min(1),
});

export function readConfig(env: Record<string, string | undefined> = process.env) {
  const mode = modeSchema.safeParse(env.APP_MODE);
  if (!mode.success) throw new Error("APP_MODE должен быть demo или live.");
  if (mode.data === "demo") return { mode: mode.data };
  const credentials = liveSchema.safeParse(env);
  if (!credentials.success) {
    const fields = credentials.error.issues.map((issue) => issue.path[0]);
    throw new Error(`Для live заполните ${fields.join(", ")}.`);
  }
  return { mode: mode.data, openRouter: credentials.data };
}
