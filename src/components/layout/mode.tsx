import { connection } from "next/server";
import { readConfig } from "@/server/config/env";
export async function Mode() {
  await connection();
  const { mode } = readConfig();
  return (
    <div className="row muted">
      <span className="badge">{mode.toUpperCase()}</span>
      {mode === "demo" ? "Синтетические данные" : "Реальные источники"}
    </div>
  );
}
