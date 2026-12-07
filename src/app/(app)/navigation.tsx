"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/assistant", label: "Ask Orbit" },
  { href: "/dashboard", label: "My day" },
  { href: "/automations", label: "Automations" },
  { href: "/integrations", label: "Integrations" },
  { href: "/data", label: "Your data" },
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
