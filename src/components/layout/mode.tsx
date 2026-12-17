import { connection } from "next/server";
import { readConfig } from "@/server/config/env";

export async function Mode() {
  await connection();
  const { mode } = readConfig();
  return (
    <span className="rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-semibold tracking-wide text-blue-700">
      {mode.toUpperCase()}
    </span>
  );
}
