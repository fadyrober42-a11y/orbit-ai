"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/dashboard", label: "Overview" },
  { href: "/deadline-rescue", label: "Deadline Rescue" },
  { href: "/assistant", label: "AI Assistant" },
  { href: "/automations", label: "Automations" },
  { href: "/integrations", label: "Integrations" },
  { href: "/pricing", label: "Plans & pricing" },
];

export function Navigation() {
  const pathname = usePathname();
  return (
    <nav aria-label="Main">
      {links.map(({ href, label }) => (
        <Link key={href} href={href} aria-current={pathname === href ? "page" : undefined}>{label}</Link>
      ))}
    </nav>
  );
}
