"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownUp,
  Bookmark,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Star,
  Users,
} from "lucide-react";
import type {
  ApiEnvelope,
  ChapterItem,
  MangaDetail,
  PaginatedResult,
} from "@/lib/providers/types";
import {
  getMangaHistory,
  getReadChapterIds,
  isBookmarked,
  type ReadingHistoryRecord,
  toggleBookmark,
} from "@/lib/storage/db";
import {
  PreferredLang,
  usePreferencesStore,
} from "@/lib/storage/preferences";
import {
  formatNumberCompact,
  formatRelativeTimeId,
  STATUS_LABELS_ID,
} from "@/lib/format";
import { ErrorState, NoticeBanner } from "@/components/ui/StatusFeedback";
import { useAuth } from "@/components/providers/AuthProvider";

const CHAPTER_PAGE_SIZE = 100;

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

export function MangaDetailClient({ mangaId }: { mangaId: string }) {
  const preferredLang = usePreferencesStore((s) => s.preferredLang);
  const { user, signInWithGoogle } = useAuth();
  const [chapterLang, setChapterLang] = useState<PreferredLang>(preferredLang);
  const [order, setOrder] = useState<"desc" | "asc">("desc");
  const [chapterPage, setChapterPage] = useState(0);
  const [expandDesc, setExpandDesc] = useState(false);

  const [bookmarked, setBookmarked] = useState(false);
  const [historyItem, setHistoryItem] = useState<ReadingHistoryRecord | null>(null);
  const [readIds, setReadIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!user) return;
    let active = true;
    Promise.all([
      isBookmarked(mangaId, user.uid),
      getMangaHistory(mangaId, user.uid),
      getReadChapterIds(mangaId, user.uid),
    ])
      .then(([bm, hist, read]) => {
        if (!active) return;
        setBookmarked(bm);
        setHistoryItem(hist ?? null);
        setReadIds(read);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [mangaId, user]);

  const effectiveBookmarked = user ? bookmarked : false;
  const effectiveHistoryItem = user ? historyItem : null;
  const effectiveReadIds = user ? readIds : new Set<string>();

  const detailQuery = useQuery<ApiEnvelope<MangaDetail>>({
    queryKey: ["manga-detail", mangaId],
    queryFn: () => fetchJson(`/api/v1/manga/${encodeURIComponent(mangaId)}`),
  });

  const chaptersQuery = useQuery<ApiEnvelope<PaginatedResult<ChapterItem>>>({
    queryKey: ["manga-chapters", mangaId, chapterLang, order, chapterPage],
    queryFn: () => {
      const qs = new URLSearchParams({
        lang: chapterLang,
        order,
        limit: String(CHAPTER_PAGE_SIZE),
        offset: String(chapterPage * CHAPTER_PAGE_SIZE),
      });
      return fetchJson(
        `/api/v1/manga/${encodeURIComponent(mangaId)}/chapters?${qs.toString()}`
      );
    },
  });

  async function handleBookmark() {
    const manga = detailQuery.data?.data;
    if (!manga) return;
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
    setBookmarked(saved);
  }

  if (detailQuery.isLoading) {
    return (
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6">
        <div className="flex flex-col gap-6 sm:flex-row">
          <div className="skeleton aspect-[2/3] w-48 shrink-0 rounded-xl" />
          <div className="flex-1 space-y-3">
            <div className="skeleton h-8 w-2/3 rounded" />
            <div className="skeleton h-4 w-1/3 rounded" />
            <div className="skeleton h-24 w-full rounded" />
          </div>
        </div>
      </div>
    );
  }

  if (detailQuery.isError || !detailQuery.data) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 sm:px-6">
        <ErrorState
          title="Gagal Memuat Detail Manga"
          message={detailQuery.error?.message || "Manga tidak ditemukan."}
          requestId={
            (detailQuery.error as (Error & { requestId?: string }) | null)?.requestId
          }
          onRetry={() => detailQuery.refetch()}
        />
      </div>
    );
  }

  const manga = detailQuery.data.data;
  const chapters = chaptersQuery.data?.data.items ?? [];
  const totalChapters = chaptersQuery.data?.data.total ?? 0;
  const maxChapterPage = Math.max(
    0,
    Math.ceil(totalChapters / CHAPTER_PAGE_SIZE) - 1
  );

  // Pick first readable chapter for "Mulai Baca"
  const firstReadableChapter =
    order === "asc"
      ? chapters.find((c) => !c.externalUrl) ?? chapters[0]
      : [...chapters].reverse().find((c) => !c.externalUrl) ?? chapters[chapters.length - 1];

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6">
      {detailQuery.data.meta.notice && (
        <NoticeBanner
          message={detailQuery.data.meta.notice}
          onRetry={() => detailQuery.refetch()}
        />
      )}

      {/* Hero Detail Card */}
      <section
        className="relative overflow-hidden rounded-2xl border p-5 sm:p-8"
        style={{
          backgroundColor: "var(--surface)",
          borderColor: "var(--border)",
        }}
      >
        <div className="flex flex-col gap-6 md:flex-row">
          {/* Cover Poster */}
          <div className="mx-auto w-44 shrink-0 sm:w-52 md:mx-0">
            <div className="aspect-[2/3] overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-2)] shadow-lg">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={manga.coverUrl}
                alt={`Sampul ${manga.title}`}
                className="h-full w-full object-cover"
                onError={(e) => {
                  const img = e.currentTarget;
                  if (
                    manga.enrichment?.coverUrl &&
                    img.dataset.fallbackTried !== "1"
                  ) {
                    img.dataset.fallbackTried = "1";
                    img.src = manga.enrichment.coverUrl;
                  } else if (!img.src.endsWith("/cover-placeholder.svg")) {
                    img.src = "/cover-placeholder.svg";
                  }
                }}
              />
            </div>
          </div>

          {/* Info Column */}
          <div className="flex-1 space-y-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span
                  className="rounded-md px-2 py-0.5 text-[#f3f1eb]"
                  style={{
                    backgroundColor:
                      manga.status === "ongoing"
                        ? "var(--emerald)"
                        : "var(--surface-2)",
                    color:
                      manga.status === "ongoing" ? "#f3f1eb" : "var(--text)",
                  }}
                >
                  {STATUS_LABELS_ID[manga.status]}
                </span>
                {manga.year && (
                  <span
                    className="rounded-md border px-2 py-0.5 font-mono"
                    style={{ borderColor: "var(--border)" }}
                  >
                    {manga.year}
                  </span>
                )}
                {manga.rating != null && (
                  <span className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono" style={{ borderColor: "var(--border)", color: "var(--gold)" }}>
                    <Star className="h-3.5 w-3.5 fill-current" />
                    {manga.rating.toFixed(1)}
                  </span>
                )}
                {manga.follows != null && (
                  <span
                    className="inline-flex items-center gap-1 font-mono"
                    style={{ color: "var(--text-muted)" }}
                  >
                    <Users className="h-3.5 w-3.5" />
                    {formatNumberCompact(manga.follows)} pembaca
                  </span>
                )}
              </div>

              <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
                {manga.title}
              </h1>

              {manga.altTitles.length > 0 && (
                <p
                  className="line-clamp-1 text-xs"
                  style={{ color: "var(--text-muted)" }}
                >
                  {manga.altTitles.slice(0, 2).join(" · ")}
                </p>
              )}
            </div>

            {/* Authors / Artists */}
            {(manga.authors.length > 0 || manga.artists.length > 0) && (
              <div
                className="flex flex-wrap gap-x-5 gap-y-1 text-xs"
                style={{ color: "var(--text-muted)" }}
              >
                {manga.authors.length > 0 && (
                  <span>
                    Penulis:{" "}
                    <strong className="text-[var(--text)]">
                      {manga.authors.join(", ")}
                    </strong>
                  </span>
                )}
                {manga.artists.length > 0 && (
                  <span>
                    Ilustrator:{" "}
                    <strong className="text-[var(--text)]">
                      {manga.artists.join(", ")}
                    </strong>
                  </span>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {effectiveHistoryItem ? (
                <Link
                  href={`/read/${encodeURIComponent(effectiveHistoryItem.lastChapterId)}?page=${effectiveHistoryItem.lastPageIndex}`}
                  id="btn-continue-reading"
                  className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-[#f3f1eb] transition-colors cursor-pointer"
                  style={{ backgroundColor: "var(--accent)" }}
                >
                  <BookOpen className="h-4 w-4" />
                  Lanjut Ch. {effectiveHistoryItem.lastChapterNumber || "?"}
                </Link>
              ) : firstReadableChapter ? (
                firstReadableChapter.externalUrl ? (
                  <a
                    href={firstReadableChapter.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-[#f3f1eb]"
                    style={{ backgroundColor: "var(--accent)" }}
                  >
                    <ExternalLink className="h-4 w-4" />
                    Baca di Sumber Resmi
                  </a>
                ) : (
                  <Link
                    href={`/read/${encodeURIComponent(firstReadableChapter.id)}`}
                    id="btn-start-reading"
                    className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-[#f3f1eb]"
                    style={{ backgroundColor: "var(--accent)" }}
                  >
                    <BookOpen className="h-4 w-4" />
                    Mulai Baca
                  </Link>
                )
              ) : null}

              <button
                id="btn-bookmark-detail"
                type="button"
                onClick={handleBookmark}
                className="inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors hover:bg-[var(--surface-2)] cursor-pointer"
                style={{
                  borderColor: effectiveBookmarked ? "var(--accent)" : "var(--border-strong)",
                  color: effectiveBookmarked ? "var(--accent)" : "var(--text)",
                }}
              >
                <Bookmark
                  className="h-4 w-4"
                  fill={effectiveBookmarked ? "currentColor" : "none"}
                />
                {effectiveBookmarked ? "Tersimpan di Library" : "Simpan Bookmark"}
              </button>

              {manga.enrichment?.externalUrl && (
                <a
                  href={manga.enrichment.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-semibold hover:bg-[var(--surface-2)]"
                  style={{
                    borderColor: "var(--border)",
                    color: "var(--text-muted)",
                  }}
                >
                  Info {manga.enrichment.source === "anilist" ? "AniList" : "MAL"}
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              )}
            </div>

            {/* Genre Tags */}
            {manga.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {manga.tags.slice(0, 12).map((tag) => (
                  <Link
                    key={tag.id}
                    href={`/search?tags=${encodeURIComponent(tag.id)}`}
                    className="rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors hover:border-[var(--accent)]"
                    style={{
                      backgroundColor: "var(--surface-2)",
                      borderColor: "var(--border)",
                    }}
                  >
                    {tag.name}
                  </Link>
                ))}
              </div>
            )}

            {/* Synopsis */}
            {manga.description && (
              <div className="space-y-1.5 pt-1">
                <p
                  className={`whitespace-pre-line text-sm leading-relaxed ${
                    expandDesc ? "" : "line-clamp-4"
                  }`}
                  style={{ color: "var(--text-muted)" }}
                >
                  {manga.description}
                </p>
                {manga.description.length > 260 && (
                  <button
                    type="button"
                    onClick={() => setExpandDesc((v) => !v)}
                    className="text-xs font-semibold hover:underline cursor-pointer"
                    style={{ color: "var(--accent)" }}
                  >
                    {expandDesc ? "Tampilkan lebih sedikit" : "Baca sinopsis lengkap"}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Chapter List Section */}
      <section aria-labelledby="heading-chapters" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="heading-chapters" className="text-lg font-bold tracking-tight">
            Daftar Chapter{" "}
            <span
              className="font-mono text-sm font-normal"
              style={{ color: "var(--text-muted)" }}
            >
              ({totalChapters})
            </span>
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="flex items-center rounded-lg border p-0.5"
              style={{
                backgroundColor: "var(--surface)",
                borderColor: "var(--border)",
              }}
            >
              {(
                [
                  { value: "id", label: "ID" },
                  { value: "en", label: "EN" },
                  { value: "all", label: "Semua" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setChapterLang(opt.value);
                    setChapterPage(0);
                  }}
                  className="rounded-md px-3 py-1.5 text-xs font-semibold cursor-pointer"
                  style={{
                    backgroundColor:
                      chapterLang === opt.value ? "var(--accent)" : "transparent",
                    color:
                      chapterLang === opt.value ? "#f3f1eb" : "var(--text-muted)",
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                setOrder((o) => (o === "desc" ? "asc" : "desc"));
                setChapterPage(0);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold hover:bg-[var(--surface-2)] cursor-pointer"
              style={{
                backgroundColor: "var(--surface)",
                borderColor: "var(--border)",
              }}
            >
              <ArrowDownUp className="h-3.5 w-3.5" />
              {order === "desc" ? "Terbaru Dulu" : "Chapter 1 Dulu"}
            </button>
          </div>
        </div>

        {chaptersQuery.isLoading ? (
          <div className="space-y-2">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="skeleton h-14 w-full rounded-xl" />
            ))}
          </div>
        ) : chaptersQuery.isError ? (
          <ErrorState
            message={chaptersQuery.error.message}
            onRetry={() => chaptersQuery.refetch()}
          />
        ) : chapters.length === 0 ? (
          <div
            className="rounded-2xl border p-8 text-center space-y-3"
            style={{
              backgroundColor: "var(--surface)",
              borderColor: "var(--border)",
            }}
          >
            <p className="font-semibold">
              Belum ada chapter tersedia untuk bahasa{" "}
              <span className="uppercase">{chapterLang}</span>.
            </p>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Sebagian judul hanya memiliki terjemahan Bahasa Inggris atau chapter
              diarahkan ke penerbit resmi.
            </p>
            {chapterLang === "id" && (
              <button
                type="button"
                onClick={() => setChapterLang("en")}
                className="rounded-lg px-4 py-2 text-xs font-semibold text-[#f3f1eb] cursor-pointer"
                style={{ backgroundColor: "var(--accent)" }}
              >
                Coba Tampilkan Bahasa Inggris (EN)
              </button>
            )}
          </div>
        ) : (
          <>
            <div
              className="divide-y overflow-hidden rounded-2xl border"
              style={{
                backgroundColor: "var(--surface)",
                borderColor: "var(--border)",
              }}
            >
              {chapters.map((ch) => {
                const isRead = effectiveReadIds.has(ch.id);
                const groupLabel =
                  ch.scanlationGroups.map((g) => g.name).join(", ") ||
                  "Tanpa Grup";
                const chHeading = ch.chapter
                  ? `Chapter ${ch.chapter}`
                  : "Oneshot";

                const rowContent = (
                  <div className="flex flex-col gap-1.5 px-4 py-3.5 transition-colors hover:bg-[var(--surface-2)] sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span
                          className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase"
                          style={{
                            backgroundColor:
                              ch.language === "id"
                                ? "var(--accent-soft)"
                                : "var(--surface-2)",
                            color:
                              ch.language === "id"
                                ? "var(--accent)"
                                : "var(--text-muted)",
                          }}
                        >
                          {ch.language}
                        </span>
                        <span
                          className="font-semibold text-sm"
                          style={{
                            color: isRead ? "var(--text-muted)" : "var(--text)",
                          }}
                        >
                          {chHeading}
                          {ch.title ? ` — ${ch.title}` : ""}
                        </span>
                        {isRead && (
                          <CheckCircle2
                            className="h-3.5 w-3.5 shrink-0"
                            style={{ color: "var(--emerald)" }}
                          />
                        )}
                        {ch.externalUrl && (
                          <span
                            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                            style={{
                              backgroundColor: "var(--surface-2)",
                              color: "var(--gold)",
                            }}
                          >
                            Resmi Eksternal
                            <ExternalLink className="h-2.5 w-2.5" />
                          </span>
                        )}
                      </div>
                      <p
                        className="truncate text-xs"
                        style={{ color: "var(--text-muted)" }}
                      >
                        Grup: {groupLabel}
                        {ch.pagesCount > 0 ? ` · ${ch.pagesCount} hal.` : ""}
                      </p>
                    </div>

                    <div
                      className="flex shrink-0 items-center gap-1.5 text-xs"
                      style={{ color: "var(--text-muted)" }}
                    >
                      <Clock className="h-3.5 w-3.5" />
                      {formatRelativeTimeId(ch.publishAt)}
                    </div>
                  </div>
                );

                if (ch.externalUrl) {
                  return (
                    <a
                      key={ch.id}
                      href={ch.externalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="block"
                      style={{ borderColor: "var(--border)" }}
                    >
                      {rowContent}
                    </a>
                  );
                }

                return (
                  <Link
                    key={ch.id}
                    href={`/read/${encodeURIComponent(ch.id)}`}
                    className="block"
                    style={{ borderColor: "var(--border)" }}
                  >
                    {rowContent}
                  </Link>
                );
              })}
            </div>

            {maxChapterPage > 0 && (
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  disabled={chapterPage === 0}
                  onClick={() => setChapterPage((p) => Math.max(0, p - 1))}
                  className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                  style={{
                    backgroundColor: "var(--surface)",
                    borderColor: "var(--border)",
                  }}
                >
                  <ChevronLeft className="h-4 w-4" />
                  Sebelumnya
                </button>
                <span
                  className="font-mono text-xs"
                  style={{ color: "var(--text-muted)" }}
                >
                  Halaman {chapterPage + 1} / {maxChapterPage + 1}
                </span>
                <button
                  type="button"
                  disabled={chapterPage >= maxChapterPage}
                  onClick={() =>
                    setChapterPage((p) => Math.min(maxChapterPage, p + 1))
                  }
                  className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                  style={{
                    backgroundColor: "var(--surface)",
                    borderColor: "var(--border)",
                  }}
                >
                  Berikutnya
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Recommendations from AniList Enrichment */}
      {manga.enrichment && manga.enrichment.recommendations.length > 0 && (
        <section aria-labelledby="heading-recs" className="space-y-4">
          <h2 id="heading-recs" className="text-lg font-bold tracking-tight">
            Rekomendasi Serupa
          </h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-6">
            {manga.enrichment.recommendations.map((rec) => (
              <Link
                key={rec.title}
                href={`/search?q=${encodeURIComponent(rec.title)}`}
                className="manga-card group flex flex-col overflow-hidden rounded-xl"
              >
                <div className="aspect-[2/3] w-full overflow-hidden bg-[var(--surface-2)]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={rec.coverUrl}
                    alt={rec.title}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    onError={(e) => {
                      e.currentTarget.src = "/cover-placeholder.svg";
                    }}
                  />
                </div>
                <div className="p-2.5 space-y-1">
                  <p className="line-clamp-2 text-xs font-semibold group-hover:text-[var(--accent)]">
                    {rec.title}
                  </p>
                  {rec.score != null && (
                    <span
                      className="inline-flex items-center gap-0.5 font-mono text-[11px]"
                      style={{ color: "var(--gold)" }}
                    >
                      <Star className="h-3 w-3 fill-current" />
                      {rec.score.toFixed(1)}
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
