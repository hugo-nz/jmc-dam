"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "./ui";

export function NavLinks({ links }: { links: { href: string; label: string }[] }) {
  const path = usePathname();
  return (
    <nav className="flex gap-1 text-sm">
      {links.map((l) => {
        const active = l.href === "/" ? path === "/" || path.startsWith("/assets") : path.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            className={cx("rounded-md px-3 py-1.5", active ? "bg-neutral-900 text-white" : "text-neutral-600 hover:bg-neutral-100")}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}
