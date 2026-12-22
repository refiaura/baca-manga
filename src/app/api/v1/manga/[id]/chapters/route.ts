import { NextRequest, NextResponse } from "next/server";
import { getOrchestrator } from "@/lib/providers/orchestrator";
import { errorResponse, handleApiError } from "@/lib/api-error";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || id.length > 100) {
      return errorResponse(400, "BAD_REQUEST", "ID manga tidak valid.");
    }

    const sp = request.nextUrl.searchParams;
    const lang = sp.get("lang") || "id";
    const order = sp.get("order") === "asc" ? "asc" : "desc";
    const limit = Number(sp.get("limit") || "100");
    const offset = Number(sp.get("offset") || "0");

    if (
      !Number.isFinite(limit) ||
      !Number.isFinite(offset) ||
      limit < 1 ||
      limit > 100 ||
      offset < 0 ||
      offset + limit > 10_000
    ) {
      return errorResponse(400, "BAD_REQUEST", "Parameter paginasi chapter tidak valid.");
    }

    const envelope = await getOrchestrator().getMangaChapters(id, {
      lang,
      order,
      limit,
      offset,
    });
    return NextResponse.json(envelope);
  } catch (error) {
    return handleApiError(error);
  }
}
