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
    <nav aria-label="Основное меню">
      {sections.map(({ href, title, Icon }) => (
        <Link
          key={href}
          href={href}
          aria-current={path === href || path.startsWith(href + "/") ? "page" : undefined}
        >
          <Icon size={19} aria-hidden />
          {title}
        </Link>
      ))}
    </nav>
  );
}
