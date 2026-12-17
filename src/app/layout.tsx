import type { Metadata } from "next";
import { Layers } from "lucide-react";
import { Suspense } from "react";
import { Navigation } from "@/components/layout/navigation";
import { Mode } from "@/components/layout/mode";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Дайджест · Butcher Intel", template: "%s · Butcher Intel" },
};
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ru">
      <body>
        <aside>
          <div className="brand row">
            <span className="symbol">
              <Layers size={21} />
            </span>
            Butcher Intel
          </div>
          <Suspense fallback={null}>
            <Navigation />
          </Suspense>
        </aside>
        <main>
          <div className="spread context">
            <strong>Butcher Hero</strong>
            <Suspense fallback={<span className="muted">Определяем режим…</span>}>
              <Mode />
            </Suspense>
          </div>
          {children}
        </main>
      </body>
    </html>
  );
}
