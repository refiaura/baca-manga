import { NextRequest, NextResponse } from "next/server";
import { verifyImageToken } from "@/lib/security/image-token";
import {
  getMangaDexUserAgent,
  reportAtHomeDelivery,
} from "@/lib/providers/mangadex";
import { errorResponse } from "@/lib/api-error";

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

const MAX_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB
const IMAGE_TIMEOUT_MS = 12_000;

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get("token");
  if (!token) {
    return errorResponse(400, "BAD_REQUEST", "Parameter token gambar wajib diisi.");
  }

  const verified = verifyImageToken(token);
  if (!verified) {
    return errorResponse(
      403,
      "INVALID_IMAGE_TOKEN",
      "Token gambar tidak valid atau telah kedaluwarsa."
    );
  }

  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), IMAGE_TIMEOUT_MS);

  try {
    // Strictly omit Authorization, Referer, Origin, Cookie, and Via headers per MangaDex@Home rules
    const upstream = await fetch(verified.targetUrl, {
      method: "GET",
      headers: {
        "User-Agent": getMangaDexUserAgent(),
        Accept: "image/avif,image/webp,image/png,image/jpeg,*/*;q=0.8",
      },
      redirect: "follow",
      signal: controller.signal,
      cache: "no-store",
    });

    const duration = Date.now() - startedAt;
    const xCache = upstream.headers.get("x-cache") || "";
    const isCached = xCache.toUpperCase().startsWith("HIT");

    if (!upstream.ok) {
      if (verified.reportAtHome) {
        reportAtHomeDelivery({
          url: verified.targetUrl,
          success: false,
          cached: isCached,
          bytes: 0,
          duration,
        });
      }

      const status = upstream.status === 403 || upstream.status === 404 ? 403 : 502;
      return errorResponse(
        status,
        status === 403 ? "IMAGE_URL_EXPIRED" : "IMAGE_FETCH_FAILED",
        "Gagal memuat gambar halaman dari server sumber."
      );
    }

    const contentTypeRaw = (upstream.headers.get("content-type") || "")
      .split(";")[0]
      .trim()
      .toLowerCase();

    if (!ALLOWED_IMAGE_MIME_TYPES.has(contentTypeRaw)) {
      return errorResponse(
        502,
        "INVALID_IMAGE_CONTENT_TYPE",
        "Respons upstream bukan format gambar yang didukung."
      );
    }

    const contentLengthHeader = upstream.headers.get("content-length");
    if (contentLengthHeader && Number(contentLengthHeader) > MAX_IMAGE_BYTES) {
      return errorResponse(413, "IMAGE_TOO_LARGE", "Ukuran gambar melebihi batas maksimum.");
    }

    const arrayBuffer = await upstream.arrayBuffer();
    if (arrayBuffer.byteLength > MAX_IMAGE_BYTES) {
      return errorResponse(413, "IMAGE_TOO_LARGE", "Ukuran gambar melebihi batas maksimum.");
    }

    if (verified.reportAtHome) {
      reportAtHomeDelivery({
        url: verified.targetUrl,
        success: true,
        cached: isCached,
        bytes: arrayBuffer.byteLength,
        duration: Date.now() - startedAt,
      });
    }

    return new NextResponse(arrayBuffer, {
      status: 200,
      headers: {
        "Content-Type": contentTypeRaw,
        "Content-Length": String(arrayBuffer.byteLength),
        "Cache-Control": "public, max-age=86400, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    if (verified.reportAtHome) {
      reportAtHomeDelivery({
        url: verified.targetUrl,
        success: false,
        cached: false,
        bytes: 0,
        duration: Date.now() - startedAt,
      });
    }
    return errorResponse(
      502,
      "IMAGE_FETCH_FAILED",
      "Koneksi ke server gambar terputus atau timeout."
    );
  } finally {
    clearTimeout(timer);
  }
}
