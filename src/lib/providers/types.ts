export type MangaSource = "mangadex" | "anilist" | "jikan";

export type MangaStatus =
  | "ongoing"
  | "completed"
  | "hiatus"
  | "cancelled"
  | "unknown";

export type ImageQuality = "data-saver" | "data";

export type MangaSort =
  | "popular"
  | "latest"
  | "rating"
  | "relevance"
  | "newest";

export interface MangaTag {
  id: string;
  name: string;
  group: string;
}

export interface MangaSummary {
  id: string;
  source: MangaSource;
  title: string;
  altTitles: string[];
  description: string;
  coverUrl: string;
  status: MangaStatus;
  year: number | null;
  contentRating: string;
  availableLanguages: string[];
  rating: number | null;
  follows?: number | null;
  tags: MangaTag[];
  authors: string[];
  readable: boolean;
  latestChapterLabel?: string | null;
  latestChapterAt?: string | null;
  latestChapterLang?: string | null;
}

export interface MetadataEnrichment {
  source: "anilist" | "jikan";
  score: number | null;
  popularity: number | null;
  coverUrl: string | null;
  bannerUrl: string | null;
  externalUrl: string | null;
  recommendations: {
    title: string;
    coverUrl: string;
    score: number | null;
  }[];
}

export interface MangaDetail extends MangaSummary {
  artists: string[];
  originalLanguage: string | null;
  lastChapter: string | null;
  lastVolume: string | null;
  enrichment: MetadataEnrichment | null;
}

export interface ScanlationGroup {
  id: string;
  name: string;
}

export interface ChapterItem {
  id: string;
  mangaId: string;
  volume: string | null;
  chapter: string | null;
  title: string | null;
  language: string;
  pagesCount: number;
  publishAt: string;
  scanlationGroups: ScanlationGroup[];
  externalUrl: string | null;
}

export interface ChapterPages {
  chapterId: string;
  quality: ImageQuality;
  expiresAt: number;
  chapterMeta: ChapterItem;
  mangaTitle: string;
  mangaCoverUrl: string;
  prevChapterId: string | null;
  nextChapterId: string | null;
  pages: {
    index: number;
    proxyUrl: string;
    filename: string;
  }[];
}

export interface MangaSearchParams {
  q?: string;
  lang?: string; // "id" | "en" | "all"
  tags?: string[];
  status?: MangaStatus | "all";
  sort?: MangaSort;
  limit?: number;
  offset?: number;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface ApiMeta {
  source: MangaSource;
  cached: boolean;
  stale: boolean;
  fallback?: boolean;
  notice?: string;
  requestId: string;
}

export interface ApiEnvelope<T> {
  data: T;
  meta: ApiMeta;
}

export class UpstreamHttpError extends Error {
  readonly status: number;
  readonly provider: MangaSource;
  readonly upstreamRequestId?: string;
  readonly retryAfterSeconds?: number;

  constructor(
    provider: MangaSource,
    status: number,
    message: string,
    upstreamRequestId?: string,
    retryAfterSeconds?: number
  ) {
    super(message);
    this.name = "UpstreamHttpError";
    this.status = status;
    this.provider = provider;
    this.upstreamRequestId = upstreamRequestId;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class BlockedGroupError extends Error {
  constructor() {
    super("Chapter ini tidak tersedia karena permintaan penghapusan dari grup scanlation.");
    this.name = "BlockedGroupError";
  }
}
