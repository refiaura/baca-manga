"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, BookOpenCheck, Flame, Sparkles } from "lucide-react";
import type {
  ApiEnvelope,
  MangaSummary,
  PaginatedResult,
} from "@/lib/providers/types";
import {
  getAllBookmarks,
  getAllHistory,
  type ReadingHistoryRecord,
  toggleBookmark,
} from "@/lib/storage/db";
import { usePreferencesStore } from "@/lib/storage/preferences";
import { MangaCard, MangaCardSkeleton } from "@/components/manga/MangaCard";
import { ErrorState, NoticeBanner } from "@/components/ui/StatusFeedback";
import { formatRelativeTimeId } from "@/lib/format";

import { useAuth } from "@/components/providers/AuthProvider";

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  const body = await res.json();
  if (!res.ok) {
    const err = new Error(body?.error?.message || "Gagal memuat data.") as Error & {
      requestId?: string;
    };
    err.requestId = body?.error?.requestId;
    throw err;
  }
  return body as T;
}

export function HomeClient() {
  const preferredLang = usePreferencesStore((s) => s.preferredLang);
  const setPreferredLang = usePreferencesStore((s) => s.setPreferredLang);
  const { user, signInWithGoogle } = useAuth();

  const [history, setHistory] = useState<ReadingHistoryRecord[]>([]);
  const [bookmarkIds, setBookmarkIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!user) return;
    let active = true;
    Promise.all([getAllHistory(user.uid), getAllBookmarks(user.uid)])
      .then(([hist, bms]) => {
        if (!active) return;
        setHistory(hist.slice(0, 6));
        setBookmarkIds(new Set(bms.map((b) => b.mangaId)));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  const visibleHistory = user ? history : [];
  const visibleBookmarkIds = user ? bookmarkIds : new Set<string>();

  const latestQuery = useQuery<ApiEnvelope<MangaSummary[]>>({
    queryKey: ["manga-latest", preferredLang],
    queryFn: () =>
      fetchJson(`/api/v1/manga?mode=latest&lang=${preferredLang}&limit=12`),
  });

  const popularQuery = useQuery<ApiEnvelope<PaginatedResult<MangaSummary>>>({
    queryKey: ["manga-popular", preferredLang],
    queryFn: () =>
      fetchJson(`/api/v1/manga?sort=popular&lang=${preferredLang}&limit=12`),
  });

  async function handleToggleBookmark(manga: MangaSummary) {
    const activeUser = user ?? (await signInWithGoogle());
    if (!activeUser) return;
    const saved = await toggleBookmark(
      {
        mangaId: manga.id,
        title: manga.title,
        coverUrl: manga.coverUrl,
        status: manga.status,
      },
      activeUser.uid
    );
    setBookmarkIds((prev) => {
      const next = new Set(prev);
      if (saved) next.add(manga.id);
      else next.delete(manga.id);
      return next;
    });
  }

  const noticeMessage =
    popularQuery.data?.meta.notice || latestQuery.data?.meta.notice;

  return (
    <div className="mx-auto max-w-7xl space-y-12 px-4 py-8 sm:px-6">
      {/* Compact Editorial Intro Header */}
      <section
        className="relative overflow-hidden rounded-2xl border p-6 sm:p-8"
        style={{
          backgroundColor: "var(--surface)",
          borderColor: "var(--border)",
        }}
      >
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl space-y-2.5">
            <p
              className="font-mono text-xs font-semibold uppercase tracking-widest"
              style={{ color: "var(--accent)" }}
            >
              Rak Baca Digital · MangaDex + AniList
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-4xl">
              Baca manga favorit tanpa iklan, cepat, dan hemat kuota.
            </h1>
            <p className="text-sm sm:text-base leading-relaxed" style={{ color: "var(--text-muted)" }}>
              Dilengkapi mode <strong>Data Saver</strong>, pembaca gulir vertikal
              &amp; halaman RTL/LTR, serta sinkronisasi bookmark &amp; riwayat baca
              lintas perangkat.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { value: "id", label: "Bahasa Indonesia" },
                { value: "en", label: "English" },
                { value: "all", label: "Semua Bahasa" },
              ] as const
            ).map((opt) => {
              const active = preferredLang === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setPreferredLang(opt.value)}
                  className="rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer"
                  style={{
                    backgroundColor: active ? "var(--accent)" : "var(--surface-2)",
                    borderColor: active ? "var(--accent)" : "var(--border)",
                    color: active ? "#f3f1eb" : "var(--text)",
                  }}
                >
                  {opt.label}
                </button>
              );
            })}
            <Link
              href="/search"
              className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold transition-colors hover:bg-[var(--surface-2)]"
              style={{ borderColor: "var(--border-strong)" }}
            >
              Jelajah Filter
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {noticeMessage && (
        <NoticeBanner
          message={noticeMessage}
          onRetry={() => {
            latestQuery.refetch();
            popularQuery.refetch();
          }}
        />
      )}

      {/* Continue Reading Strip */}
      {visibleHistory.length > 0 && (
        <section aria-labelledby="heading-continue-reading" className="space-y-4">
          <div className="flex items-center justify-between">
            <h2
              id="heading-continue-reading"
              className="flex items-center gap-2 text-lg font-bold tracking-tight"
            >
              <BookOpenCheck className="h-5 w-5" style={{ color: "var(--accent)" }} />
              Lanjut Baca
            </h2>
            <Link
              href="/library"
              className="inline-flex items-center gap-1 text-xs font-semibold hover:text-[var(--accent)]"
              style={{ color: "var(--text-muted)" }}
            >
              Lihat semua riwayat
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleHistory.map((item) => {
              const pct =
                item.totalPages > 0
                  ? Math.min(
                      100,
                      Math.round(((item.lastPageIndex + 1) / item.totalPages) * 100)
                    )
                  : 0;
              return (
                <Link
                  key={item.mangaId}
                  href={`/read/${encodeURIComponent(item.lastChapterId)}?page=${item.lastPageIndex}`}
                  className="manga-card flex items-center gap-3.5 rounded-xl p-3"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.coverUrl}
                    alt={item.title}
                    className="h-20 w-14 shrink-0 rounded-lg object-cover bg-[var(--surface-2)]"
                    onError={(e) => {
                      e.currentTarget.src = "/cover-placeholder.svg";
                    }}
                  />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <p className="truncate text-sm font-semibold">{item.title}</p>
                    <p
                      className="font-mono text-xs"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Ch. {item.lastChapterNumber || "?"} · Hal.{" "}
                      {item.lastPageIndex + 1}
                      {item.totalPages > 0 ? `/${item.totalPages}` : ""}
                    </p>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: "var(--accent)",
                        }}
                      />
                    </div>
                    <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                      {formatRelativeTimeId(new Date(item.updatedAt).toISOString())}
                    </p>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      {/* Latest Chapter Updates */}
      <section aria-labelledby="heading-latest" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2
            id="heading-latest"
            className="flex items-center gap-2 text-lg font-bold tracking-tight"
          >
            <Sparkles className="h-5 w-5" style={{ color: "var(--accent)" }} />
            Update Chapter Terbaru
          </h2>
          <Link
            href={`/search?sort=latest&lang=${preferredLang}`}
            className="inline-flex items-center gap-1 text-xs font-semibold hover:text-[var(--accent)]"
            style={{ color: "var(--text-muted)" }}
          >
            Selengkapnya
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {latestQuery.isLoading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {Array.from({ length: 12 }).map((_, i) => (
              <MangaCardSkeleton key={i} />
            ))}
          </div>
        ) : latestQuery.isError ? (
          <ErrorState
            message={latestQuery.error.message}
            requestId={(latestQuery.error as Error & { requestId?: string }).requestId}
            onRetry={() => latestQuery.refetch()}
          />
        ) : latestQuery.data && latestQuery.data.data.length > 0 ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {latestQuery.data.data.map((manga) => (
              <MangaCard
                key={manga.id}
                manga={manga}
                bookmarked={visibleBookmarkIds.has(manga.id)}
                onToggleBookmark={handleToggleBookmark}
              />
            ))}
          </div>
        ) : (
          <NoticeBanner
            tone="info"
            message="Belum ada update terbaru untuk filter bahasa ini. Coba ganti ke 'Semua Bahasa' atau 'English'."
          />
        )}
      </section>

      {/* Popular Now */}
      <section aria-labelledby="heading-popular" className="space-y-4">
        <div className="flex items-center justify-between">
          <h2
            id="heading-popular"
            className="flex items-center gap-2 text-lg font-bold tracking-tight"
          >
            <Flame className="h-5 w-5" style={{ color: "var(--accent)" }} />
            Populer Saat Ini
          </h2>
          <Link
            href={`/search?sort=popular&lang=${preferredLang}`}
            className="inline-flex items-center gap-1 text-xs font-semibold hover:text-[var(--accent)]"
            style={{ color: "var(--text-muted)" }}
          >
            Lihat semua
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {popularQuery.isLoading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {Array.from({ length: 12 }).map((_, i) => (
              <MangaCardSkeleton key={i} />
            ))}
          </div>
        ) : popularQuery.isError ? (
          <ErrorState
            message={popularQuery.error.message}
            requestId={(popularQuery.error as Error & { requestId?: string }).requestId}
            onRetry={() => popularQuery.refetch()}
          />
        ) : (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {(popularQuery.data?.data.items ?? []).map((manga) => (
              <MangaCard
                key={manga.id}
                manga={manga}
                bookmarked={visibleBookmarkIds.has(manga.id)}
                onToggleBookmark={handleToggleBookmark}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
