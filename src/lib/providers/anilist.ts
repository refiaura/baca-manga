import { buildImageProxyUrl } from "@/lib/security/image-token";
import { TokenBucketRateLimiter } from "@/lib/resilience/rate-limiter";
import {
  MangaStatus,
  MangaSummary,
  MetadataEnrichment,
  PaginatedResult,
  UpstreamHttpError,
} from "./types";

const ANILIST_ENDPOINT = "https://graphql.anilist.co";
const REQUEST_TIMEOUT_MS = 6000;

interface AniListMedia {
  id: number;
  title?: {
    romaji?: string | null;
    english?: string | null;
    native?: string | null;
  };
  description?: string | null;
  status?: string | null;
  startDate?: { year?: number | null };
  averageScore?: number | null;
  popularity?: number | null;
  genres?: string[];
  bannerImage?: string | null;
  siteUrl?: string | null;
  coverImage?: {
    extraLarge?: string | null;
    large?: string | null;
  };
  recommendations?: {
    nodes?: {
      mediaRecommendation?: {
        title?: { english?: string | null; romaji?: string | null };
        averageScore?: number | null;
        coverImage?: { large?: string | null };
      } | null;
    }[];
  };
}

function stripHtml(input?: string | null): string {
  if (!input) return "";
  return input
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&#039;/g, "'")
    .trim();
}

function mapAniListStatus(status?: string | null): MangaStatus {
  switch (status) {
    case "RELEASING":
      return "ongoing";
    case "FINISHED":
      return "completed";
    case "HIATUS":
      return "hiatus";
    case "CANCELLED":
      return "cancelled";
    default:
      return "unknown";
  }
}

function safeProxyOrPlaceholder(url?: string | null): string {
  if (!url) return "/cover-placeholder.svg";
  try {
    return buildImageProxyUrl(url, 6 * 60 * 60, false);
  } catch {
    return "/cover-placeholder.svg";
  }
}

export class AniListAdapter {
  private readonly limiter: TokenBucketRateLimiter;

  constructor(limiter: TokenBucketRateLimiter) {
    this.limiter = limiter;
  }

  private async query<T>(graphql: string, variables: Record<string, unknown>): Promise<T> {
    await this.limiter.acquire();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const res = await fetch(ANILIST_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ query: graphql, variables }),
        signal: controller.signal,
        cache: "no-store",
      });

      if (res.status === 429) {
        const retry = Number(res.headers.get("retry-after") || "30");
        this.limiter.triggerCooldown(retry * 1000);
        throw new UpstreamHttpError("anilist", 429, "AniList rate limited", undefined, retry);
      }

      if (!res.ok) {
        throw new UpstreamHttpError("anilist", res.status, `AniList HTTP ${res.status}`);
      }

      const json = (await res.json()) as { data?: T; errors?: { message?: string }[] };
      if (!json.data) {
        throw new UpstreamHttpError(
          "anilist",
          502,
          json.errors?.[0]?.message || "AniList empty response"
        );
      }
      return json.data;
    } catch (error) {
      if (error instanceof UpstreamHttpError) throw error;
      throw new UpstreamHttpError(
        "anilist",
        502,
        `AniList request failed: ${(error as Error)?.message ?? "unknown"}`
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async enrichByTitle(title: string): Promise<MetadataEnrichment | null> {
    const gql = `
      query ($search: String) {
        Media(search: $search, type: MANGA, isAdult: false) {
          id
          averageScore
          popularity
          bannerImage
          siteUrl
          coverImage {
            extraLarge
            large
          }
          recommendations(sort: RATING_DESC, perPage: 6) {
            nodes {
              mediaRecommendation {
                title { english romaji }
                averageScore
                coverImage { large }
              }
            }
          }
        }
      }
    `;

    const data = await this.query<{ Media?: AniListMedia | null }>(gql, { search: title });
    const media = data.Media;
    if (!media) return null;

    const recommendations = (media.recommendations?.nodes ?? [])
      .map((n) => n.mediaRecommendation)
      .filter((m): m is NonNullable<typeof m> => Boolean(m))
      .map((m) => ({
        title: m.title?.english || m.title?.romaji || "Rekomendasi",
        coverUrl: safeProxyOrPlaceholder(m.coverImage?.large),
        score: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : null,
      }));

    return {
      source: "anilist",
      score: media.averageScore ? Number((media.averageScore / 10).toFixed(1)) : null,
      popularity: media.popularity ?? null,
      coverUrl:
        media.coverImage?.extraLarge || media.coverImage?.large
          ? safeProxyOrPlaceholder(
              media.coverImage?.extraLarge || media.coverImage?.large
            )
          : null,
      bannerUrl: media.bannerImage ? safeProxyOrPlaceholder(media.bannerImage) : null,
      externalUrl: media.siteUrl ?? null,
      recommendations,
    };
  }

  async fallbackSearch(
    q?: string,
    limit = 20,
    page = 1
  ): Promise<PaginatedResult<MangaSummary>> {
    const gql = `
      query ($search: String, $perPage: Int, $page: Int, $sort: [MediaSort]) {
        Page(page: $page, perPage: $perPage) {
          pageInfo { total }
          media(search: $search, type: MANGA, isAdult: false, sort: $sort) {
            id
            title { english romaji native }
            description(asHtml: false)
            status
            startDate { year }
            averageScore
            popularity
            genres
            coverImage { extraLarge large }
          }
        }
      }
    `;

    const safeLimit = Math.max(1, Math.min(30, limit));
    const variables: Record<string, unknown> = {
      perPage: safeLimit,
      page,
      sort: q?.trim() ? ["SEARCH_MATCH", "POPULARITY_DESC"] : ["TRENDING_DESC", "POPULARITY_DESC"],
    };
    if (q?.trim()) {
      variables.search = q.trim();
    }

    const data = await this.query<{
      Page: { pageInfo?: { total?: number }; media: AniListMedia[] };
    }>(gql, variables);

    const items: MangaSummary[] = (data.Page?.media ?? []).map((m) => ({
      id: `al-${m.id}`,
      source: "anilist",
      title: m.title?.english || m.title?.romaji || m.title?.native || "Manga",
      altTitles: [m.title?.romaji, m.title?.native].filter(
        (v): v is string => Boolean(v)
      ),
      description: stripHtml(m.description),
      coverUrl: safeProxyOrPlaceholder(m.coverImage?.extraLarge || m.coverImage?.large),
      status: mapAniListStatus(m.status),
      year: m.startDate?.year ?? null,
      contentRating: "safe",
      availableLanguages: [],
      rating: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : null,
      follows: m.popularity ?? null,
      tags: (m.genres ?? []).map((g) => ({
        id: g.toLowerCase().replace(/\s+/g, "-"),
        name: g,
        group: "genre",
      })),
      authors: [],
      readable: false,
    }));

    return {
      items,
      total: data.Page?.pageInfo?.total ?? items.length,
      limit: safeLimit,
      offset: (page - 1) * safeLimit,
    };
  }
}
