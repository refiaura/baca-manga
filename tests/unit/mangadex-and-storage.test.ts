import { describe, expect, it } from "vitest";
import {
  clampPagination,
  isChapterPublished,
  normalizeChapter,
  normalizeMangaSummary,
  pickLocalizedText,
} from "@/lib/providers/mangadex";
import { backupSchema } from "@/lib/storage/db";

describe("MangaDex Normalization & Policy Rules", () => {
  it("clamps pagination to MangaDex hard limits (limit <= 100, offset+limit <= 10000)", () => {
    expect(clampPagination(250, 0)).toEqual({ limit: 100, offset: 0 });
    expect(clampPagination(50, 9980)).toEqual({ limit: 50, offset: 9950 });
    expect(clampPagination(-5, -10)).toEqual({ limit: 1, offset: 0 });
  });

  it("filters future scheduled chapters accurately", () => {
    const now = Date.parse("2026-12-22T12:00:00Z");
    expect(isChapterPublished("2026-12-22T11:59:00Z", now)).toBe(true);
    expect(isChapterPublished("2026-12-22T12:05:00Z", now)).toBe(false);
  });

  it("prioritizes Indonesian description with English fallback", () => {
    expect(
      pickLocalizedText({ en: "English desc", id: "Sinopsis Indonesia" }, ["id", "en"])
    ).toBe("Sinopsis Indonesia");
    expect(
      pickLocalizedText({ en: "English desc" }, ["id", "en"])
    ).toBe("English desc");
  });

  it("normalizes MangaDex manga summary with signed cover proxy URL", () => {
    const summary = normalizeMangaSummary({
      id: "11111111-2222-3333-4444-555555555555",
      attributes: {
        title: { en: "Sample Manga" },
        description: { id: "Cerita petualangan seru" },
        status: "ongoing",
        year: 2024,
        availableTranslatedLanguages: ["id", "en"],
        tags: [
          {
            id: "tag-1",
            attributes: { name: { en: "Action" }, group: "genre" },
          },
        ],
      },
      relationships: [
        {
          id: "cov-1",
          type: "cover_art",
          attributes: { fileName: "abc.jpg" },
        },
        {
          id: "auth-1",
          type: "author",
          attributes: { name: "Oda Sensei" },
        },
      ],
    });

    expect(summary.title).toBe("Sample Manga");
    expect(summary.description).toBe("Cerita petualangan seru");
    expect(summary.coverUrl.startsWith("/api/v1/proxy/image?token=")).toBe(true);
    expect(summary.authors).toEqual(["Oda Sensei"]);
    expect(summary.availableLanguages).toEqual(["id", "en"]);
  });

  it("extracts scanlation group credit on chapters", () => {
    const ch = normalizeChapter({
      id: "ch-1",
      attributes: {
        chapter: "42",
        title: "Pertarungan Akhir",
        translatedLanguage: "id",
        pages: 20,
        publishAt: "2026-12-20T10:00:00Z",
      },
      relationships: [
        { id: "m-1", type: "manga" },
        {
          id: "grp-1",
          type: "scanlation_group",
          attributes: { name: "Nusantara Scans" },
        },
      ],
    });

    expect(ch.mangaId).toBe("m-1");
    expect(ch.scanlationGroups).toEqual([
      { id: "grp-1", name: "Nusantara Scans" },
    ]);
  });

  it("validates local library JSON backup payload schema", () => {
    const valid = backupSchema.safeParse({
      version: 1,
      exportedAt: "2026-12-22T12:00:00Z",
      bookmarks: [
        {
          mangaId: "m-1",
          title: "One Piece",
          coverUrl: "/cover-placeholder.svg",
          status: "ongoing",
          addedAt: 1700000000000,
        },
      ],
      readingHistory: [],
      chapterReadMarks: [],
    });
    expect(valid.success).toBe(true);

    const invalid = backupSchema.safeParse({ version: 2 });
    expect(invalid.success).toBe(false);
  });
});
