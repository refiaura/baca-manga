import crypto from "crypto";
import { SwrCache } from "@/lib/resilience/cache";
import { CircuitBreaker, CircuitOpenError } from "@/lib/resilience/circuit-breaker";
import {
  RateLimitCooldownError,
  SingleflightCoalescer,
  TokenBucketRateLimiter,
} from "@/lib/resilience/rate-limiter";
import { AniListAdapter } from "./anilist";
import { JikanAdapter } from "./jikan";
import { MangaDexAdapter } from "./mangadex";
import {
  ApiEnvelope,
  BlockedGroupError,
  ChapterItem,
  ChapterPages,
  ImageQuality,
  MangaDetail,
  MangaSearchParams,
  MangaSource,
  MangaSummary,
  MangaTag,
  MetadataEnrichment,
  PaginatedResult,
  UpstreamHttpError,
} from "./types";

const FIVE_MIN = 5 * 60 * 1000;
const TEN_MIN = 10 * 60 * 1000;
const THIRTY_MIN = 30 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;
const ONE_DAY = 24 * 60 * 60 * 1000;

export function makeRequestId(): string {
  return `req_${crypto.randomBytes(5).toString("hex")}`;
}

function isCircuitTrippingError(error: unknown): boolean {
  if (error instanceof BlockedGroupError) return false;
  if (error instanceof RateLimitCooldownError) return false;
  if (error instanceof UpstreamHttpError) {
    return error.status >= 500 || error.status === 429;
  }
  return true;
}

export class MangaOrchestrator {
  readonly cache = new SwrCache(800);
  readonly coalescer = new SingleflightCoalescer();

  readonly mangadexGlobalLimiter = new TokenBucketRateLimiter({
    capacity: 4,
    refillTokens: 4,
    refillIntervalMs: 1000,
  });
  readonly mangadexAtHomeLimiter = new TokenBucketRateLimiter({
    capacity: 35,
    refillTokens: 35,
    refillIntervalMs: 60_000,
  });
  readonly anilistLimiter = new TokenBucketRateLimiter({
    capacity: 25,
    refillTokens: 25,
    refillIntervalMs: 60_000,
  });
  readonly jikanLimiter = new TokenBucketRateLimiter({
    capacity: 2,
    refillTokens: 2,
    refillIntervalMs: 1000,
  });

  readonly mangadexBreaker = new CircuitBreaker("mangadex", {
    failureThreshold: 5,
    failureWindowMs: 60_000,
    openDurationMs: 30_000,
  });
  readonly anilistBreaker = new CircuitBreaker("anilist", {
    failureThreshold: 4,
    failureWindowMs: 60_000,
    openDurationMs: 30_000,
  });
  readonly jikanBreaker = new CircuitBreaker("jikan", {
    failureThreshold: 4,
    failureWindowMs: 60_000,
    openDurationMs: 30_000,
  });

  readonly mangadex: MangaDexAdapter;
  readonly anilist: AniListAdapter;
  readonly jikan: JikanAdapter;

  constructor() {
    this.mangadex = new MangaDexAdapter(
      this.mangadexGlobalLimiter,
      this.mangadexAtHomeLimiter
    );
    this.anilist = new AniListAdapter(this.anilistLimiter);
    this.jikan = new JikanAdapter(this.jikanLimiter);
  }

  private async runWithBreaker<T>(
    breaker: CircuitBreaker,
    fn: () => Promise<T>
  ): Promise<T> {
    if (!breaker.canExecute()) {
      throw new CircuitOpenError(breaker.getSnapshot().name);
    }
    try {
      const res = await fn();
      breaker.recordSuccess();
      return res;
    } catch (error) {
      if (isCircuitTrippingError(error)) {
        breaker.recordFailure();
      }
      throw error;
    }
  }

  async searchManga(
    params: MangaSearchParams
  ): Promise<ApiEnvelope<PaginatedResult<MangaSummary>>> {
    const requestId = makeRequestId();
    const cacheKey = `search:${JSON.stringify({
      q: params.q?.trim().toLowerCase() || "",
      lang: params.lang || "id",
      tags: [...(params.tags ?? [])].sort(),
      status: params.status || "all",
      sort: params.sort || "popular",
      limit: params.limit || 20,
      offset: params.offset || 0,
    })}`;

    const cached = this.cache.get<PaginatedResult<MangaSummary>>(cacheKey);
    if (cached && !cached.isStale) {
      return {
        data: cached.value,
        meta: {
          source: "mangadex",
          cached: true,
          stale: false,
          requestId,
        },
      };
    }

    try {
      const fresh = await this.coalescer.run(cacheKey, () =>
        this.runWithBreaker(this.mangadexBreaker, () =>
          this.mangadex.searchManga(params)
        )
      );

      this.cache.set(cacheKey, fresh, FIVE_MIN, ONE_HOUR);
      return {
        data: fresh,
        meta: {
          source: "mangadex",
          cached: false,
          stale: false,
          requestId,
        },
      };
    } catch (primaryError) {
      if (cached) {
        return {
          data: cached.value,
          meta: {
            source: "mangadex",
            cached: true,
            stale: true,
            notice:
              "Menampilkan data cache terakhir karena server MangaDex sedang padat.",
            requestId,
          },
        };
      }

      // Fallback to AniList -> Jikan (catalog-only discovery mode)
      const fallback = await this.fallbackCatalogSearch(params);
      if (fallback) {
        return {
          data: fallback.data,
          meta: {
            source: fallback.source,
            cached: false,
            stale: false,
            fallback: true,
            notice:
              "Mode Katalog Fallback aktif — server baca MangaDex sedang gangguan sementara.",
            requestId,
          },
        };
      }

      throw primaryError;
    }
  }

  private async fallbackCatalogSearch(
    params: MangaSearchParams
  ): Promise<{ source: MangaSource; data: PaginatedResult<MangaSummary> } | null> {
    const limit = params.limit ?? 20;
    const page = Math.floor((params.offset ?? 0) / Math.max(1, limit)) + 1;

    try {
      const data = await this.runWithBreaker(this.anilistBreaker, () =>
        this.anilist.fallbackSearch(params.q, limit, page)
      );
      return { source: "anilist", data };
    } catch {
      // Try Jikan next
    }

    try {
      const data = await this.runWithBreaker(this.jikanBreaker, () =>
        this.jikan.fallbackSearch(params.q, limit, page)
      );
      return { source: "jikan", data };
    } catch {
      return null;
    }
  }

  async getLatestUpdates(
    lang = "id",
    limit = 16
  ): Promise<ApiEnvelope<MangaSummary[]>> {
    const requestId = makeRequestId();
    const cacheKey = `latest:${lang}:${limit}`;
    const cached = this.cache.get<MangaSummary[]>(cacheKey);

    if (cached && !cached.isStale) {
      return {
        data: cached.value,
        meta: { source: "mangadex", cached: true, stale: false, requestId },
      };
    }

    try {
      const fresh = await this.coalescer.run(cacheKey, () =>
        this.runWithBreaker(this.mangadexBreaker, () =>
          this.mangadex.getLatestUpdates(lang, limit)
        )
      );
      this.cache.set(cacheKey, fresh, FIVE_MIN, ONE_HOUR);
      return {
        data: fresh,
        meta: { source: "mangadex", cached: false, stale: false, requestId },
      };
    } catch (error) {
      if (cached) {
        return {
          data: cached.value,
          meta: {
            source: "mangadex",
            cached: true,
            stale: true,
            notice: "Menampilkan update terbaru dari cache sementara.",
            requestId,
          },
        };
      }
      throw error;
    }
  }

  private async getEnrichment(title: string): Promise<MetadataEnrichment | null> {
    const key = `enrich:${title.toLowerCase().trim()}`;
    const cached = this.cache.get<MetadataEnrichment | null>(key);
    if (cached && !cached.isStale) return cached.value;

    try {
      const al = await this.coalescer.run(key, () =>
        this.runWithBreaker(this.anilistBreaker, () =>
          this.anilist.enrichByTitle(title)
        )
      );
      if (al) {
        this.cache.set(key, al, ONE_HOUR, ONE_DAY);
        return al;
      }
    } catch {
      // Try Jikan fallback
    }

    try {
      const jk = await this.runWithBreaker(this.jikanBreaker, () =>
        this.jikan.enrichByTitle(title)
      );
      this.cache.set(key, jk, ONE_HOUR, ONE_DAY);
      return jk;
    } catch {
      return cached?.value ?? null;
    }
  }

  async getMangaDetail(mangaId: string): Promise<ApiEnvelope<MangaDetail>> {
    const requestId = makeRequestId();
    const cacheKey = `detail:${mangaId}`;
    const cached = this.cache.get<MangaDetail>(cacheKey);

    if (cached && !cached.isStale) {
      return {
        data: cached.value,
        meta: { source: "mangadex", cached: true, stale: false, requestId },
      };
    }

    try {
      const detail = await this.coalescer.run(cacheKey, async () => {
        const base = await this.runWithBreaker(this.mangadexBreaker, () =>
          this.mangadex.getMangaDetail(mangaId)
        );
        // Non-critical enrichment bounded with fast race so detail never hangs
        const enrichment = await Promise.race<MetadataEnrichment | null>([
          this.getEnrichment(base.title),
          new Promise<null>((resolve) => setTimeout(() => resolve(null), 2200)),
        ]);
        return {
          ...base,
          rating: base.rating ?? enrichment?.score ?? null,
          enrichment,
        };
      });

      this.cache.set(cacheKey, detail, THIRTY_MIN, ONE_DAY);
      return {
        data: detail,
        meta: { source: "mangadex", cached: false, stale: false, requestId },
      };
    } catch (error) {
      if (cached) {
        return {
          data: cached.value,
          meta: {
            source: "mangadex",
            cached: true,
            stale: true,
            notice: "Menampilkan detail manga dari cache sementara.",
            requestId,
          },
        };
      }
      throw error;
    }
  }

  async getMangaChapters(
    mangaId: string,
    options: {
      lang?: string;
      order?: "asc" | "desc";
      limit?: number;
      offset?: number;
    } = {}
  ): Promise<ApiEnvelope<PaginatedResult<ChapterItem>>> {
    const requestId = makeRequestId();
    const cacheKey = `chapters:${mangaId}:${options.lang || "id"}:${options.order || "desc"}:${options.limit || 100}:${options.offset || 0}`;
    const cached = this.cache.get<PaginatedResult<ChapterItem>>(cacheKey);

    if (cached && !cached.isStale) {
      return {
        data: cached.value,
        meta: { source: "mangadex", cached: true, stale: false, requestId },
      };
    }

    try {
      const fresh = await this.coalescer.run(cacheKey, () =>
        this.runWithBreaker(this.mangadexBreaker, () =>
          this.mangadex.getMangaChapters(mangaId, options)
        )
      );
      this.cache.set(cacheKey, fresh, FIVE_MIN, ONE_HOUR);
      return {
        data: fresh,
        meta: { source: "mangadex", cached: false, stale: false, requestId },
      };
    } catch (error) {
      if (cached) {
        return {
          data: cached.value,
          meta: {
            source: "mangadex",
            cached: true,
            stale: true,
            notice: "Menampilkan daftar chapter dari cache sementara.",
            requestId,
          },
        };
      }
      throw error;
    }
  }

  private async findAdjacentChapters(
    mangaId: string,
    chapterId: string,
    language: string
  ): Promise<{ prevChapterId: string | null; nextChapterId: string | null }> {
    const navCacheKey = `chapternav:${mangaId}:${language}`;
    let orderedAsc = this.cache.get<ChapterItem[]>(navCacheKey)?.value;

    if (!orderedAsc) {
      try {
        const collected: ChapterItem[] = [];
        // Bounded pagination up to 500 chapters so Prev/Next works on long series
        for (let offset = 0; offset < 500; offset += 100) {
          const page = await this.runWithBreaker(this.mangadexBreaker, () =>
            this.mangadex.getMangaChapters(mangaId, {
              lang: language,
              order: "asc",
              limit: 100,
              offset,
            })
          );
          collected.push(...page.items);
          if (collected.length >= page.total || page.items.length < 100) break;
          if (collected.some((c) => c.id === chapterId) && offset >= 200) break;
        }
        orderedAsc = collected;
        this.cache.set(navCacheKey, orderedAsc, TEN_MIN, ONE_HOUR);
      } catch {
        return { prevChapterId: null, nextChapterId: null };
      }
    }

    const idx = orderedAsc.findIndex((c) => c.id === chapterId);
    if (idx === -1) return { prevChapterId: null, nextChapterId: null };

    // Skip duplicate scanlation uploads of the same chapter number when stepping Prev/Next
    const currentNum = orderedAsc[idx].chapter;
    let prevChapterId: string | null = null;
    for (let i = idx - 1; i >= 0; i--) {
      if (!currentNum || orderedAsc[i].chapter !== currentNum) {
        prevChapterId = orderedAsc[i].id;
        break;
      }
    }
    let nextChapterId: string | null = null;
    for (let i = idx + 1; i < orderedAsc.length; i++) {
      if (!currentNum || orderedAsc[i].chapter !== currentNum) {
        nextChapterId = orderedAsc[i].id;
        break;
      }
    }

    return { prevChapterId, nextChapterId };
  }

  async getChapterPages(
    chapterId: string,
    quality: ImageQuality = "data-saver",
    forceRefresh = false
  ): Promise<ApiEnvelope<ChapterPages>> {
    const requestId = makeRequestId();
    const cacheKey = `pages:${chapterId}:${quality}`;

    if (!forceRefresh) {
      const cached = this.cache.get<ChapterPages>(cacheKey);
      if (cached && !cached.isStale && cached.value.expiresAt > Date.now() + 60_000) {
        return {
          data: cached.value,
          meta: { source: "mangadex", cached: true, stale: false, requestId },
        };
      }
    }

    const result = await this.coalescer.run(
      `${cacheKey}:${forceRefresh ? "refresh" : "normal"}`,
      async () => {
        const chapterMeta = await this.runWithBreaker(this.mangadexBreaker, () =>
          this.mangadex.getChapterMeta(chapterId)
        );

        let mangaTitle = "Baca Manga";
        let mangaCoverUrl = "/cover-placeholder.svg";
        if (chapterMeta.mangaId) {
          try {
            const detail = await this.getMangaDetail(chapterMeta.mangaId);
            mangaTitle = detail.data.title;
            mangaCoverUrl = detail.data.coverUrl;
          } catch {
            // Keep default title
          }
        }

        const adjacent = chapterMeta.mangaId
          ? await this.findAdjacentChapters(
              chapterMeta.mangaId,
              chapterId,
              chapterMeta.language
            )
          : { prevChapterId: null, nextChapterId: null };

        if (chapterMeta.externalUrl) {
          return {
            chapterId,
            quality,
            expiresAt: Date.now() + TEN_MIN,
            chapterMeta,
            mangaTitle,
            mangaCoverUrl,
            prevChapterId: adjacent.prevChapterId,
            nextChapterId: adjacent.nextChapterId,
            pages: [],
          } satisfies ChapterPages;
        }

        const atHome = await this.runWithBreaker(this.mangadexBreaker, () =>
          this.mangadex.getAtHomePages(chapterId, quality)
        );

        return {
          chapterId,
          quality,
          expiresAt: atHome.expiresAt,
          chapterMeta,
          mangaTitle,
          mangaCoverUrl,
          prevChapterId: adjacent.prevChapterId,
          nextChapterId: adjacent.nextChapterId,
          pages: atHome.pages,
        } satisfies ChapterPages;
      }
    );

    // Cache strictly shorter than MangaDex@Home's 15-minute validity
    this.cache.set(cacheKey, result, TEN_MIN, TEN_MIN);

    return {
      data: result,
      meta: { source: "mangadex", cached: false, stale: false, requestId },
    };
  }

  async getTags(): Promise<ApiEnvelope<MangaTag[]>> {
    const requestId = makeRequestId();
    const cacheKey = "mangadex:tags";
    const cached = this.cache.get<MangaTag[]>(cacheKey);
    if (cached && !cached.isStale) {
      return {
        data: cached.value,
        meta: { source: "mangadex", cached: true, stale: false, requestId },
      };
    }

    try {
      const fresh = await this.coalescer.run(cacheKey, () =>
        this.runWithBreaker(this.mangadexBreaker, () => this.mangadex.getTags())
      );
      this.cache.set(cacheKey, fresh, ONE_DAY, ONE_DAY * 7);
      return {
        data: fresh,
        meta: { source: "mangadex", cached: false, stale: false, requestId },
      };
    } catch (error) {
      if (cached) {
        return {
          data: cached.value,
          meta: { source: "mangadex", cached: true, stale: true, requestId },
        };
      }
      throw error;
    }
  }

  getHealth() {
    return {
      status:
        this.mangadexBreaker.getState() === "OPEN" ? "DEGRADED" : "OK",
      timestamp: new Date().toISOString(),
      cacheEntries: this.cache.size(),
      providers: {
        mangadex: {
          circuit: this.mangadexBreaker.getSnapshot(),
          globalRateLimit: this.mangadexGlobalLimiter.getSnapshot(),
          atHomeRateLimit: this.mangadexAtHomeLimiter.getSnapshot(),
        },
        anilist: {
          circuit: this.anilistBreaker.getSnapshot(),
          rateLimit: this.anilistLimiter.getSnapshot(),
        },
        jikan: {
          circuit: this.jikanBreaker.getSnapshot(),
          rateLimit: this.jikanLimiter.getSnapshot(),
        },
      },
    };
  }
}

const globalForOrchestrator = globalThis as unknown as {
  __bacaMangaOrchestrator?: MangaOrchestrator;
};

export function getOrchestrator(): MangaOrchestrator {
  if (!globalForOrchestrator.__bacaMangaOrchestrator) {
    globalForOrchestrator.__bacaMangaOrchestrator = new MangaOrchestrator();
  }
  return globalForOrchestrator.__bacaMangaOrchestrator;
}
