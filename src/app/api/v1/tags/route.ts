import { NextResponse } from "next/server";
import { getOrchestrator } from "@/lib/providers/orchestrator";
import { handleApiError } from "@/lib/api-error";

export async function GET() {
  try {
    const envelope = await getOrchestrator().getTags();
    return NextResponse.json(envelope);
  } catch (error) {
    return handleApiError(error);
  }
}
