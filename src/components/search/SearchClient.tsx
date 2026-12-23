"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  Filter,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type {
  ApiEnvelope,
  MangaSort,
  MangaStatus,
  MangaSummary,
  MangaTag,
  PaginatedResult,
} from "@/lib/providers/types";
import { getAllBookmarks, toggleBookmark } from "@/lib/storage/db";
import {
  PreferredLang,
  usePreferencesStore,
} from "@/lib/storage/preferences";
import { MangaCard, MangaCardSkeleton } from "@/components/manga/MangaCard";
import { ErrorState, NoticeBanner } from "@/components/ui/StatusFeedback";
import { useAuth } from "@/components/providers/AuthProvider";

const PAGE_SIZE = 24;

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

export function SearchClient() {
  const sp = useSearchParams();
  const urlQ = sp.get("q") || "";
  const urlLang = sp.get("lang") || "";
  const urlSort = sp.get("sort") || "";
  const urlStatus = sp.get("status") || "";
  const urlTags = sp.getAll("tags").join(",");

  return (
    <SearchInner
      key={`${urlQ}|${urlLang}|${urlSort}|${urlStatus}|${urlTags}`}
      initialQ={urlQ}
      initialLang={urlLang}
      initialSort={urlSort}
      initialStatus={urlStatus}
      initialTags={sp.getAll("tags").filter(Boolean)}
    />
  );
}

function SearchInner({
  initialQ,
  initialLang,
  initialSort,
  initialStatus,
  initialTags,
}: {
  initialQ: string;
  initialLang: string;
  initialSort: string;
  initialStatus: string;
  initialTags: string[];
}) {
  const preferredLang = usePreferencesStore((s) => s.preferredLang);
  const { user, signInWithGoogle } = useAuth();

  const [inputQuery, setInputQuery] = useState(initialQ);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQ);
  const [lang, setLang] = useState<PreferredLang>(
    (initialLang as PreferredLang) || preferredLang
  );
  const [status, setStatus] = useState<MangaStatus | "all">(
    (initialStatus as MangaStatus | "all") || "all"
  );
  const [sort, setSort] = useState<MangaSort>(
    (initialSort as MangaSort) || (initialQ ? "relevance" : "popular")
  );
  const [selectedTags, setSelectedTags] = useState<string[]>(initialTags);
  const [showTags, setShowTags] = useState(initialTags.length > 0);
  const [page, setPage] = useState(0);
  const [bookmarkIds, setBookmarkIds] = useState<Set<string>>(new Set());

  // Debounce typing by 350ms (SRS FR-02.1)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(inputQuery.trim());
      setPage(0);
    }, 350);
    return () => clearTimeout(timer);
  }, [inputQuery]);

  useEffect(() => {
    if (!user) return;
    let active = true;
    getAllBookmarks(user.uid)
      .then((bms) => {
        if (active) setBookmarkIds(new Set(bms.map((b) => b.mangaId)));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [user]);

  const visibleBookmarkIds = user ? bookmarkIds : new Set<string>();

  const tagsQuery = useQuery<ApiEnvelope<MangaTag[]>>({
    queryKey: ["mangadex-tags"],
    queryFn: () => fetchJson("/api/v1/tags"),
    staleTime: 24 * 60 * 60 * 1000,
  });

  const genreTags = (tagsQuery.data?.data ?? []).filter(
    (t) => t.group === "genre" || t.group === "theme"
  );

  const searchQuery = useQuery<ApiEnvelope<PaginatedResult<MangaSummary>>>({
    queryKey: [
      "manga-search",
      debouncedQuery,
      lang,
      status,
      sort,
      selectedTags.join(","),
      page,
    ],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (debouncedQuery) qs.set("q", debouncedQuery);
      qs.set("lang", lang);
      qs.set("status", status);
      qs.set("sort", sort);
      qs.set("limit", String(PAGE_SIZE));
      qs.set("offset", String(page * PAGE_SIZE));
      for (const t of selectedTags) qs.append("tags", t);
      return fetchJson(`/api/v1/manga?${qs.toString()}`);
    },
  });

  function toggleTag(id: string) {
    setPage(0);
    setSelectedTags((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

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

  const total = searchQuery.data?.data.total ?? 0;
  const maxPage = Math.max(
    0,
    Math.min(Math.floor((10_000 - PAGE_SIZE) / PAGE_SIZE), Math.ceil(total / PAGE_SIZE) - 1)
  );

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
          Jelajah &amp; Pencarian Manga
        </h1>
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>
          Temukan manga berdasarkan judul, bahasa terjemahan, genre, dan status publikasi.
        </p>
      </div>

      {/* Filter Panel */}
      <section
        className="space-y-4 rounded-2xl border p-4 sm:p-5"
        style={{
          backgroundColor: "var(--surface)",
          borderColor: "var(--border)",
        }}
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          {/* Search Input */}
          <div className="relative md:col-span-5">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
              style={{ color: "var(--text-muted)" }}
            />
            <input
              id="search-page-input"
              type="search"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              placeholder="Ketik judul manga (mis. One Piece, Dandadan)..."
              className="h-10 w-full rounded-lg border pl-9 pr-3 text-sm outline-none focus:border-[var(--accent)]"
              style={{
                backgroundColor: "var(--bg)",
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            />
          </div>

          {/* Language Select */}
          <div className="md:col-span-2">
            <select
              id="filter-lang"
              aria-label="Filter bahasa terjemahan"
              value={lang}
              onChange={(e) => {
                setLang(e.target.value as PreferredLang);
                setPage(0);
              }}
              className="h-10 w-full rounded-lg border px-3 text-sm outline-none"
              style={{
                backgroundColor: "var(--bg)",
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            >
              <option value="id">Bahasa: ID</option>
              <option value="en">Bahasa: EN</option>
              <option value="all">Bahasa: Semua</option>
            </select>
          </div>

          {/* Status Select */}
          <div className="md:col-span-2">
            <select
              id="filter-status"
              aria-label="Filter status manga"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as MangaStatus | "all");
                setPage(0);
              }}
              className="h-10 w-full rounded-lg border px-3 text-sm outline-none"
              style={{
                backgroundColor: "var(--bg)",
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            >
              <option value="all">Status: Semua</option>
              <option value="ongoing">Berlangsung</option>
              <option value="completed">Tamat</option>
              <option value="hiatus">Hiatus</option>
            </select>
          </div>

          {/* Sort Select */}
          <div className="md:col-span-3 flex gap-2">
            <select
              id="filter-sort"
              aria-label="Urutkan hasil"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as MangaSort);
                setPage(0);
              }}
              className="h-10 flex-1 rounded-lg border px-3 text-sm outline-none"
              style={{
                backgroundColor: "var(--bg)",
                borderColor: "var(--border)",
                color: "var(--text)",
              }}
            >
              <option value="popular">Urutkan: Populer</option>
              <option value="latest">Update Terbaru</option>
              <option value="rating">Rating Tertinggi</option>
              <option value="relevance">Relevansi</option>
              <option value="newest">Baru Ditambahkan</option>
            </select>

            <button
              type="button"
              onClick={() => setShowTags((v) => !v)}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors hover:bg-[var(--surface-2)] cursor-pointer"
              style={{
                borderColor:
                  selectedTags.length > 0 ? "var(--accent)" : "var(--border)",
                color:
                  selectedTags.length > 0 ? "var(--accent)" : "var(--text)",
              }}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Genre
              {selectedTags.length > 0 && (
                <span className="font-mono">({selectedTags.length})</span>
              )}
            </button>
          </div>
        </div>

        {/* Collapsible Genre Chips */}
        {showTags && genreTags.length > 0 && (
          <div
            className="space-y-2 border-t pt-4"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold">
                <Filter className="h-3.5 w-3.5" />
                Pilih Genre / Tema
              </span>
              {selectedTags.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTags([]);
                    setPage(0);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium hover:text-[var(--accent)] cursor-pointer"
                  style={{ color: "var(--text-muted)" }}
                >
                  <X className="h-3 w-3" />
                  Reset Genre
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5 max-h-44 overflow-y-auto pr-1">
              {genreTags.map((tag) => {
                const active = selectedTags.includes(tag.id);
                return (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => toggleTag(tag.id)}
                    className="rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer"
                    style={{
                      backgroundColor: active
                        ? "var(--accent)"
                        : "var(--surface-2)",
                      borderColor: active ? "var(--accent)" : "var(--border)",
                      color: active ? "#f3f1eb" : "var(--text)",
                    }}
                  >
                    {tag.name}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Fallback / Cache Notice */}
      {searchQuery.data?.meta.notice && (
        <NoticeBanner
          message={searchQuery.data.meta.notice}
          onRetry={() => searchQuery.refetch()}
        />
      )}

      {/* Results Info */}
      {!searchQuery.isLoading && searchQuery.data && (
        <div
          className="flex items-center justify-between text-xs"
          style={{ color: "var(--text-muted)" }}
        >
          <span>
            Menampilkan{" "}
            <strong className="text-[var(--text)]">
              {searchQuery.data.data.items.length}
            </strong>{" "}
            dari{" "}
            <strong className="text-[var(--text)]">
              {total.toLocaleString("id-ID")}
            </strong>{" "}
            judul
          </span>
          <span className="font-mono uppercase">
            Sumber: {searchQuery.data.meta.source}
            {searchQuery.data.meta.cached ? " (cache)" : ""}
          </span>
        </div>
      )}

      {/* Grid Results */}
      {searchQuery.isLoading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <MangaCardSkeleton key={i} />
          ))}
        </div>
      ) : searchQuery.isError ? (
        <ErrorState
          message={searchQuery.error.message}
          requestId={(searchQuery.error as Error & { requestId?: string }).requestId}
          onRetry={() => searchQuery.refetch()}
        />
      ) : (searchQuery.data?.data.items.length ?? 0) === 0 ? (
        <div
          className="rounded-2xl border p-12 text-center"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border)",
          }}
        >
          <p className="font-semibold">Tidak ada manga yang cocok.</p>
          <p className="mt-1 text-sm" style={{ color: "var(--text-muted)" }}>
            Coba kurangi filter genre atau ubah filter bahasa menjadi &quot;Semua&quot;.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {searchQuery.data!.data.items.map((manga) => (
              <MangaCard
                key={manga.id}
                manga={manga}
                bookmarked={visibleBookmarkIds.has(manga.id)}
                onToggleBookmark={handleToggleBookmark}
              />
            ))}
          </div>

          {/* Pagination */}
          {maxPage > 0 && (
            <div className="flex items-center justify-center gap-3 pt-4">
              <button
                type="button"
                disabled={page === 0}
                onClick={() => {
                  setPage((p) => Math.max(0, p - 1));
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="inline-flex items-center gap-1 rounded-lg border px-3.5 py-2 text-xs font-semibold disabled:opacity-40 cursor-pointer"
                style={{
                  backgroundColor: "var(--surface)",
                  borderColor: "var(--border)",
                }}
              >
                <ChevronLeft className="h-4 w-4" />
                Sebelumnya
              </button>
              <span className="font-mono text-xs" style={{ color: "var(--text-muted)" }}>
                Halaman {page + 1} / {maxPage + 1}
              </span>
              <button
                type="button"
                disabled={page >= maxPage}
                onClick={() => {
                  setPage((p) => Math.min(maxPage, p + 1));
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="inline-flex items-center gap-1 rounded-lg border px-3.5 py-2 text-xs font-semibold disabled:opacity-40 cursor-pointer"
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
    </div>
  );
}
