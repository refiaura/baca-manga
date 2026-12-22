"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Activity, ExternalLink } from "lucide-react";

interface HealthResponse {
  status: "OK" | "DEGRADED";
  providers?: {
    mangadex?: { circuit?: { state?: string } };
  };
}

export function Footer() {
  const pathname = usePathname();
  const { data: health } = useQuery<HealthResponse>({
    queryKey: ["bff-health"],
    queryFn: async () => {
      const res = await fetch("/api/v1/health");
      if (!res.ok) throw new Error("health check failed");
      return res.json();
    },
    staleTime: 60_000,
    retry: false,
    enabled: !pathname?.startsWith("/read/"),
  });

  if (pathname?.startsWith("/read/")) {
    return null;
  }

  const isHealthy = !health || health.status === "OK";

  return (
    <footer
      className="mt-16 border-t"
      style={{
        backgroundColor: "var(--surface)",
        borderColor: "var(--border)",
      }}
    >
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between">
        <div className="space-y-2 max-w-xl">
          <div className="flex items-center gap-2.5">
            <span
              className="inline-flex h-7 w-7 items-center justify-center rounded-md font-mono text-xs font-bold text-[#f3f1eb]"
              style={{ backgroundColor: "var(--accent)" }}
            >
              BM
            </span>
            <span className="font-bold tracking-tight">Baca Manga</span>
            <span
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium"
              style={{
                borderColor: "var(--border)",
                color: isHealthy ? "var(--emerald)" : "var(--gold)",
              }}
            >
              <Activity className="h-3 w-3" />
              {isHealthy ? "API Terhubung" : "Mode Fallback"}
            </span>
          </div>
          <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
            Proyek non-komersial dan bebas iklan. Seluruh katalog chapter dan gambar
            disajikan melalui{" "}
            <a
              href="https://mangadex.org"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-[var(--text)]"
            >
              MangaDex
            </a>{" "}
            dengan kredit penuh kepada kreator asli dan grup scanlation terkait.
            Metadata tambahan didukung oleh{" "}
            <a
              href="https://anilist.co"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-[var(--text)]"
            >
              AniList
            </a>{" "}
            &amp;{" "}
            <a
              href="https://jikan.moe"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-[var(--text)]"
            >
              Jikan (MAL)
            </a>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-medium" style={{ color: "var(--text-muted)" }}>
          <Link href="/" className="hover:text-[var(--text)]">
            Beranda
          </Link>
          <Link href="/search" className="hover:text-[var(--text)]">
            Jelajah
          </Link>
          <Link href="/library" className="hover:text-[var(--text)]">
            Library &amp; Backup
          </Link>
          <a
            href="https://github.com/refiaura/baca-manga"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 hover:text-[var(--text)]"
          >
            GitHub
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>
      </div>
    </footer>
  );
}
