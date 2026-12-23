"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BookOpen,
  Compass,
  ExternalLink,
  Library,
  LogIn,
  LogOut,
  Moon,
  Search,
  Sun,
  X,
} from "lucide-react";
import {
  PreferredLang,
  usePreferencesStore,
} from "@/lib/storage/preferences";
import { useAuth } from "@/components/providers/AuthProvider";

const LANG_OPTIONS: { value: PreferredLang; label: string }[] = [
  { value: "id", label: "ID" },
  { value: "en", label: "EN" },
  { value: "all", label: "Semua" },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const theme = usePreferencesStore((s) => s.theme);
  const toggleTheme = usePreferencesStore((s) => s.toggleTheme);
  const preferredLang = usePreferencesStore((s) => s.preferredLang);
  const setPreferredLang = usePreferencesStore((s) => s.setPreferredLang);
  const { user, authReady, authError, standaloneUrl, signInWithGoogle, signOut, clearAuthError } =
    useAuth();

  // Hide global navbar inside immersive Manga Reader
  if (pathname?.startsWith("/read/")) {
    return null;
  }

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    if (trimmed) {
      router.push(`/search?q=${encodeURIComponent(trimmed)}`);
    } else {
      router.push("/search");
    }
  }

  const navLinks = [
    { href: "/", label: "Beranda", icon: BookOpen },
    { href: "/search", label: "Jelajah", icon: Compass },
    { href: "/library", label: "Library", icon: Library },
  ];

  return (
    <header
      className="sticky top-0 z-40 border-b backdrop-blur-md"
      style={{
        backgroundColor:
          "color-mix(in srgb, var(--bg) 86%, transparent)",
        borderColor: "var(--border)",
      }}
    >
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
        {/* Brand Monogram */}
        <Link
          href="/"
          id="nav-brand-logo"
          className="flex shrink-0 items-center gap-2.5 group"
        >
          <span
            className="flex h-9 w-9 items-center justify-center rounded-lg font-mono text-sm font-bold text-[#f3f1eb] transition-transform duration-200 group-hover:scale-105"
            style={{ backgroundColor: "var(--accent)" }}
            aria-hidden="true"
          >
            BM
          </span>
          <div className="hidden sm:flex flex-col leading-none">
            <span className="text-[15px] font-bold tracking-tight">
              Baca Manga
            </span>
            <span
              className="text-[11px] font-medium"
              style={{ color: "var(--text-muted)" }}
            >
              Gratis &amp; Bebas Iklan
            </span>
          </div>
        </Link>

        {/* Primary Navigation */}
        <nav
          aria-label="Navigasi utama"
          className="hidden md:flex items-center gap-1 ml-2"
        >
          {navLinks.map(({ href, label, icon: Icon }) => {
            const active =
              href === "/" ? pathname === "/" : pathname?.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors"
                style={{
                  backgroundColor: active ? "var(--surface-2)" : "transparent",
                  color: active ? "var(--text)" : "var(--text-muted)",
                }}
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            );
          })}
        </nav>

        {/* Quick Search Bar */}
        <form
          onSubmit={handleSearchSubmit}
          className="relative flex-1 max-w-md ml-auto"
          role="search"
        >
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
            style={{ color: "var(--text-muted)" }}
          />
          <input
            id="navbar-search-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cari judul manga..."
            aria-label="Cari judul manga"
            className="h-10 w-full rounded-lg border pl-9 pr-3 text-sm outline-none transition-colors focus:border-[var(--accent)]"
            style={{
              backgroundColor: "var(--surface)",
              borderColor: "var(--border)",
              color: "var(--text)",
            }}
          />
        </form>

        {/* Language Quick Switcher */}
        <div
          className="hidden lg:flex items-center rounded-lg border p-0.5"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border)",
          }}
          role="group"
          aria-label="Bahasa terjemahan default"
        >
          {LANG_OPTIONS.map((opt) => {
            const selected = preferredLang === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPreferredLang(opt.value)}
                className="rounded-md px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer"
                style={{
                  backgroundColor: selected ? "var(--accent)" : "transparent",
                  color: selected ? "#f3f1eb" : "var(--text-muted)",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Google Sign-In / Account Control */}
        {authReady && (
          user ? (
            <div className="flex shrink-0 items-center gap-1.5">
              {user.photoURL ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.photoURL}
                  alt={user.displayName || "Profil pengguna"}
                  referrerPolicy="no-referrer"
                  className="h-8 w-8 rounded-full border object-cover"
                  style={{ borderColor: "var(--border-strong)" }}
                />
              ) : (
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold text-[#f3f1eb]"
                  style={{ backgroundColor: "var(--accent)" }}
                >
                  {(user.displayName || user.email || "U")[0].toUpperCase()}
                </span>
              )}
              <button
                id="btn-sign-out"
                type="button"
                onClick={() => signOut()}
                aria-label="Keluar akun"
                title="Keluar akun"
                className="flex h-9 w-9 items-center justify-center rounded-lg border transition-colors hover:bg-[var(--surface-2)] cursor-pointer"
                style={{
                  backgroundColor: "var(--surface)",
                  borderColor: "var(--border)",
                  color: "var(--text-muted)",
                }}
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              id="btn-sign-in"
              type="button"
              onClick={() => signInWithGoogle()}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors hover:bg-[var(--surface-2)] cursor-pointer"
              style={{
                backgroundColor: "var(--surface)",
                borderColor: "var(--border-strong)",
                color: "var(--text)",
              }}
            >
              <LogIn className="h-3.5 w-3.5" style={{ color: "var(--accent)" }} />
              <span className="hidden sm:inline">Masuk Google</span>
            </button>
          )
        )}

        {/* Theme Toggle */}
        <button
          id="theme-toggle-btn"
          type="button"
          onClick={toggleTheme}
          aria-label={
            theme === "dark" ? "Aktifkan mode terang" : "Aktifkan mode gelap"
          }
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border transition-colors cursor-pointer hover:bg-[var(--surface-2)]"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border)",
            color: "var(--text)",
          }}
        >
          {theme === "dark" ? (
            <Sun className="h-4 w-4" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </button>
      </div>

      {/* Inline Auth Notice / Embedded Iframe Fallback */}
      {authError && (
        <div
          role="alert"
          className="border-t px-4 py-2 text-xs"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border)",
          }}
        >
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
            <span>{authError}</span>
            <div className="flex items-center gap-2">
              {standaloneUrl && (
                <a
                  href={standaloneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold text-[#f3f1eb]"
                  style={{ backgroundColor: "var(--accent)" }}
                >
                  Open in Browser to Sign In
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
              <button
                type="button"
                onClick={clearAuthError}
                aria-label="Tutup pesan"
                className="rounded p-1 hover:bg-[var(--surface-2)] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom-Compact Nav Bar */}
      <div
        className="flex md:hidden items-center justify-between border-t px-4 py-1.5"
        style={{ borderColor: "var(--border)" }}
      >
        <div className="flex items-center gap-1">
          {navLinks.map(({ href, label, icon: Icon }) => {
            const active =
              href === "/" ? pathname === "/" : pathname?.startsWith(href);
            return (
              <Link
                key={href}
                href={href}
                className="flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium"
                style={{
                  backgroundColor: active ? "var(--surface-2)" : "transparent",
                  color: active ? "var(--text)" : "var(--text-muted)",
                }}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </Link>
            );
          })}
        </div>

        <div className="flex items-center gap-1">
          {LANG_OPTIONS.map((opt) => {
            const selected = preferredLang === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => setPreferredLang(opt.value)}
                className="rounded px-2 py-1 text-[11px] font-semibold cursor-pointer"
                style={{
                  backgroundColor: selected
                    ? "var(--accent)"
                    : "var(--surface)",
                  color: selected ? "#f3f1eb" : "var(--text-muted)",
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
