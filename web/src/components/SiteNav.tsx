"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/report", label: "Report" },
  { href: "/connect", label: "Connect" },
];

/** SMP mark: a detection box with one corner knocked out — the missing vessel. */
export function Mark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M3 9V3h6M15 3h6v6M21 15v6h-6" stroke="currentColor" strokeWidth="1.6" />
      <path d="M9 21H3v-6" stroke="var(--color-lost)" strokeWidth="1.6" strokeDasharray="2 2.4" />
      <rect x="10" y="10" width="4" height="4" fill="var(--color-signal)" />
    </svg>
  );
}

export function SiteNav() {
  const path = usePathname();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  const solid = scrolled || path !== "/";

  return (
    <header
      className={`no-print fixed inset-x-0 top-0 z-50 h-[var(--nav-h)] border-b transition-[background,border-color,backdrop-filter] duration-500 ${
        solid ? "border-line bg-ink-950/75 backdrop-blur-md" : "border-transparent"
      }`}
    >
      <nav className="mx-auto flex h-full max-w-[1480px] items-center justify-between px-5 md:px-8" aria-label="Main">
        <Link href="/" className="group flex items-center gap-3" aria-label="SMP — SafeModelProject, home">
          <Mark />
          <span className="title text-[15px] tracking-[0.04em]">SMP</span>
          <span className="label hidden translate-y-px sm:inline">SafeModelProject</span>
        </Link>
        <ul className="flex items-center gap-1 md:gap-2">
          {LINKS.map((l) => {
            const active = path?.startsWith(l.href);
            return (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={active ? "page" : undefined}
                  className={`mono relative px-2.5 py-2 text-[11px] uppercase tracking-[0.12em] transition-colors md:px-3.5 ${
                    active ? "text-fg" : "text-fg-mute hover:text-fg"
                  }`}
                >
                  {l.label}
                  <span
                    className={`absolute inset-x-2.5 -bottom-px h-px origin-left bg-signal transition-transform duration-500 ease-[var(--ease-out-expo)] md:inset-x-3.5 ${
                      active ? "scale-x-100" : "scale-x-0"
                    }`}
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </header>
  );
}
