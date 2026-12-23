import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { z } from "zod";
import {
  getFirebaseAuth,
  getFirebaseDb,
  handleFirestoreError,
  OperationType,
} from "@/lib/firebase/client";

export interface BookmarkRecord {
  ownerId: string;
  mangaId: string;
  title: string;
  coverUrl: string;
  status: string;
  addedAt: number;
}

export interface ReadingHistoryRecord {
  ownerId: string;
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
  ownerId: string;
  chapterId: string;
  mangaId: string;
  readAt: number;
}

export const backupSchema = z.object({
  version: z.literal(1),
  exportedAt: z.string(),
  bookmarks: z.array(
    z.object({
      mangaId: z.string().min(1).max(128),
      title: z.string().max(300),
      coverUrl: z.string().max(2048),
      status: z.string().max(40).default("unknown"),
      addedAt: z.number().int().min(0).max(8640000000000000),
    })
  ),
  readingHistory: z.array(
    z.object({
      mangaId: z.string().min(1).max(128),
      title: z.string().max(300),
      coverUrl: z.string().max(2048),
      lastChapterId: z.string().min(1).max(128),
      lastChapterNumber: z.string().max(40),
      lastPageIndex: z.number().int().min(0).max(10000),
      totalPages: z.number().int().min(0).max(10000),
      language: z.string().max(16),
      updatedAt: z.number().int().min(0).max(8640000000000000),
    })
  ),
  chapterReadMarks: z
    .array(
      z.object({
        chapterId: z.string().min(1).max(128),
        mangaId: z.string().min(1).max(128),
        readAt: z.number().int().min(0).max(8640000000000000),
      })
    )
    .default([]),
});

export type BackupPayload = z.infer<typeof backupSchema>;

function currentUid(): string | null {
  if (typeof window === "undefined") return null;
  return getFirebaseAuth().currentUser?.uid ?? null;
}

function makeScopedId(uid: string, itemId: string): string {
  const safeItem = itemId.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128);
  return `${uid}_${safeItem}`;
}

function clampString(value: string, maxLen: number): string {
  return value.slice(0, maxLen);
}

export async function toggleBookmark(
  item: Omit<BookmarkRecord, "ownerId" | "addedAt">,
  explicitUid?: string
): Promise<boolean> {
  const uid = explicitUid || currentUid();
  if (!uid) {
    throw new Error("AUTH_REQUIRED");
  }

  const db = getFirebaseDb();
  const docId = makeScopedId(uid, item.mangaId);
  const path = `bookmarks/${docId}`;
  const ref = doc(db, "bookmarks", docId);

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await deleteDoc(ref);
      return false;
    }

    const record: BookmarkRecord = {
      ownerId: uid,
      mangaId: clampString(item.mangaId, 128),
      title: clampString(item.title, 300),
      coverUrl: clampString(item.coverUrl, 2048),
      status: clampString(item.status || "unknown", 40),
      addedAt: Date.now(),
    };
    await setDoc(ref, record);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function isBookmarked(
  mangaId: string,
  explicitUid?: string
): Promise<boolean> {
  const uid = explicitUid || currentUid();
  if (!uid) return false;

  const db = getFirebaseDb();
  const docId = makeScopedId(uid, mangaId);
  const path = `bookmarks/${docId}`;
  try {
    const snap = await getDoc(doc(db, "bookmarks", docId));
    return snap.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function getAllBookmarks(
  explicitUid?: string
): Promise<BookmarkRecord[]> {
  const uid = explicitUid || currentUid();
  if (!uid) return [];

  const db = getFirebaseDb();
  try {
    const q = query(collection(db, "bookmarks"), where("ownerId", "==", uid));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as BookmarkRecord)
      .sort((a, b) => b.addedAt - a.addedAt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "bookmarks");
  }
}

export async function saveReadingProgress(
  record: Omit<ReadingHistoryRecord, "ownerId" | "updatedAt">,
  explicitUid?: string
): Promise<void> {
  const uid = explicitUid || currentUid();
  if (!uid) return;

  const db = getFirebaseDb();
  const now = Date.now();
  const historyDocId = makeScopedId(uid, record.mangaId);
  const markDocId = makeScopedId(uid, record.lastChapterId);

  const historyPayload: ReadingHistoryRecord = {
    ownerId: uid,
    mangaId: clampString(record.mangaId, 128),
    title: clampString(record.title, 300),
    coverUrl: clampString(record.coverUrl, 2048),
    lastChapterId: clampString(record.lastChapterId, 128),
    lastChapterNumber: clampString(record.lastChapterNumber || "Oneshot", 40),
    lastPageIndex: Math.max(0, Math.min(10000, Math.floor(record.lastPageIndex))),
    totalPages: Math.max(0, Math.min(10000, Math.floor(record.totalPages))),
    language: clampString(record.language || "id", 16),
    updatedAt: now,
  };

  const markPayload: ChapterReadMark = {
    ownerId: uid,
    chapterId: clampString(record.lastChapterId, 128),
    mangaId: clampString(record.mangaId, 128),
    readAt: now,
  };

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, "readingHistory", historyDocId), historyPayload);
    batch.set(doc(db, "chapterReadMarks", markDocId), markPayload);
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `readingHistory/${historyDocId}`);
  }
}

export async function getAllHistory(
  explicitUid?: string
): Promise<ReadingHistoryRecord[]> {
  const uid = explicitUid || currentUid();
  if (!uid) return [];

  const db = getFirebaseDb();
  try {
    const q = query(
      collection(db, "readingHistory"),
      where("ownerId", "==", uid)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as ReadingHistoryRecord)
      .sort((a, b) => b.updatedAt - a.updatedAt);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "readingHistory");
  }
}

export async function getMangaHistory(
  mangaId: string,
  explicitUid?: string
): Promise<ReadingHistoryRecord | undefined> {
  const uid = explicitUid || currentUid();
  if (!uid) return undefined;

  const db = getFirebaseDb();
  const docId = makeScopedId(uid, mangaId);
  try {
    const snap = await getDoc(doc(db, "readingHistory", docId));
    return snap.exists() ? (snap.data() as ReadingHistoryRecord) : undefined;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `readingHistory/${docId}`);
  }
}

export async function getReadChapterIds(
  mangaId: string,
  explicitUid?: string
): Promise<Set<string>> {
  const uid = explicitUid || currentUid();
  if (!uid) return new Set();

  const db = getFirebaseDb();
  try {
    const q = query(
      collection(db, "chapterReadMarks"),
      where("ownerId", "==", uid),
      where("mangaId", "==", mangaId)
    );
    const snap = await getDocs(q);
    return new Set(
      snap.docs.map((d) => (d.data() as ChapterReadMark).chapterId)
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "chapterReadMarks");
  }
}

export async function removeHistoryItem(
  mangaId: string,
  explicitUid?: string
): Promise<void> {
  const uid = explicitUid || currentUid();
  if (!uid) return;

  const db = getFirebaseDb();
  const docId = makeScopedId(uid, mangaId);
  try {
    await deleteDoc(doc(db, "readingHistory", docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `readingHistory/${docId}`);
  }
}

export async function clearAllHistory(explicitUid?: string): Promise<void> {
  const uid = explicitUid || currentUid();
  if (!uid) return;

  const db = getFirebaseDb();
  try {
    const q = query(
      collection(db, "readingHistory"),
      where("ownerId", "==", uid)
    );
    const snap = await getDocs(q);
    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, "readingHistory");
  }
}

export async function exportBackup(explicitUid?: string): Promise<BackupPayload> {
  const uid = explicitUid || currentUid();
  if (!uid) {
    throw new Error("AUTH_REQUIRED");
  }

  const db = getFirebaseDb();
  try {
    const [bmSnap, histSnap, markSnap] = await Promise.all([
      getDocs(query(collection(db, "bookmarks"), where("ownerId", "==", uid))),
      getDocs(
        query(collection(db, "readingHistory"), where("ownerId", "==", uid))
      ),
      getDocs(
        query(collection(db, "chapterReadMarks"), where("ownerId", "==", uid))
      ),
    ]);

    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      bookmarks: bmSnap.docs.map((d) => {
        const data = d.data() as BookmarkRecord;
        return {
          mangaId: data.mangaId,
          title: data.title,
          coverUrl: data.coverUrl,
          status: data.status,
          addedAt: data.addedAt,
        };
      }),
      readingHistory: histSnap.docs.map((d) => {
        const data = d.data() as ReadingHistoryRecord;
        return {
          mangaId: data.mangaId,
          title: data.title,
          coverUrl: data.coverUrl,
          lastChapterId: data.lastChapterId,
          lastChapterNumber: data.lastChapterNumber,
          lastPageIndex: data.lastPageIndex,
          totalPages: data.totalPages,
          language: data.language,
          updatedAt: data.updatedAt,
        };
      }),
      chapterReadMarks: markSnap.docs.map((d) => {
        const data = d.data() as ChapterReadMark;
        return {
          chapterId: data.chapterId,
          mangaId: data.mangaId,
          readAt: data.readAt,
        };
      }),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, "bookmarks");
  }
}

export async function importBackup(
  rawJson: unknown,
  explicitUid?: string
): Promise<{ bookmarks: number; history: number; readMarks: number }> {
  const uid = explicitUid || currentUid();
  if (!uid) {
    throw new Error("AUTH_REQUIRED");
  }

  const parsed = backupSchema.parse(rawJson);
  const db = getFirebaseDb();

  try {
    const batch = writeBatch(db);
    for (const bm of parsed.bookmarks.slice(0, 150)) {
      const id = makeScopedId(uid, bm.mangaId);
      batch.set(doc(db, "bookmarks", id), { ...bm, ownerId: uid });
    }
    for (const h of parsed.readingHistory.slice(0, 150)) {
      const id = makeScopedId(uid, h.mangaId);
      batch.set(doc(db, "readingHistory", id), { ...h, ownerId: uid });
    }
    for (const m of parsed.chapterReadMarks.slice(0, 150)) {
      const id = makeScopedId(uid, m.chapterId);
      batch.set(doc(db, "chapterReadMarks", id), { ...m, ownerId: uid });
    }
    await batch.commit();

    return {
      bookmarks: Math.min(150, parsed.bookmarks.length),
      history: Math.min(150, parsed.readingHistory.length),
      readMarks: Math.min(150, parsed.chapterReadMarks.length),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, "bookmarks");
  }
}
