import { NextResponse } from "next/server";
import { getOrchestrator } from "@/lib/providers/orchestrator";

export async function GET() {
  const health = getOrchestrator().getHealth();
  return NextResponse.json(health, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
