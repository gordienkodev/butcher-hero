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
      <body className="md:grid md:min-h-screen md:grid-cols-[232px_1fr]">
        <aside className="border-b border-slate-200 bg-white p-2 md:border-r md:border-b-0 md:p-4">
          <div className="flex items-center gap-2 px-2 py-3 md:mb-6">
            <span className="rounded-lg bg-blue-600 p-2 text-white">
              <Layers size={20} aria-hidden />
            </span>
            <span className="text-lg font-bold tracking-tight">Butcher Intel</span>
          </div>
          <Navigation />
        </aside>
        <main className="mx-auto w-full max-w-7xl px-4 py-8 md:p-10">
          <div className="mb-6 flex h-6 items-center justify-between text-sm font-medium text-slate-600">
            Butcher Hero
            <Suspense fallback={null}>
              <Mode />
            </Suspense>
          </div>
          {children}
        </main>
      </body>
    </html>
  );
}
