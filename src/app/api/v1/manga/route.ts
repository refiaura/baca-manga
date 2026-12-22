import { NextRequest, NextResponse } from "next/server";
import { getOrchestrator } from "@/lib/providers/orchestrator";
import { MangaSort, MangaStatus } from "@/lib/providers/types";
import { errorResponse, handleApiError } from "@/lib/api-error";

const VALID_SORTS = new Set<MangaSort>([
  "popular",
  "latest",
  "rating",
  "relevance",
  "newest",
]);
const VALID_STATUSES = new Set<MangaStatus | "all">([
  "all",
  "ongoing",
  "completed",
  "hiatus",
  "cancelled",
]);

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const mode = sp.get("mode");
    const lang = sp.get("lang") || "id";

    const orchestrator = getOrchestrator();

    if (mode === "latest") {
      const limit = Number(sp.get("limit") || "16");
      if (!Number.isFinite(limit) || limit < 1 || limit > 40) {
        return errorResponse(400, "BAD_REQUEST", "Parameter limit tidak valid (1-40).");
      }
      const envelope = await orchestrator.getLatestUpdates(lang, limit);
      return NextResponse.json(envelope);
    }

    const limit = Number(sp.get("limit") || "20");
    const offset = Number(sp.get("offset") || "0");
    if (
      !Number.isFinite(limit) ||
      !Number.isFinite(offset) ||
      limit < 1 ||
      limit > 100 ||
      offset < 0 ||
      offset + limit > 10_000
    ) {
      return errorResponse(
        400,
        "BAD_REQUEST",
        "Parameter paginasi tidak valid (limit 1-100, offset + limit ≤ 10.000)."
      );
    }

    const sortParam = (sp.get("sort") || "popular") as MangaSort;
    const statusParam = (sp.get("status") || "all") as MangaStatus | "all";
    const sort = VALID_SORTS.has(sortParam) ? sortParam : "popular";
    const status = VALID_STATUSES.has(statusParam) ? statusParam : "all";
    const tags = sp
      .getAll("tags")
      .flatMap((v) => v.split(","))
      .map((s) => s.trim())
      .filter(Boolean);

    const envelope = await orchestrator.searchManga({
      q: sp.get("q") || undefined,
      lang,
      tags,
      status,
      sort,
      limit,
      offset,
    });

    return NextResponse.json(envelope);
  } catch (error) {
    return handleApiError(error);
  }
}
