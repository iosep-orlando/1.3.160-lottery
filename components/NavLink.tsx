"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export default function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const path = usePathname();
  const active = href === "/" ? path === "/" || path.startsWith("/loterias") : path.startsWith(href);
  return (
    <Link href={href} aria-current={active ? "page" : undefined} className={`rounded-md px-3 py-1.5 ${active ? "bg-hoja text-tinta" : "text-muted hover:text-tinta"}`}>
      {children}
    </Link>
  );
}
