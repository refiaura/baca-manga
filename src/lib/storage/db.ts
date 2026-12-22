import Dexie, { type Table } from "dexie";
import { z } from "zod";

export interface BookmarkRecord {
  mangaId: string;
  title: string;
  coverUrl: string;
  status: string;
  addedAt: number;
}

export interface ReadingHistoryRecord {
  mangaId: string;
  title: string;
  coverUrl: string;
  lastChapterId: string;
  lastChapterNumber: string;
  lastPageIndex: number;
  totalPages: number;
  language: string;
  updatedAt: number;
}

export interface ChapterReadMark {
  chapterId: string;
  mangaId: string;
  readAt: number;
}

class BacaMangaDatabase extends Dexie {
  bookmarks!: Table<BookmarkRecord, string>;
  readingHistory!: Table<ReadingHistoryRecord, string>;
  chapterReadMarks!: Table<ChapterReadMark, string>;

  constructor() {
    super("baca-manga-db");
    this.version(1).stores({
      bookmarks: "mangaId, addedAt",
      readingHistory: "mangaId, updatedAt",
      chapterReadMarks: "chapterId, mangaId, readAt",
    });
  }
}

export const db = new BacaMangaDatabase();

export const backupSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string(),
  bookmarks: z.array(
    z.object({
      mangaId: z.string().min(1),
      title: z.string(),
      coverUrl: z.string(),
      status: z.string().default("unknown"),
      addedAt: z.number(),
    })
  ),
  readingHistory: z.array(
    z.object({
      mangaId: z.string().min(1),
      title: z.string(),
      coverUrl: z.string(),
      lastChapterId: z.string().min(1),
      lastChapterNumber: z.string(),
      lastPageIndex: z.number().int().min(0),
      totalPages: z.number().int().min(0),
      language: z.string(),
      updatedAt: z.number(),
    })
  ),
  chapterReadMarks: z
    .array(
      z.object({
        chapterId: z.string().min(1),
        mangaId: z.string().min(1),
        readAt: z.number(),
      })
    )
    .default([]),
});

export type BackupPayload = z.infer<typeof backupSchema>;

export async function toggleBookmark(item: Omit<BookmarkRecord, "addedAt">): Promise<boolean> {
  const existing = await db.bookmarks.get(item.mangaId);
  if (existing) {
    await db.bookmarks.delete(item.mangaId);
    return false;
  }
  await db.bookmarks.put({
    ...item,
    addedAt: Date.now(),
  });
  return true;
}

export async function isBookmarked(mangaId: string): Promise<boolean> {
  return Boolean(await db.bookmarks.get(mangaId));
}

export async function getAllBookmarks(): Promise<BookmarkRecord[]> {
  return db.bookmarks.orderBy("addedAt").reverse().toArray();
}

export async function saveReadingProgress(
  record: Omit<ReadingHistoryRecord, "updatedAt">
): Promise<void> {
  const now = Date.now();
  await db.transaction("rw", db.readingHistory, db.chapterReadMarks, async () => {
    await db.readingHistory.put({
      ...record,
      updatedAt: now,
    });
    await db.chapterReadMarks.put({
      chapterId: record.lastChapterId,
      mangaId: record.mangaId,
      readAt: now,
    });
  });
}

export async function getAllHistory(): Promise<ReadingHistoryRecord[]> {
  return db.readingHistory.orderBy("updatedAt").reverse().toArray();
}

export async function getMangaHistory(
  mangaId: string
): Promise<ReadingHistoryRecord | undefined> {
  return db.readingHistory.get(mangaId);
}

export async function getReadChapterIds(mangaId: string): Promise<Set<string>> {
  const rows = await db.chapterReadMarks
    .where("mangaId")
    .equals(mangaId)
    .toArray();
  return new Set(rows.map((r) => r.chapterId));
}

export async function removeHistoryItem(mangaId: string): Promise<void> {
  await db.readingHistory.delete(mangaId);
}

export async function clearAllHistory(): Promise<void> {
  await db.readingHistory.clear();
}

export async function exportBackup(): Promise<BackupPayload> {
  const [bookmarks, readingHistory, chapterReadMarks] = await Promise.all([
    db.bookmarks.toArray(),
    db.readingHistory.toArray(),
    db.chapterReadMarks.toArray(),
  ]);

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    bookmarks,
    readingHistory,
    chapterReadMarks,
  };
}

export async function importBackup(
  rawJson: unknown,
  mode: "merge" | "replace" = "merge"
): Promise<{ bookmarks: number; history: number; readMarks: number }> {
  const parsed = backupSchema.parse(rawJson);

  await db.transaction(
    "rw",
    db.bookmarks,
    db.readingHistory,
    db.chapterReadMarks,
    async () => {
      if (mode === "replace") {
        await db.bookmarks.clear();
        await db.readingHistory.clear();
        await db.chapterReadMarks.clear();
      }

      if (parsed.bookmarks.length > 0) {
        await db.bookmarks.bulkPut(parsed.bookmarks);
      }
      if (parsed.readingHistory.length > 0) {
        await db.readingHistory.bulkPut(parsed.readingHistory);
      }
      if (parsed.chapterReadMarks.length > 0) {
        await db.chapterReadMarks.bulkPut(parsed.chapterReadMarks);
      }
    }
  );

  return {
    bookmarks: parsed.bookmarks.length,
    history: parsed.readingHistory.length,
    readMarks: parsed.chapterReadMarks.length,
  };
}
