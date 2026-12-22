"use client";

import Link from "next/link";
import { Bookmark, Clock, Star } from "lucide-react";
import type { MangaSummary } from "@/lib/providers/types";
import { formatRelativeTimeId, STATUS_LABELS_ID } from "@/lib/format";

interface MangaCardProps {
  manga: MangaSummary;
  bookmarked?: boolean;
  onToggleBookmark?: (manga: MangaSummary) => void;
}

export function MangaCard({
  manga,
  bookmarked = false,
  onToggleBookmark,
}: MangaCardProps) {
  const href = manga.readable
    ? `/manga/${encodeURIComponent(manga.id)}`
    : `/search?q=${encodeURIComponent(manga.title)}`;

  const hasId = manga.availableLanguages.includes("id");
  const hasEn = manga.availableLanguages.includes("en");

  return (
    <article className="manga-card group relative flex flex-col overflow-hidden rounded-xl">
      <Link href={href} className="relative block aspect-[2/3] w-full overflow-hidden bg-[var(--surface-2)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={manga.coverUrl}
          alt={`Sampul ${manga.title}`}
          loading="lazy"
          decoding="async"
          onError={(e) => {
            const img = e.currentTarget;
            if (!img.src.endsWith("/cover-placeholder.svg")) {
              img.src = "/cover-placeholder.svg";
            }
          }}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.04]"
        />

        {/* Subtle bottom scrim for cover badges */}
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 h-20"
          style={{
            background:
              "linear-gradient(to top, rgba(14,15,18,0.88) 0%, rgba(14,15,18,0) 100%)",
          }}
        />

        {/* Top-left Language Badges */}
        <div className="absolute left-2 top-2 flex items-center gap-1">
          {hasId && (
            <span
              className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-[#f3f1eb]"
              style={{ backgroundColor: "var(--accent)" }}
            >
              ID
            </span>
          )}
          {hasEn && (
            <span className="rounded bg-[#0e0f12]/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#f3f1eb] backdrop-blur-xs">
              EN
            </span>
          )}
          {!manga.readable && (
            <span className="rounded bg-[#0e0f12]/85 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#e4ab2e]">
              Katalog
            </span>
          )}
        </div>

        {/* Bottom-left Chapter or Rating */}
        <div className="absolute inset-x-2.5 bottom-2 flex items-center justify-between gap-2 text-[11px] font-medium text-[#f3f1eb]">
          {manga.latestChapterLabel ? (
            <span className="truncate font-mono font-semibold">
              {manga.latestChapterLabel}
            </span>
          ) : (
            <span className="truncate opacity-85">
              {STATUS_LABELS_ID[manga.status]}
            </span>
          )}

          {manga.rating != null && (
            <span className="inline-flex shrink-0 items-center gap-0.5 font-mono text-[#e4ab2e]">
              <Star className="h-3 w-3 fill-current" />
              {manga.rating.toFixed(1)}
            </span>
          )}
        </div>
      </Link>

      {/* Quick Bookmark Button */}
      {onToggleBookmark && manga.readable && (
        <button
          type="button"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            onToggleBookmark(manga);
          }}
          aria-label={
            bookmarked
              ? `Hapus ${manga.title} dari bookmark`
              : `Simpan ${manga.title} ke bookmark`
          }
          className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-lg bg-[#0e0f12]/75 text-[#f3f1eb] backdrop-blur-xs transition-colors hover:bg-[var(--accent)] cursor-pointer"
        >
          <Bookmark
            className="h-4 w-4"
            fill={bookmarked ? "currentColor" : "none"}
          />
        </button>
      )}

      {/* Title & Metadata */}
      <div className="flex flex-1 flex-col justify-between gap-1.5 p-3">
        <Link href={href}>
          <h3 className="line-clamp-2 text-[13.5px] font-semibold leading-snug tracking-tight transition-colors group-hover:text-[var(--accent)]">
            {manga.title}
          </h3>
        </Link>

        <div
          className="flex items-center justify-between gap-2 text-[11px]"
          style={{ color: "var(--text-muted)" }}
        >
          {manga.latestChapterAt ? (
            <span className="inline-flex items-center gap-1 truncate">
              <Clock className="h-3 w-3 shrink-0" />
              {formatRelativeTimeId(manga.latestChapterAt)}
            </span>
          ) : (
            <span className="truncate">
              {manga.tags
                .slice(0, 2)
                .map((t) => t.name)
                .join(" · ") || STATUS_LABELS_ID[manga.status]}
            </span>
          )}
          {manga.year && <span className="font-mono shrink-0">{manga.year}</span>}
        </div>
      </div>
    </article>
  );
}

export function MangaCardSkeleton() {
  return (
    <div
      className="flex flex-col overflow-hidden rounded-xl border"
      style={{
        backgroundColor: "var(--surface)",
        borderColor: "var(--border)",
      }}
    >
      <div className="skeleton aspect-[2/3] w-full" />
      <div className="space-y-2 p-3">
        <div className="skeleton h-4 w-5/6 rounded" />
        <div className="skeleton h-3 w-1/2 rounded" />
      </div>
    </div>
  );
}
