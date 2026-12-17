import { Suspense } from "react";
import { Issue } from "@/features/archive";
export const metadata = { title: "Выпуск" };
export default function Page() {
  return (
    <Suspense fallback={<p>Загрузка выпуска…</p>}>
      <Issue />
    </Suspense>
  );
}
