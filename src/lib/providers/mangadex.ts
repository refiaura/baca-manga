import { buildImageProxyUrl } from "@/lib/security/image-token";
import { TokenBucketRateLimiter } from "@/lib/resilience/rate-limiter";
import {
  BlockedGroupError,
  ChapterItem,
  ImageQuality,
  MangaDetail,
  MangaSearchParams,
  MangaStatus,
  MangaSummary,
  MangaTag,
  PaginatedResult,
  ScanlationGroup,
  UpstreamHttpError,
} from "./types";

const MANGADEX_API_BASE = "https://api.mangadex.org";
const MANGADEX_UPLOADS_BASE = "https://uploads.mangadex.org";
const MANGADEX_REPORT_URL = "https://api.mangadex.network/report";
const REQUEST_TIMEOUT_MS = 8500;

export function getMangaDexUserAgent(): string {
  return (
    process.env.MANGADEX_USER_AGENT ||
    "BacaManga/1.0 (+https://github.com/refiaura/baca-manga)"
  );
}

export function getBlockedGroupIds(): Set<string> {
  const raw = process.env.MANGADEX_BLOCKED_GROUPS || "";
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

interface MangaDexRelationship {
  id: string;
  type: string;
  attributes?: Record<string, unknown>;
}

interface MangaDexTagRaw {
  id: string;
  attributes?: {
    name?: Record<string, string>;
    group?: string;
  };
}

interface MangaDexMangaRaw {
  id: string;
  attributes: {
    title?: Record<string, string>;
    altTitles?: Record<string, string>[];
    description?: Record<string, string>;
    status?: string;
    year?: number | null;
    contentRating?: string;
    originalLanguage?: string;
    lastChapter?: string | null;
    lastVolume?: string | null;
    availableTranslatedLanguages?: (string | null)[];
    tags?: MangaDexTagRaw[];
  };
  relationships?: MangaDexRelationship[];
}

interface MangaDexChapterRaw {
  id: string;
  attributes: {
    volume?: string | null;
    chapter?: string | null;
    title?: string | null;
    translatedLanguage?: string;
    pages?: number;
    publishAt?: string;
    readableAt?: string;
    externalUrl?: string | null;
  };
  relationships?: MangaDexRelationship[];
}

interface MangaDexAtHomeRaw {
  result: string;
  baseUrl: string;
  chapter: {
    hash: string;
    data: string[];
    dataSaver: string[];
  };
}

export function pickLocalizedText(
  map: Record<string, string> | undefined,
  preferredOrder: string[] = ["id", "en", "ja-ro", "ja"]
): string {
  if (!map) return "";
  for (const lang of preferredOrder) {
    const val = map[lang];
    if (val && val.trim().length > 0) return val.trim();
  }
  const first = Object.values(map).find((v) => v && v.trim().length > 0);
  return first ? first.trim() : "";
}

function normalizeStatus(raw?: string): MangaStatus {
  if (
    raw === "ongoing" ||
    raw === "completed" ||
    raw === "hiatus" ||
    raw === "cancelled"
  ) {
    return raw;
  }
  return "unknown";
}

function extractCoverProxyUrl(manga: MangaDexMangaRaw, size: "256" | "512" = "512"): string {
  const coverRel = manga.relationships?.find((r) => r.type === "cover_art");
  const fileName =
    typeof coverRel?.attributes?.fileName === "string"
      ? coverRel.attributes.fileName
      : null;

  if (!fileName) {
    return "/cover-placeholder.svg";
  }

  const upstream = `${MANGADEX_UPLOADS_BASE}/covers/${manga.id}/${fileName}.${size}.jpg`;
  return buildImageProxyUrl(upstream, 6 * 60 * 60, false);
}

function extractRelNames(manga: MangaDexMangaRaw, type: "author" | "artist"): string[] {
  const names = (manga.relationships ?? [])
    .filter((r) => r.type === type)
    .map((r) => (typeof r.attributes?.name === "string" ? r.attributes.name : ""))
    .filter(Boolean);
  return Array.from(new Set(names));
}

export function normalizeMangaSummary(raw: MangaDexMangaRaw): MangaSummary {
  const title =
    pickLocalizedText(raw.attributes.title, ["en", "id", "ja-ro", "ja"]) ||
    "Judul Tidak Diketahui";

  const altTitles = (raw.attributes.altTitles ?? [])
    .flatMap((entry) => Object.values(entry))
    .filter((t): t is string => Boolean(t && t.trim() && t.trim() !== title))
    .slice(0, 6);

  const description = pickLocalizedText(raw.attributes.description, ["id", "en"]);

  const availableLanguages = Array.from(
    new Set(
      (raw.attributes.availableTranslatedLanguages ?? []).filter(
        (l): l is string => typeof l === "string" && l.length > 0
      )
    )
  );

  const tags: MangaTag[] = (raw.attributes.tags ?? []).map((t) => ({
    id: t.id,
    name: pickLocalizedText(t.attributes?.name, ["en", "id"]) || "Tag",
    group: t.attributes?.group || "genre",
  }));

  return {
    id: raw.id,
    source: "mangadex",
    title,
    altTitles,
    description,
    coverUrl: extractCoverProxyUrl(raw, "512"),
    status: normalizeStatus(raw.attributes.status),
    year: raw.attributes.year ?? null,
    contentRating: raw.attributes.contentRating ?? "safe",
    availableLanguages,
    rating: null,
    follows: null,
    tags,
    authors: extractRelNames(raw, "author"),
    readable: true,
  };
}

export function normalizeChapter(raw: MangaDexChapterRaw, fallbackMangaId = ""): ChapterItem {
  const mangaRel = raw.relationships?.find((r) => r.type === "manga");
  const groups: ScanlationGroup[] = (raw.relationships ?? [])
    .filter((r) => r.type === "scanlation_group")
    .map((r) => ({
      id: r.id,
      name:
        typeof r.attributes?.name === "string" && r.attributes.name.trim()
          ? r.attributes.name.trim()
          : "Scanlation Group",
    }));

  return {
    id: raw.id,
    mangaId: mangaRel?.id || fallbackMangaId,
    volume: raw.attributes.volume ?? null,
    chapter: raw.attributes.chapter ?? null,
    title: raw.attributes.title?.trim() || null,
    language: raw.attributes.translatedLanguage || "en",
    pagesCount: raw.attributes.pages ?? 0,
    publishAt: raw.attributes.publishAt || raw.attributes.readableAt || new Date().toISOString(),
    scanlationGroups: groups,
    externalUrl: raw.attributes.externalUrl ?? null,
  };
}

export function isChapterPublished(publishAtIso: string, nowMs = Date.now()): boolean {
  const ts = Date.parse(publishAtIso);
  if (Number.isNaN(ts)) return true;
  return ts <= nowMs;
}

export function clampPagination(limit = 20, offset = 0): { limit: number; offset: number } {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const maxOffset = Math.max(0, 10_000 - safeLimit);
  const safeOffset = Math.max(0, Math.min(maxOffset, Math.floor(offset)));
  return { limit: safeLimit, offset: safeOffset };
}

export class MangaDexAdapter {
  private readonly globalLimiter: TokenBucketRateLimiter;
  private readonly atHomeLimiter: TokenBucketRateLimiter;

  constructor(
    globalLimiter: TokenBucketRateLimiter,
    atHomeLimiter: TokenBucketRateLimiter
  ) {
    this.globalLimiter = globalLimiter;
    this.atHomeLimiter = atHomeLimiter;
  }

  private async requestJson<T>(
    pathWithQuery: string,
    useAtHomeLimiter = false
  ): Promise<T> {
    await this.globalLimiter.acquire();
    if (useAtHomeLimiter) {
      await this.atHomeLimiter.acquire();
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(`${MANGADEX_API_BASE}${pathWithQuery}`, {
        method: "GET",
        headers: {
          Accept: "application/json",
          "User-Agent": getMangaDexUserAgent(),
        },
        signal: controller.signal,
        cache: "no-store",
      });

      const upstreamReqId = response.headers.get("x-request-id") ?? undefined;

      if (response.status === 429 || response.status === 403) {
        const retryAfterHeader = response.headers.get("retry-after");
        const parsedRetry = retryAfterHeader ? Number(retryAfterHeader) : NaN;
        const retrySeconds =
          Number.isFinite(parsedRetry) && parsedRetry > 0
            ? Math.min(120, Math.ceil(parsedRetry))
            : 30;

        this.globalLimiter.triggerCooldown(retrySeconds * 1000);
        if (useAtHomeLimiter) {
          this.atHomeLimiter.triggerCooldown(retrySeconds * 1000);
        }

        console.error(
          `[MangaDex] HTTP ${response.status} on ${pathWithQuery} (X-Request-ID: ${upstreamReqId ?? "n/a"}, cooldown: ${retrySeconds}s)`
        );

        throw new UpstreamHttpError(
          "mangadex",
          response.status,
          "Server MangaDex sedang membatasi permintaan sementara.",
          upstreamReqId,
          retrySeconds
        );
      }

      if (!response.ok) {
        let detail = `MangaDex HTTP ${response.status}`;
        try {
          const errJson = (await response.json()) as {
            errors?: { title?: string; detail?: string }[];
          };
          const firstErr = errJson.errors?.[0];
          if (firstErr?.detail || firstErr?.title) {
            detail = [firstErr.title, firstErr.detail].filter(Boolean).join(": ");
          }
        } catch {
          // Ignore non-JSON error body
        }

        console.error(
          `[MangaDex] Error ${response.status} on ${pathWithQuery} (X-Request-ID: ${upstreamReqId ?? "n/a"}): ${detail}`
        );

        throw new UpstreamHttpError(
          "mangadex",
          response.status,
          detail,
          upstreamReqId
        );
      }

      return (await response.json()) as T;
    } catch (error) {
      if (error instanceof UpstreamHttpError) throw error;
      if ((error as Error)?.name === "AbortError") {
        throw new UpstreamHttpError(
          "mangadex",
          504,
          "Koneksi ke MangaDex melewati batas waktu (timeout)."
        );
      }
      throw new UpstreamHttpError(
        "mangadex",
        502,
        `Gagal terhubung ke MangaDex: ${(error as Error)?.message ?? "unknown"}`
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async searchManga(params: MangaSearchParams): Promise<PaginatedResult<MangaSummary>> {
    const { limit, offset } = clampPagination(params.limit ?? 20, params.offset ?? 0);
    const qs = new URLSearchParams();
    qs.set("limit", String(limit));
    qs.set("offset", String(offset));
    qs.append("includes[]", "cover_art");
    qs.append("includes[]", "author");
    qs.append("contentRating[]", "safe");
    qs.append("contentRating[]", "suggestive");
    qs.set("hasAvailableChapters", "true");

    if (params.q && params.q.trim().length > 0) {
      qs.set("title", params.q.trim());
    }

    if (params.lang && params.lang !== "all") {
      qs.append("availableTranslatedLanguage[]", params.lang);
    } else {
      qs.append("availableTranslatedLanguage[]", "id");
      qs.append("availableTranslatedLanguage[]", "en");
    }

    if (params.status && params.status !== "all") {
      qs.append("status[]", params.status);
    }

    for (const tagId of params.tags ?? []) {
      if (tagId.trim()) qs.append("includedTags[]", tagId.trim());
    }

    switch (params.sort) {
      case "latest":
        qs.set("order[latestUploadedChapter]", "desc");
        break;
      case "rating":
        qs.set("order[rating]", "desc");
        break;
      case "newest":
        qs.set("order[createdAt]", "desc");
        break;
      case "relevance":
        if (params.q?.trim()) {
          qs.set("order[relevance]", "desc");
        } else {
          qs.set("order[followedCount]", "desc");
        }
        break;
      case "popular":
      default:
        qs.set("order[followedCount]", "desc");
        break;
    }

    const payload = await this.requestJson<{
      data: MangaDexMangaRaw[];
      total: number;
      limit: number;
      offset: number;
    }>(`/manga?${qs.toString()}`);

    const items = payload.data.map(normalizeMangaSummary);

    return {
      items,
      total: payload.total ?? items.length,
      limit: payload.limit ?? limit,
      offset: payload.offset ?? offset,
    };
  }

  async getLatestUpdates(
    lang: string = "id",
    limit = 16
  ): Promise<MangaSummary[]> {
    const safeLimit = Math.max(1, Math.min(40, limit));
    const qs = new URLSearchParams();
    qs.set("limit", String(Math.min(100, safeLimit * 3)));
    qs.append("contentRating[]", "safe");
    qs.append("contentRating[]", "suggestive");
    qs.set("order[publishAt]", "desc");
    qs.set("includeEmptyPages", "0");
    if (lang !== "all") {
      qs.append("translatedLanguage[]", lang);
    } else {
      qs.append("translatedLanguage[]", "id");
      qs.append("translatedLanguage[]", "en");
    }

    const chapterFeed = await this.requestJson<{ data: MangaDexChapterRaw[] }>(
      `/chapter?${qs.toString()}`
    );

    const blockedGroups = getBlockedGroupIds();
    const now = Date.now();
    const latestByManga = new Map<
      string,
      { chapterLabel: string; publishAt: string; lang: string }
    >();

    for (const ch of chapterFeed.data) {
      const normalized = normalizeChapter(ch);
      if (!normalized.mangaId) continue;
      if (!isChapterPublished(normalized.publishAt, now)) continue;
      if (normalized.scanlationGroups.some((g) => blockedGroups.has(g.id))) continue;

      if (!latestByManga.has(normalized.mangaId)) {
        const chLabel = normalized.chapter
          ? `Ch. ${normalized.chapter}`
          : normalized.title || "Oneshot";
        latestByManga.set(normalized.mangaId, {
          chapterLabel: chLabel,
          publishAt: normalized.publishAt,
          lang: normalized.language,
        });
      }

      if (latestByManga.size >= safeLimit) break;
    }

    const mangaIds = Array.from(latestByManga.keys());
    if (mangaIds.length === 0) return [];

    // Single batched lookup (never N+1!)
    const mangaQs = new URLSearchParams();
    mangaQs.set("limit", String(mangaIds.length));
    mangaQs.append("includes[]", "cover_art");
    mangaQs.append("includes[]", "author");
    mangaQs.append("contentRating[]", "safe");
    mangaQs.append("contentRating[]", "suggestive");
    for (const id of mangaIds) {
      mangaQs.append("ids[]", id);
    }

    const mangaResp = await this.requestJson<{ data: MangaDexMangaRaw[] }>(
      `/manga?${mangaQs.toString()}`
    );

    const mangaMap = new Map<string, MangaSummary>();
    for (const raw of mangaResp.data) {
      mangaMap.set(raw.id, normalizeMangaSummary(raw));
    }

    const ordered: MangaSummary[] = [];
    for (const id of mangaIds) {
      const item = mangaMap.get(id);
      const latest = latestByManga.get(id);
      if (item && latest) {
        ordered.push({
          ...item,
          latestChapterLabel: latest.chapterLabel,
          latestChapterAt: latest.publishAt,
          latestChapterLang: latest.lang,
        });
      }
    }

    return ordered;
  }

  async getMangaDetail(mangaId: string): Promise<MangaDetail> {
    const qs = new URLSearchParams();
    qs.append("includes[]", "cover_art");
    qs.append("includes[]", "author");
    qs.append("includes[]", "artist");

    const resp = await this.requestJson<{ data: MangaDexMangaRaw }>(
      `/manga/${encodeURIComponent(mangaId)}?${qs.toString()}`
    );

    const base = normalizeMangaSummary(resp.data);

    let rating: number | null = null;
    let follows: number | null = null;
    try {
      const stats = await this.requestJson<{
        statistics?: Record<
          string,
          { rating?: { bayesian?: number; average?: number }; follows?: number }
        >;
      }>(`/statistics/manga/${encodeURIComponent(mangaId)}`);
      const stat = stats.statistics?.[mangaId];
      const rawRating = stat?.rating?.bayesian ?? stat?.rating?.average ?? null;
      rating = rawRating ? Number(rawRating.toFixed(2)) : null;
      follows = stat?.follows ?? null;
    } catch {
      // Statistics are non-critical
    }

    return {
      ...base,
      rating,
      follows,
      artists: extractRelNames(resp.data, "artist"),
      originalLanguage: resp.data.attributes.originalLanguage ?? null,
      lastChapter: resp.data.attributes.lastChapter ?? null,
      lastVolume: resp.data.attributes.lastVolume ?? null,
      enrichment: null,
    };
  }

  async getMangaChapters(
    mangaId: string,
    options: {
      lang?: string;
      order?: "asc" | "desc";
      limit?: number;
      offset?: number;
    } = {}
  ): Promise<PaginatedResult<ChapterItem>> {
    const { limit, offset } = clampPagination(options.limit ?? 100, options.offset ?? 0);
    const qs = new URLSearchParams();
    qs.set("limit", String(limit));
    qs.set("offset", String(offset));
    qs.append("includes[]", "scanlation_group");
    qs.append("contentRating[]", "safe");
    qs.append("contentRating[]", "suggestive");
    qs.set("order[volume]", options.order === "asc" ? "asc" : "desc");
    qs.set("order[chapter]", options.order === "asc" ? "asc" : "desc");
    qs.set("includeEmptyPages", "0");

    if (options.lang && options.lang !== "all") {
      qs.append("translatedLanguage[]", options.lang);
    } else {
      qs.append("translatedLanguage[]", "id");
      qs.append("translatedLanguage[]", "en");
    }

    const resp = await this.requestJson<{
      data: MangaDexChapterRaw[];
      total: number;
      limit: number;
      offset: number;
    }>(`/manga/${encodeURIComponent(mangaId)}/feed?${qs.toString()}`);

    const blockedGroups = getBlockedGroupIds();
    const now = Date.now();

    const items = resp.data
      .map((c) => normalizeChapter(c, mangaId))
      .filter((c) => isChapterPublished(c.publishAt, now))
      .filter((c) => !c.scanlationGroups.some((g) => blockedGroups.has(g.id)));

    return {
      items,
      total: resp.total ?? items.length,
      limit: resp.limit ?? limit,
      offset: resp.offset ?? offset,
    };
  }

  async getChapterMeta(chapterId: string): Promise<ChapterItem> {
    const qs = new URLSearchParams();
    qs.append("includes[]", "scanlation_group");
    qs.append("includes[]", "manga");

    const resp = await this.requestJson<{ data: MangaDexChapterRaw }>(
      `/chapter/${encodeURIComponent(chapterId)}?${qs.toString()}`
    );

    const chapter = normalizeChapter(resp.data);
    const blockedGroups = getBlockedGroupIds();
    if (chapter.scanlationGroups.some((g) => blockedGroups.has(g.id))) {
      throw new BlockedGroupError();
    }

    return chapter;
  }

  async getAtHomePages(
    chapterId: string,
    quality: ImageQuality = "data-saver"
  ): Promise<{
    expiresAt: number;
    pages: { index: number; proxyUrl: string; filename: string }[];
  }> {
    const resp = await this.requestJson<MangaDexAtHomeRaw>(
      `/at-home/server/${encodeURIComponent(chapterId)}`,
      true
    );

    const baseUrl = resp.baseUrl.replace(/\/+$/, "");
    const hash = resp.chapter.hash;
    const files =
      quality === "data" && resp.chapter.data.length > 0
        ? resp.chapter.data
        : resp.chapter.dataSaver.length > 0
          ? resp.chapter.dataSaver
          : resp.chapter.data;

    const qualitySegment =
      quality === "data" && resp.chapter.data.length > 0
        ? "data"
        : resp.chapter.dataSaver.length > 0
          ? "data-saver"
          : "data";

    const isThirdPartyAtHome = !baseUrl.includes("mangadex.org");

    const pages = files.map((filename, index) => {
      const upstreamUrl = `${baseUrl}/${qualitySegment}/${hash}/${filename}`;
      return {
        index,
        filename,
        proxyUrl: buildImageProxyUrl(upstreamUrl, 14 * 60, isThirdPartyAtHome),
      };
    });

    return {
      // MangaDex guarantees 15 min validity; mark 14 min to refresh proactively
      expiresAt: Date.now() + 14 * 60 * 1000,
      pages,
    };
  }

  async getTags(): Promise<MangaTag[]> {
    const resp = await this.requestJson<{ data: MangaDexTagRaw[] }>("/manga/tag");
    return resp.data
      .map((t) => ({
        id: t.id,
        name: pickLocalizedText(t.attributes?.name, ["en", "id"]) || "Tag",
        group: t.attributes?.group || "genre",
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
}

export function reportAtHomeDelivery(payload: {
  url: string;
  success: boolean;
  cached: boolean;
  bytes: number;
  duration: number;
}): void {
  // Fire-and-forget telemetry per MangaDex@Home spec
  fetch(MANGADEX_REPORT_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": getMangaDexUserAgent(),
    },
    body: JSON.stringify(payload),
  }).catch(() => {
    // Telemetry failure must never affect image serving
  });
}
