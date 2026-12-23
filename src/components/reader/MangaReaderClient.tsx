"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Maximize2,
  Minimize2,
  RefreshCw,
  Settings2,
  X,
} from "lucide-react";
import type { ApiEnvelope, ChapterPages } from "@/lib/providers/types";
import { saveReadingProgress } from "@/lib/storage/db";
import {
  FitMode,
  ReadingMode,
  usePreferencesStore,
} from "@/lib/storage/preferences";
import { ErrorState } from "@/components/ui/StatusFeedback";
import { useAuth } from "@/components/providers/AuthProvider";

async function fetchChapterPages(
  chapterId: string,
  quality: string,
  refresh = false
): Promise<ApiEnvelope<ChapterPages>> {
  const qs = new URLSearchParams({ quality });
  if (refresh) qs.set("refresh", "true");
  const res = await fetch(
    `/api/v1/chapters/${encodeURIComponent(chapterId)}/pages?${qs.toString()}`
  );
  const body = await res.json();
  if (!res.ok) {
    const err = new Error(
      body?.error?.message || "Gagal memuat halaman chapter."
    ) as Error & { requestId?: string };
    err.requestId = body?.error?.requestId;
    throw err;
  }
  return body as ApiEnvelope<ChapterPages>;
}

export function MangaReaderClient({ chapterId }: { chapterId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  const readingMode = usePreferencesStore((s) => s.readingMode);
  const setReadingMode = usePreferencesStore((s) => s.setReadingMode);
  const imageQuality = usePreferencesStore((s) => s.imageQuality);
  const setImageQuality = usePreferencesStore((s) => s.setImageQuality);
  const fitMode = usePreferencesStore((s) => s.fitMode);
  const setFitMode = usePreferencesStore((s) => s.setFitMode);

  const initialPage = Math.max(0, Number(searchParams.get("page") || "0") || 0);
  const [currentPage, setCurrentPage] = useState(initialPage);
  const [hudVisible, setHudVisible] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [failedPages, setFailedPages] = useState<Record<number, number>>({});
  const [autoRefreshCount, setAutoRefreshCount] = useState(0);
  const [isRefreshingUrls, setIsRefreshingUrls] = useState(false);

  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const hasScrolledInitial = useRef(false);

  const pagesQuery = useQuery<ApiEnvelope<ChapterPages>>({
    queryKey: ["chapter-pages", chapterId, imageQuality],
    queryFn: () => fetchChapterPages(chapterId, imageQuality, false),
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });

  const data = pagesQuery.data?.data;
  const totalPages = data?.pages.length ?? 0;
  const activePage =
    totalPages > 0 ? Math.min(currentPage, totalPages - 1) : currentPage;
  const prevChapterId = data?.prevChapterId ?? null;
  const nextChapterId = data?.nextChapterId ?? null;

  // Scroll to initial ?page=N in Long Strip mode once
  useEffect(() => {
    if (
      readingMode === "long-strip" &&
      totalPages > 0 &&
      initialPage > 0 &&
      !hasScrolledInitial.current
    ) {
      const target = pageRefs.current[Math.min(initialPage, totalPages - 1)];
      if (target) {
        target.scrollIntoView({ behavior: "instant" as ScrollBehavior });
        hasScrolledInitial.current = true;
      }
    }
  }, [readingMode, totalPages, initialPage]);

  // Track visible page in Long Strip mode
  useEffect(() => {
    if (readingMode !== "long-strip" || totalPages === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        let bestIdx = -1;
        let bestRatio = 0;
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= bestRatio) {
            const idx = Number((entry.target as HTMLElement).dataset.pageIndex);
            if (!Number.isNaN(idx)) {
              bestRatio = entry.intersectionRatio;
              bestIdx = idx;
            }
          }
        }
        if (bestIdx >= 0) {
          setCurrentPage(bestIdx);
        }
      },
      { threshold: [0.25, 0.5, 0.75] }
    );

    for (const el of pageRefs.current) {
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, [readingMode, totalPages, data?.pages]);

  // Smart preloading of next 3 pages (SRS FR-04.3)
  useEffect(() => {
    if (!data?.pages || data.pages.length === 0) return;
    const toPreload = data.pages.slice(activePage + 1, activePage + 4);
    for (const page of toPreload) {
      const img = new window.Image();
      img.decoding = "async";
      img.src = page.proxyUrl;
    }
  }, [activePage, data?.pages]);

  // Auto-save reading progress to Firestore for signed-in users
  useEffect(() => {
    if (!user || !data?.chapterMeta?.mangaId) return;
    const timer = setTimeout(() => {
      saveReadingProgress(
        {
          mangaId: data.chapterMeta.mangaId,
          title: data.mangaTitle,
          coverUrl: data.mangaCoverUrl,
          lastChapterId: data.chapterId,
          lastChapterNumber: data.chapterMeta.chapter || "Oneshot",
          lastPageIndex: activePage,
          totalPages: data.pages.length,
          language: data.chapterMeta.language,
        },
        user.uid
      ).catch(() => {});
    }, 450);
    return () => clearTimeout(timer);
  }, [user, data, activePage]);

  // Auto-refresh MangaDex@Home URLs when image expires (SRS FR-04.6)
  const triggerAtHomeRefresh = useCallback(async () => {
    if (isRefreshingUrls) return;
    setIsRefreshingUrls(true);
    try {
      const refreshed = await fetchChapterPages(chapterId, imageQuality, true);
      queryClient.setQueryData(
        ["chapter-pages", chapterId, imageQuality],
        refreshed
      );
      setFailedPages({});
    } catch {
      // Leave manual retry button visible
    } finally {
      setIsRefreshingUrls(false);
    }
  }, [chapterId, imageQuality, isRefreshingUrls, queryClient]);

  function handleImageError(pageIndex: number) {
    setFailedPages((prev) => ({
      ...prev,
      [pageIndex]: (prev[pageIndex] || 0) + 1,
    }));

    if (autoRefreshCount < 2 && !isRefreshingUrls) {
      setAutoRefreshCount((c) => c + 1);
      triggerAtHomeRefresh();
    }
  }

  const goNextPage = useCallback(() => {
    if (totalPages === 0) return;
    if (activePage < totalPages - 1) {
      setCurrentPage(activePage + 1);
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    } else if (nextChapterId) {
      router.push(`/read/${encodeURIComponent(nextChapterId)}`);
    }
  }, [activePage, totalPages, nextChapterId, router]);

  const goPrevPage = useCallback(() => {
    if (totalPages === 0) return;
    if (activePage > 0) {
      setCurrentPage(activePage - 1);
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    } else if (prevChapterId) {
      router.push(`/read/${encodeURIComponent(prevChapterId)}`);
    }
  }, [activePage, totalPages, prevChapterId, router]);

  const toggleFullscreen = useCallback(() => {
    if (typeof document === "undefined") return;
    if (!document.fullscreenElement) {
      document.documentElement
        .requestFullscreen()
        .then(() => setIsFullscreen(true))
        .catch(() => {});
    } else {
      document
        .exitFullscreen()
        .then(() => setIsFullscreen(false))
        .catch(() => {});
    }
  }, []);

  // Keyboard navigation (SRS FR-04.4)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        toggleFullscreen();
        return;
      }

      if (readingMode === "long-strip") {
        if (e.key === "ArrowRight" && nextChapterId) {
          router.push(`/read/${encodeURIComponent(nextChapterId)}`);
        } else if (e.key === "ArrowLeft" && prevChapterId) {
          router.push(`/read/${encodeURIComponent(prevChapterId)}`);
        }
        return;
      }

      const isRtl = readingMode === "single-rtl";
      if (e.key === "ArrowRight") {
        e.preventDefault();
        if (isRtl) goPrevPage();
        else goNextPage();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        if (isRtl) goNextPage();
        else goPrevPage();
      } else if (e.key === " ") {
        e.preventDefault();
        goNextPage();
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    readingMode,
    goNextPage,
    goPrevPage,
    toggleFullscreen,
    nextChapterId,
    prevChapterId,
    router,
  ]);

  function handleJumpToPage(idx: number) {
    setCurrentPage(idx);
    if (readingMode === "long-strip") {
      pageRefs.current[idx]?.scrollIntoView({ behavior: "smooth" });
    } else {
      window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    }
  }

  if (pagesQuery.isLoading) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#0a0b0d] px-4 text-[#f3f1eb]">
        <div
          className="h-10 w-10 animate-spin rounded-full border-2 border-t-transparent"
          style={{ borderColor: "var(--accent)", borderTopColor: "transparent" }}
        />
        <p className="text-sm text-[#a09d96]">
          Memuat halaman chapter ({imageQuality === "data-saver" ? "Data Saver" : "Original HD"})...
        </p>
      </div>
    );
  }

  if (pagesQuery.isError || !data) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#0a0b0d] px-4">
        <div className="w-full max-w-lg space-y-4">
          <ErrorState
            title="Gagal Memuat Chapter"
            message={pagesQuery.error?.message || "Chapter tidak tersedia."}
            requestId={
              (pagesQuery.error as (Error & { requestId?: string }) | null)
                ?.requestId
            }
            onRetry={() => pagesQuery.refetch()}
          />
          <div className="text-center">
            <Link
              href="/"
              className="text-xs font-semibold text-[#a09d96] underline hover:text-[#f3f1eb]"
            >
              Kembali ke Beranda
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const groupCredit =
    data.chapterMeta.scanlationGroups.map((g) => g.name).join(", ") ||
    "MangaDex Community";
  const chapterLabel = data.chapterMeta.chapter
    ? `Ch. ${data.chapterMeta.chapter}`
    : "Oneshot";

  return (
    <div className="min-h-dvh bg-[#0a0b0d] text-[#f3f1eb] select-none">
      {/* Top Reader HUD */}
      <header
        className={`fixed inset-x-0 top-0 z-40 border-b border-white/10 bg-[#0e0f12]/92 backdrop-blur-md transition-transform duration-200 ${
          hudVisible ? "translate-y-0" : "-translate-y-full"
        }`}
      >
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href={
                data.chapterMeta.mangaId
                  ? `/manga/${encodeURIComponent(data.chapterMeta.mangaId)}`
                  : "/"
              }
              aria-label="Kembali ke detail manga"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/5 hover:bg-white/10"
            >
              <ArrowLeft className="h-4 w-4" />
            </Link>
            <div className="min-w-0">
              <p className="truncate text-sm font-bold leading-tight">
                {data.mangaTitle}
              </p>
              <p className="truncate text-[11px] text-[#a09d96]">
                <span className="font-mono font-semibold text-[#f3f1eb]">
                  {chapterLabel}
                </span>
                {data.chapterMeta.title ? ` · ${data.chapterMeta.title}` : ""}
                {" · "}Grup: {groupCredit}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label="Toggle layar penuh"
              className="hidden sm:flex h-9 w-9 items-center justify-center rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
            <button
              id="reader-settings-btn"
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 text-xs font-semibold hover:bg-white/10 cursor-pointer"
            >
              <Settings2 className="h-4 w-4" />
              <span className="hidden sm:inline">Pengaturan</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Canvas */}
      {data.chapterMeta.externalUrl ? (
        <div className="flex min-h-dvh items-center justify-center px-4 py-24">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-white/10 bg-[#16181e] p-6 text-center">
            <h1 className="text-lg font-bold">Chapter Tersedia di Penerbit Resmi</h1>
            <p className="text-sm text-[#a09d96]">
              Chapter ini di-host secara resmi di situs eksternal (seperti MangaPlus).
              Klik tombol di bawah untuk membacanya langsung di situs resmi.
            </p>
            <a
              href={data.chapterMeta.externalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-[#f3f1eb]"
              style={{ backgroundColor: "var(--accent)" }}
            >
              Buka Tautan Resmi
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>
      ) : readingMode === "long-strip" ? (
        /* Long Strip Vertical Scroll Mode */
        <div
          className="mx-auto flex max-w-3xl flex-col items-center pt-14 pb-24"
          onClick={() => setHudVisible((v) => !v)}
        >
          {data.pages.map((page, idx) => (
            <div
              key={`${page.filename}-${idx}`}
              ref={(el) => {
                pageRefs.current[idx] = el;
              }}
              data-page-index={idx}
              className="relative flex w-full justify-center bg-[#0a0b0d]"
            >
              {failedPages[idx] && failedPages[idx] > 2 ? (
                <div className="my-4 flex flex-col items-center gap-2 rounded-xl border border-white/10 bg-[#16181e] p-6 text-center">
                  <p className="text-xs text-[#a09d96]">
                    Halaman {idx + 1} gagal dimuat.
                  </p>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      triggerAtHomeRefresh();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-[#f3f1eb] cursor-pointer"
                    style={{ backgroundColor: "var(--accent)" }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Muat Ulang Server Gambar
                  </button>
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={page.proxyUrl}
                  alt={`${data.mangaTitle} ${chapterLabel} halaman ${idx + 1}`}
                  loading={idx < 3 ? "eager" : "lazy"}
                  decoding="async"
                  onError={() => handleImageError(idx)}
                  className="block w-full max-w-full h-auto"
                />
              )}
            </div>
          ))}

          {/* End-of-chapter Navigation Card */}
          <div
            className="mt-8 w-full max-w-lg rounded-2xl border border-white/10 bg-[#16181e] p-5 text-center space-y-3 mx-4"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-xs text-[#a09d96]">
              Akhir dari {chapterLabel} · Kredit: {groupCredit} (via MangaDex)
            </p>
            <div className="flex items-center justify-center gap-3">
              {data.prevChapterId && (
                <Link
                  href={`/read/${encodeURIComponent(data.prevChapterId)}`}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold hover:bg-white/10"
                >
                  <ChevronLeft className="h-4 w-4" />
                  Chapter Sebelumnya
                </Link>
              )}
              {data.nextChapterId ? (
                <Link
                  href={`/read/${encodeURIComponent(data.nextChapterId)}`}
                  className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-[#f3f1eb]"
                  style={{ backgroundColor: "var(--accent)" }}
                >
                  Chapter Berikutnya
                  <ChevronRight className="h-4 w-4" />
                </Link>
              ) : (
                <Link
                  href={
                    data.chapterMeta.mangaId
                      ? `/manga/${encodeURIComponent(data.chapterMeta.mangaId)}`
                      : "/"
                  }
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-4 py-2 text-xs font-semibold hover:bg-white/10"
                >
                  Kembali ke Daftar Chapter
                </Link>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Single Page RTL / LTR Mode with Tap Zones */
        <div className="relative flex min-h-dvh items-center justify-center pt-14 pb-20">
          {data.pages[activePage] && (
            <div className="relative flex w-full items-center justify-center px-2">
              {failedPages[activePage] && failedPages[activePage] > 2 ? (
                <div className="flex flex-col items-center gap-3 rounded-xl border border-white/10 bg-[#16181e] p-8 text-center">
                  <p className="text-sm text-[#a09d96]">
                    Halaman {activePage + 1} gagal dimuat.
                  </p>
                  <button
                    type="button"
                    onClick={triggerAtHomeRefresh}
                    className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold text-[#f3f1eb] cursor-pointer"
                    style={{ backgroundColor: "var(--accent)" }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Refresh URL Gambar
                  </button>
                </div>
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={data.pages[activePage].proxyUrl}
                  src={data.pages[activePage].proxyUrl}
                  alt={`${data.mangaTitle} ${chapterLabel} halaman ${activePage + 1}`}
                  onError={() => handleImageError(activePage)}
                  className={
                    fitMode === "height"
                      ? "max-h-[calc(100dvh-7rem)] w-auto object-contain"
                      : "w-full max-w-3xl h-auto object-contain"
                  }
                />
              )}

              {/* Tap Zones: Left / Center (HUD) / Right */}
              <div className="pointer-events-auto absolute inset-0 grid grid-cols-3">
                <button
                  type="button"
                  aria-label={
                    readingMode === "single-rtl"
                      ? "Halaman berikutnya"
                      : "Halaman sebelumnya"
                  }
                  onClick={
                    readingMode === "single-rtl" ? goNextPage : goPrevPage
                  }
                  className="h-full w-full cursor-w-resize bg-transparent"
                />
                <button
                  type="button"
                  aria-label="Tampilkan atau sembunyikan kontrol baca"
                  onClick={() => setHudVisible((v) => !v)}
                  className="h-full w-full cursor-pointer bg-transparent"
                />
                <button
                  type="button"
                  aria-label={
                    readingMode === "single-rtl"
                      ? "Halaman sebelumnya"
                      : "Halaman berikutnya"
                  }
                  onClick={
                    readingMode === "single-rtl" ? goPrevPage : goNextPage
                  }
                  className="h-full w-full cursor-e-resize bg-transparent"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom Reader Control Bar */}
      <footer
        className={`fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0e0f12]/92 backdrop-blur-md transition-transform duration-200 ${
          hudVisible ? "translate-y-0" : "translate-y-full"
        }`}
      >
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-3 py-2.5 sm:px-5">
          <button
            type="button"
            disabled={!data.prevChapterId}
            onClick={() =>
              data.prevChapterId &&
              router.push(`/read/${encodeURIComponent(data.prevChapterId)}`)
            }
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 text-xs font-semibold disabled:opacity-35 hover:bg-white/10 cursor-pointer"
          >
            <ChevronLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Prev</span>
          </button>

          {totalPages > 0 && (
            <div className="flex flex-1 items-center gap-3">
              <input
                type="range"
                aria-label="Pilih nomor halaman"
                min={0}
                max={Math.max(0, totalPages - 1)}
                value={activePage}
                onChange={(e) => handleJumpToPage(Number(e.target.value))}
                className="h-1.5 flex-1 accent-[#e03e2d] cursor-pointer"
              />
              <span className="shrink-0 font-mono text-xs text-[#f3f1eb]">
                {activePage + 1} / {totalPages}
              </span>
            </div>
          )}

          <button
            type="button"
            disabled={!data.nextChapterId}
            onClick={() =>
              data.nextChapterId &&
              router.push(`/read/${encodeURIComponent(data.nextChapterId)}`)
            }
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 text-xs font-semibold disabled:opacity-35 hover:bg-white/10 cursor-pointer"
          >
            <span className="hidden sm:inline">Next</span>
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </footer>

      {/* Slim Always-Visible Progress Indicator when HUD hidden */}
      {!hudVisible && totalPages > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 h-0.5 bg-white/10">
          <div
            className="h-full transition-all duration-150"
            style={{
              width: `${((activePage + 1) / totalPages) * 100}%`,
              backgroundColor: "var(--accent)",
            }}
          />
        </div>
      )}

      {/* Reader Settings Drawer */}
      {settingsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center"
          onClick={() => setSettingsOpen(false)}
        >
          <div
            className="w-full max-w-md space-y-5 rounded-2xl border border-white/10 bg-[#16181e] p-5 text-[#f3f1eb]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold">Pengaturan Pembaca</h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label="Tutup pengaturan"
                className="rounded-lg p-1.5 hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Reading Mode */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#a09d96]">Mode Baca</p>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { value: "long-strip", label: "Long Strip" },
                    { value: "single-rtl", label: "Halaman RTL" },
                    { value: "single-ltr", label: "Halaman LTR" },
                  ] as { value: ReadingMode; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setReadingMode(opt.value)}
                    className="rounded-lg border px-2.5 py-2 text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor:
                        readingMode === opt.value
                          ? "var(--accent)"
                          : "rgba(255,255,255,0.04)",
                      borderColor:
                        readingMode === opt.value
                          ? "var(--accent)"
                          : "rgba(255,255,255,0.1)",
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Image Quality */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#a09d96]">
                Kualitas Gambar (MangaDex@Home)
              </p>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    {
                      value: "data-saver",
                      label: "Data Saver (Hemat Kuota)",
                    },
                    { value: "data", label: "Original (HD)" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setImageQuality(opt.value)}
                    className="rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor:
                        imageQuality === opt.value
                          ? "var(--accent)"
                          : "rgba(255,255,255,0.04)",
                      borderColor:
                        imageQuality === opt.value
                          ? "var(--accent)"
                          : "rgba(255,255,255,0.1)",
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Fit Mode (for Single Page) */}
            {readingMode !== "long-strip" && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#a09d96]">
                  Ukuran Halaman
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      { value: "width", label: "Pas Lebar (Fit Width)" },
                      { value: "height", label: "Pas Tinggi (Fit Height)" },
                    ] as { value: FitMode; label: string }[]
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setFitMode(opt.value)}
                      className="rounded-lg border px-3 py-2 text-xs font-semibold cursor-pointer"
                      style={{
                        backgroundColor:
                          fitMode === opt.value
                            ? "var(--accent)"
                            : "rgba(255,255,255,0.04)",
                        borderColor:
                          fitMode === opt.value
                            ? "var(--accent)"
                            : "rgba(255,255,255,0.1)",
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Manual Server Refresh */}
            <div className="flex items-center justify-between border-t border-white/10 pt-4">
              <p className="text-[11px] text-[#a09d96]">
                Shortcut: <kbd className="font-mono">←</kbd>{" "}
                <kbd className="font-mono">→</kbd> navigasi ·{" "}
                <kbd className="font-mono">F</kbd> layar penuh
              </p>
              <button
                type="button"
                onClick={() => {
                  triggerAtHomeRefresh();
                  setSettingsOpen(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-1.5 text-xs font-semibold hover:bg-white/10 cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh Gambar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
