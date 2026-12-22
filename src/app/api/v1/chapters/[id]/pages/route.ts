import { NextRequest, NextResponse } from "next/server";
import { getOrchestrator } from "@/lib/providers/orchestrator";
import { ImageQuality } from "@/lib/providers/types";
import { errorResponse, handleApiError } from "@/lib/api-error";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || id.length > 100) {
      return errorResponse(400, "BAD_REQUEST", "ID chapter tidak valid.");
    }

    const sp = request.nextUrl.searchParams;
    const quality: ImageQuality = sp.get("quality") === "data" ? "data" : "data-saver";
    const refresh = sp.get("refresh") === "true";

    const envelope = await getOrchestrator().getChapterPages(id, quality, refresh);
    return NextResponse.json(envelope);
  } catch (error) {
    return handleApiError(error);
  }
}
