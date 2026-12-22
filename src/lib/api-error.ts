import { NextResponse } from "next/server";
import { CircuitOpenError } from "@/lib/resilience/circuit-breaker";
import { RateLimitCooldownError } from "@/lib/resilience/rate-limiter";
import { BlockedGroupError, UpstreamHttpError } from "@/lib/providers/types";
import { makeRequestId } from "@/lib/providers/orchestrator";

export function errorResponse(
  status: number,
  code: string,
  message: string,
  extra: Record<string, unknown> = {}
) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
        requestId: makeRequestId(),
        ...extra,
      },
    },
    { status }
  );
}

export function handleApiError(error: unknown) {
  if (error instanceof BlockedGroupError) {
    return errorResponse(451, "UNAVAILABLE_FOR_LEGAL_REASONS", error.message);
  }

  if (error instanceof RateLimitCooldownError) {
    return errorResponse(429, "RATE_LIMITED", error.message, {
      retryAfterSeconds: error.retryAfterSeconds,
    });
  }

  if (error instanceof CircuitOpenError) {
    return errorResponse(
      503,
      "UPSTREAM_UNAVAILABLE",
      "Server baca sedang gangguan sementara. Silakan coba beberapa saat lagi."
    );
  }

  if (error instanceof UpstreamHttpError) {
    if (error.status === 404) {
      return errorResponse(
        404,
        "NOT_FOUND",
        "Data manga atau chapter tidak ditemukan."
      );
    }
    if (error.status === 429) {
      return errorResponse(
        429,
        "RATE_LIMITED",
        "Permintaan ke server manga sedang dibatasi sementara. Coba lagi sebentar lagi.",
        { retryAfterSeconds: error.retryAfterSeconds ?? 30 }
      );
    }
    return errorResponse(
      503,
      "UPSTREAM_UNAVAILABLE",
      error.message || "Gagal mengambil data dari server manga."
    );
  }

  console.error("[BFF] Unhandled API error:", error);
  return errorResponse(
    500,
    "INTERNAL_SERVER_ERROR",
    "Terjadi kesalahan internal pada server."
  );
}
