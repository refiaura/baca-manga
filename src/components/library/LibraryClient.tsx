"use client";

import { ChangeEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bookmark,
  BookOpen,
  Clock,
  Download,
  ExternalLink,
  LogIn,
  Trash2,
  Upload,
} from "lucide-react";
import {
  type BookmarkRecord,
  clearAllHistory,
  exportBackup,
  getAllBookmarks,
  getAllHistory,
  importBackup,
  type ReadingHistoryRecord,
  removeHistoryItem,
  toggleBookmark,
} from "@/lib/storage/db";
import { formatRelativeTimeId } from "@/lib/format";
import { NoticeBanner } from "@/components/ui/StatusFeedback";
import { useAuth } from "@/components/providers/AuthProvider";

export function LibraryClient() {
  const { user, authReady, standaloneUrl, signInWithGoogle } = useAuth();
  const [tab, setTab] = useState<"bookmarks" | "history">("bookmarks");
  const [bookmarks, setBookmarks] = useState<BookmarkRecord[]>([]);
  const [history, setHistory] = useState<ReadingHistoryRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function refreshData(uid: string) {
    const [bms, hist] = await Promise.all([
      getAllBookmarks(uid),
      getAllHistory(uid),
    ]);
    setBookmarks(bms);
    setHistory(hist);
    setLoading(false);
  }

  useEffect(() => {
    if (!user) return;
    let active = true;
    Promise.all([getAllBookmarks(user.uid), getAllHistory(user.uid)])
      .then(([bms, hist]) => {
        if (!active) return;
        setBookmarks(bms);
        setHistory(hist);
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const visibleBookmarks = user ? bookmarks : [];
  const visibleHistory = user ? history : [];

  async function handleExport() {
    const activeUser = user ?? (await signInWithGoogle());
    if (!activeUser) return;
    const payload = await exportBackup(activeUser.uid);
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const dateStr = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `baca-manga-backup-${dateStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback("File cadangan JSON berhasil diunduh.");
  }

  async function handleImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const activeUser = user ?? (await signInWithGoogle());
      if (!activeUser) return;
      const text = await file.text();
      const raw = JSON.parse(text);
      const summary = await importBackup(raw, activeUser.uid);
      await refreshData(activeUser.uid);
      setFeedback(
        `Berhasil mengimpor ${summary.bookmarks} bookmark dan ${summary.history} riwayat baca.`
      );
    } catch {
      setFeedback(
        "File backup tidak valid. Pastikan menggunakan file JSON hasil ekspor Baca Manga."
      );
    } finally {
      e.target.value = "";
    }
  }

  async function handleRemoveBookmark(bm: BookmarkRecord) {
    if (!user) return;
    await toggleBookmark(
      {
        mangaId: bm.mangaId,
        title: bm.title,
        coverUrl: bm.coverUrl,
        status: bm.status,
      },
      user.uid
    );
    setBookmarks((prev) => prev.filter((item) => item.mangaId !== bm.mangaId));
  }

  async function handleDeleteHistory(mangaId: string) {
    if (!user) return;
    await removeHistoryItem(mangaId, user.uid);
    setHistory((prev) => prev.filter((item) => item.mangaId !== mangaId));
  }

  async function handleClearHistory() {
    if (!user) return;
    await clearAllHistory(user.uid);
    setHistory([]);
    setFeedback("Seluruh riwayat baca telah dibersihkan.");
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
      {/* Header + Backup Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            Library Saya
          </h1>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            Bookmark dan riwayat baca tersinkronisasi aman dengan akun Google Anda lintas perangkat.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            id="btn-export-backup"
            type="button"
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold hover:bg-[var(--surface-2)] cursor-pointer"
            style={{
              backgroundColor: "var(--surface)",
              borderColor: "var(--border-strong)",
            }}
          >
            <Download className="h-3.5 w-3.5" />
            Ekspor JSON
          </button>

          <button
            id="btn-import-backup"
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-semibold hover:bg-[var(--surface-2)] cursor-pointer"
            style={{
              backgroundColor: "var(--surface)",
              borderColor: "var(--border-strong)",
            }}
          >
            <Upload className="h-3.5 w-3.5" />
            Impor JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={handleImport}
          />
        </div>
      </div>

      {feedback && <NoticeBanner tone="info" message={feedback} />}

      {/* Sign-In Prompt Card when Guest visits Library */}
      {authReady && !user && (
        <div
          className="rounded-2xl border p-8 text-center space-y-4"
          style={{
            backgroundColor: "var(--surface)",
            borderColor: "var(--border)",
          }}
        >
          <LogIn
            className="mx-auto h-8 w-8"
            style={{ color: "var(--accent)" }}
          />
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="text-base font-bold">
              Masuk untuk Menyimpan Bookmark &amp; Riwayat Baca
            </h2>
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Anda tetap bebas membaca semua manga tanpa login. Masuk dengan akun
              Google untuk menyimpan bookmark dan menyinkronkan progres halaman terakhir.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              id="btn-library-google-signin"
              type="button"
              onClick={() => signInWithGoogle()}
              className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-[#f3f1eb] cursor-pointer"
              style={{ backgroundColor: "var(--accent)" }}
            >
              <LogIn className="h-4 w-4" />
              Sign in with Google
            </button>
            {standaloneUrl && (
              <a
                href={standaloneUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border px-4 py-2.5 text-xs font-semibold"
                style={{ borderColor: "var(--border-strong)" }}
              >
                Open in Browser to Sign In
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
        </div>
      )}

      {/* Tabs */}
      {user && (
        <>
          <div
            className="flex items-center justify-between border-b pb-3"
            style={{ borderColor: "var(--border)" }}
          >
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setTab("bookmarks")}
                className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer"
                style={{
                  backgroundColor:
                    tab === "bookmarks" ? "var(--accent)" : "var(--surface)",
                  color: tab === "bookmarks" ? "#f3f1eb" : "var(--text-muted)",
                }}
              >
                <Bookmark className="h-4 w-4" />
                Bookmark ({visibleBookmarks.length})
              </button>
              <button
                type="button"
                onClick={() => setTab("history")}
                className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold cursor-pointer"
                style={{
                  backgroundColor:
                    tab === "history" ? "var(--accent)" : "var(--surface)",
                  color: tab === "history" ? "#f3f1eb" : "var(--text-muted)",
                }}
              >
                <Clock className="h-4 w-4" />
                Riwayat Baca ({visibleHistory.length})
              </button>
            </div>

            {tab === "history" && visibleHistory.length > 0 && (
              <button
                type="button"
                onClick={handleClearHistory}
                className="inline-flex items-center gap-1 text-xs font-semibold hover:text-[var(--accent)] cursor-pointer"
                style={{ color: "var(--text-muted)" }}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus Semua
              </button>
            )}
          </div>

          {loading ? (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-5">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="skeleton aspect-[2/3] rounded-xl" />
              ))}
            </div>
          ) : tab === "bookmarks" ? (
            visibleBookmarks.length === 0 ? (
              <div
                className="rounded-2xl border p-12 text-center space-y-3"
                style={{
                  backgroundColor: "var(--surface)",
                  borderColor: "var(--border)",
                }}
              >
                <Bookmark
                  className="mx-auto h-8 w-8"
                  style={{ color: "var(--text-muted)" }}
                />
                <p className="font-semibold">Belum ada manga di Bookmark.</p>
                <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                  Klik ikon bookmark pada kartu manga untuk menyimpannya di sini.
                </p>
                <Link
                  href="/search"
                  className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold text-[#f3f1eb]"
                  style={{ backgroundColor: "var(--accent)" }}
                >
                  Jelajah Manga
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {visibleBookmarks.map((bm) => (
                  <div
                    key={bm.mangaId}
                    className="manga-card group relative flex flex-col overflow-hidden rounded-xl"
                  >
                    <Link
                      href={`/manga/${encodeURIComponent(bm.mangaId)}`}
                      className="aspect-[2/3] w-full overflow-hidden bg-[var(--surface-2)]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={bm.coverUrl}
                        alt={bm.title}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                        onError={(e) => {
                          e.currentTarget.src = "/cover-placeholder.svg";
                        }}
                      />
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleRemoveBookmark(bm)}
                      aria-label={`Hapus ${bm.title} dari bookmark`}
                      className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-lg bg-[#0e0f12]/80 text-[#f3f1eb] hover:bg-[var(--accent)] cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    <div className="p-3">
                      <Link
                        href={`/manga/${encodeURIComponent(bm.mangaId)}`}
                        className="line-clamp-2 text-sm font-semibold hover:text-[var(--accent)]"
                      >
                        {bm.title}
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : visibleHistory.length === 0 ? (
            <div
              className="rounded-2xl border p-12 text-center space-y-3"
              style={{
                backgroundColor: "var(--surface)",
                borderColor: "var(--border)",
              }}
            >
              <Clock
                className="mx-auto h-8 w-8"
                style={{ color: "var(--text-muted)" }}
              />
              <p className="font-semibold">Riwayat baca masih kosong.</p>
              <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                Progres halaman dan chapter terakhirmu akan otomatis tersimpan saat membaca.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {visibleHistory.map((item) => (
                <div
                  key={item.mangaId}
                  className="manga-card flex items-center gap-4 rounded-xl p-3.5"
                >
                  <Link
                    href={`/manga/${encodeURIComponent(item.mangaId)}`}
                    className="h-20 w-14 shrink-0 overflow-hidden rounded-lg bg-[var(--surface-2)]"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={item.coverUrl}
                      alt={item.title}
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        e.currentTarget.src = "/cover-placeholder.svg";
                      }}
                    />
                  </Link>
                  <div className="min-w-0 flex-1 space-y-1">
                    <Link
                      href={`/manga/${encodeURIComponent(item.mangaId)}`}
                      className="block truncate text-sm font-bold hover:text-[var(--accent)]"
                    >
                      {item.title}
                    </Link>
                    <p
                      className="font-mono text-xs"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Ch. {item.lastChapterNumber || "?"} · Halaman{" "}
                      {item.lastPageIndex + 1}
                      {item.totalPages > 0 ? ` / ${item.totalPages}` : ""} ·{" "}
                      <span className="uppercase">{item.language}</span>
                    </p>
                    <p className="text-[11px]" style={{ color: "var(--text-muted)" }}>
                      Terakhir dibaca{" "}
                      {formatRelativeTimeId(new Date(item.updatedAt).toISOString())}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Link
                      href={`/read/${encodeURIComponent(item.lastChapterId)}?page=${item.lastPageIndex}`}
                      className="inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold text-[#f3f1eb]"
                      style={{ backgroundColor: "var(--accent)" }}
                    >
                      <BookOpen className="h-3.5 w-3.5" />
                      Lanjut
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleDeleteHistory(item.mangaId)}
                      aria-label={`Hapus riwayat ${item.title}`}
                      className="flex h-9 w-9 items-center justify-center rounded-lg border hover:bg-[var(--surface-2)] cursor-pointer"
                      style={{
                        borderColor: "var(--border)",
                        color: "var(--text-muted)",
                      }}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
