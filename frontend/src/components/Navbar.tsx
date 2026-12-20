"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X, LogOut } from "lucide-react";
import { useState } from "react";
import { useLang } from "@/lib/i18n";
import { useAuth } from "@/lib/auth";

export default function Navbar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const { lang, setLang, t } = useLang();
  const { user, logout } = useAuth();

  const links = [
    { href: "/shelters", label: t.nav.shelters },
    { href: "/dispatch", label: t.nav.dispatch },
    { href: "/donate", label: t.nav.donate },
    { href: "/admin", label: t.nav.admin },
  ];

  const activeIdx = links.findIndex((l) => l.href === pathname);

  return (
    <header className="sticky top-0 z-40 px-3 sm:px-6 pt-3">
      <nav
        aria-label="Primary Navigation"
        className="goo-capsule max-w-5xl mx-auto rounded-full px-3 sm:px-5 py-2 flex items-center justify-between gap-2"
      >
        <Link href="/" className="flex items-center gap-2 shrink-0">
          <span className="w-8 h-8 rounded-full bg-gradient-to-br from-coral to-amber flex items-center justify-center text-white font-extrabold text-sm">
            को
          </span>
          <span className="font-display text-xl text-plum">{t.brand}</span>
        </Link>

        {/* Jellico-style Live Sliding Capsule Nav */}
        <div className="hidden md:flex relative items-center bg-lilac/90 rounded-full p-1">
          {activeIdx >= 0 && (
            <span
              aria-hidden="true"
              className="absolute top-1 bottom-1 w-[94px] rounded-full bg-white shadow-sm transition-transform duration-300 ease-out"
              style={{ transform: `translateX(${activeIdx * 94}px)` }}
            />
          )}
          {links.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative z-10 w-[94px] text-center py-1.5 rounded-full text-xs font-bold transition-colors ${
                  active ? "text-plum" : "text-plum-muted hover:text-plum"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {/* Live Sliding हिन्दी | EN Capsule Toggle */}
          <div
            role="radiogroup"
            aria-label="Language"
            className="relative inline-grid grid-cols-2 items-center bg-lilac rounded-full p-1 border border-white/80"
          >
            <span
              aria-hidden="true"
              className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full bg-plum shadow-sm transition-transform duration-300 ease-out"
              style={{
                transform: lang === "hi" ? "translateX(0%)" : "translateX(100%)",
              }}
            />
            <button
              type="button"
              role="radio"
              aria-checked={lang === "hi"}
              onClick={() => setLang("hi")}
              className={`relative z-10 px-2.5 py-1 text-[11px] font-extrabold rounded-full transition-colors ${
                lang === "hi" ? "text-white" : "text-plum-muted"
              }`}
            >
              हिन्दी
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={lang === "en"}
              onClick={() => setLang("en")}
              className={`relative z-10 px-2.5 py-1 text-[11px] font-extrabold rounded-full transition-colors ${
                lang === "en" ? "text-white" : "text-plum-muted"
              }`}
            >
              EN
            </button>
          </div>

          {user && (
            <button
              type="button"
              onClick={logout}
              title={`Signed in as ${user.name} (${user.role}) · Sign out`}
              className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-[11px] font-bold text-emerald-900 hover:bg-emerald-100 transition"
            >
              <span className="max-w-[78px] truncate">{user.name.split(" ")[0]}</span>
              <LogOut className="w-3 h-3" />
            </button>
          )}

          <Link
            href="/shelters"
            className="hidden sm:inline-flex clean-btn goo-plum rounded-full px-4 py-1.5 text-xs font-bold"
          >
            {t.nav.cta}
          </Link>

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? "Close menu" : "Open menu"}
            className="md:hidden p-2 rounded-full hover:bg-lilac text-plum"
          >
            {open ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </nav>

      {open && (
        <div className="md:hidden goo-capsule max-w-5xl mx-auto mt-2 rounded-3xl p-4 flex flex-col gap-2">
          {links.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className="px-4 py-2.5 rounded-2xl text-sm font-bold text-plum hover:bg-lilac"
            >
              {item.label}
            </Link>
          ))}
          <Link
            href="/privacy"
            onClick={() => setOpen(false)}
            className="px-4 py-2.5 rounded-2xl text-sm font-bold text-plum hover:bg-lilac"
          >
            Privacy &amp; Rights (DPDP / SUH)
          </Link>
        </div>
      )}
    </header>
  );
}
