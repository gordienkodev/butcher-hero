import type { Metadata } from "next";
import Link from "next/link";
import { Axe } from "lucide-react";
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
        <header className="top">
          <Link className="brand row" href="/">
            <Axe size={30} aria-hidden />
            <span>
              Butcher <em>Intel</em>
            </span>
          </Link>
          <Suspense fallback={null}>
            <Navigation />
          </Suspense>
          <Suspense fallback={<span className="muted">Определяем режим…</span>}>
            <Mode />
          </Suspense>
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
