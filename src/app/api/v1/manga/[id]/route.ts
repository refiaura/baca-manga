import { NextRequest, NextResponse } from "next/server";
import { getOrchestrator } from "@/lib/providers/orchestrator";
import { errorResponse, handleApiError } from "@/lib/api-error";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!id || id.length > 100) {
      return errorResponse(400, "BAD_REQUEST", "ID manga tidak valid.");
    }

    const envelope = await getOrchestrator().getMangaDetail(id);
    return NextResponse.json(envelope);
  } catch (error) {
    return handleApiError(error);
  }
}
