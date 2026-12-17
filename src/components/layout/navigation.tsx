"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Archive, Newspaper, Radio, Settings } from "lucide-react";

const sections = [
  { href: "/", title: "Дайджест", Icon: Newspaper },
  { href: "/archive", title: "Архив", Icon: Archive },
  { href: "/sources", title: "Источники", Icon: Radio },
  { href: "/settings", title: "Настройки", Icon: Settings },
];

export function Navigation() {
  const path = usePathname();
  return (
    <nav aria-label="Основное меню" className="grid grid-cols-4 gap-1 md:grid-cols-1">
      {sections.map(({ href, title, Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={path === href ? "page" : undefined}
          className="flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-medium text-slate-600 hover:bg-slate-50 aria-[current=page]:bg-blue-50 aria-[current=page]:text-blue-700 md:flex-row md:justify-start md:gap-3 md:px-3 md:text-sm"
        >
          <Icon size={19} aria-hidden />
          {title}
        </Link>
      ))}
    </nav>
  );
}
