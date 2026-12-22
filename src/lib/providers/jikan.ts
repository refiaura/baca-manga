import { buildImageProxyUrl } from "@/lib/security/image-token";
import { TokenBucketRateLimiter } from "@/lib/resilience/rate-limiter";
import {
  MangaStatus,
  MangaSummary,
  MetadataEnrichment,
  PaginatedResult,
  UpstreamHttpError,
} from "./types";

const JIKAN_BASE = "https://api.jikan.moe/v4";
const REQUEST_TIMEOUT_MS = 6500;

interface JikanMangaRaw {
  mal_id: number;
  url?: string;
  title?: string;
  title_english?: string | null;
  title_japanese?: string | null;
  synopsis?: string | null;
  status?: string | null;
  score?: number | null;
  members?: number | null;
  published?: { prop?: { from?: { year?: number | null } } };
  genres?: { mal_id: number; name: string }[];
  authors?: { name: string }[];
  images?: {
    webp?: { large_image_url?: string; image_url?: string };
    jpg?: { large_image_url?: string; image_url?: string };
  };
}

function mapJikanStatus(raw?: string | null): MangaStatus {
  const lower = (raw || "").toLowerCase();
  if (lower.includes("publishing")) return "ongoing";
  if (lower.includes("finished")) return "completed";
  if (lower.includes("hiatus")) return "hiatus";
  if (lower.includes("discontinued")) return "cancelled";
  return "unknown";
}

function safeCover(raw: JikanMangaRaw): string {
  const url =
    raw.images?.webp?.large_image_url ||
    raw.images?.jpg?.large_image_url ||
    raw.images?.jpg?.image_url;
  if (!url) return "/cover-placeholder.svg";
  try {
    return buildImageProxyUrl(url, 6 * 60 * 60, false);
  } catch {
    return "/cover-placeholder.svg";
  }
}

export class JikanAdapter {
  private readonly limiter: TokenBucketRateLimiter;

  constructor(limiter: TokenBucketRateLimiter) {
    this.limiter = limiter;
  }

  private async getJson<T>(path: string): Promise<T> {
    await this.limiter.acquire();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const res = await fetch(`${JIKAN_BASE}${path}`, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
        cache: "no-store",
      });

      if (res.status === 429) {
        this.limiter.triggerCooldown(15_000);
        throw new UpstreamHttpError("jikan", 429, "Jikan rate limited", undefined, 15);
      }

      if (!res.ok) {
        throw new UpstreamHttpError("jikan", res.status, `Jikan HTTP ${res.status}`);
      }

      return (await res.json()) as T;
    } catch (error) {
      if (error instanceof UpstreamHttpError) throw error;
      throw new UpstreamHttpError(
        "jikan",
        502,
        `Jikan request failed: ${(error as Error)?.message ?? "unknown"}`
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async enrichByTitle(title: string): Promise<MetadataEnrichment | null> {
    const qs = new URLSearchParams({
      q: title,
      limit: "1",
      sfw: "true",
    });
    const resp = await this.getJson<{ data?: JikanMangaRaw[] }>(`/manga?${qs.toString()}`);
    const first = resp.data?.[0];
    if (!first) return null;

    return {
      source: "jikan",
      score: first.score ? Number(first.score.toFixed(1)) : null,
      popularity: first.members ?? null,
      coverUrl: safeCover(first),
      bannerUrl: null,
      externalUrl: first.url ?? null,
      recommendations: [],
    };
  }

  async fallbackSearch(
    q?: string,
    limit = 20,
    page = 1
  ): Promise<PaginatedResult<MangaSummary>> {
    const safeLimit = Math.max(1, Math.min(25, limit));
    const path = q?.trim()
      ? `/manga?${new URLSearchParams({
          q: q.trim(),
          limit: String(safeLimit),
          page: String(page),
          sfw: "true",
        }).toString()}`
      : `/top/manga?${new URLSearchParams({
          limit: String(safeLimit),
          page: String(page),
          sfw: "true",
        }).toString()}`;

    const resp = await this.getJson<{
      data?: JikanMangaRaw[];
      pagination?: { items?: { total?: number } };
    }>(path);

    const items: MangaSummary[] = (resp.data ?? []).map((m) => ({
      id: `mal-${m.mal_id}`,
      source: "jikan",
      title: m.title_english || m.title || "Manga",
      altTitles: [m.title, m.title_japanese].filter(
        (v): v is string => Boolean(v && v !== (m.title_english || m.title))
      ),
      description: m.synopsis ?? "",
      coverUrl: safeCover(m),
      status: mapJikanStatus(m.status),
      year: m.published?.prop?.from?.year ?? null,
      contentRating: "safe",
      availableLanguages: [],
      rating: m.score ? Number(m.score.toFixed(1)) : null,
      follows: m.members ?? null,
      tags: (m.genres ?? []).map((g) => ({
        id: String(g.mal_id),
        name: g.name,
        group: "genre",
      })),
      authors: (m.authors ?? []).map((a) => a.name),
      readable: false,
    }));

    return {
      items,
      total: resp.pagination?.items?.total ?? items.length,
      limit: safeLimit,
      offset: (page - 1) * safeLimit,
    };
  }
}
