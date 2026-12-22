import crypto from "crypto";

const DEFAULT_DEV_SECRET = "baca-manga-local-dev-secret-change-in-production-32b";

function getSecret(): string {
  return process.env.IMAGE_PROXY_SECRET || DEFAULT_DEV_SECRET;
}

export interface SignedImagePayload {
  /** Exact upstream HTTPS URL */
  u: string;
  /** Expiry epoch seconds */
  e: number;
  /** Whether to report delivery telemetry to MangaDex@Home */
  r: boolean;
}

const BLOCKED_HOST_PATTERNS = [
  /^localhost$/i,
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^169\.254\./,
  /^0\./,
  /^::1$/,
  /^\[::1\]$/,
  /^172\.(1[6-9]|2\d|3[0-1])\./,
  /\.local$/i,
  /\.internal$/i,
];

const STATIC_ALLOWED_HOSTS = [
  "uploads.mangadex.org",
  "mangadex.org",
  "s4.anilist.co",
  "cdn.myanimelist.net",
];

export function isSafeUpstreamImageUrl(rawUrl: string, allowDynamicAtHome = false): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") {
    return false;
  }

  const host = parsed.hostname.toLowerCase();
  if (!host || BLOCKED_HOST_PATTERNS.some((pattern) => pattern.test(host))) {
    return false;
  }

  if (
    STATIC_ALLOWED_HOSTS.includes(host) ||
    host.endsWith(".mangadex.org") ||
    host.endsWith(".mangadex.network")
  ) {
    return true;
  }

  // MangaDex@Home baseUrl can occasionally use volunteer custom domains over HTTPS.
  // Only allow those when explicitly signed by our BFF after fetching /at-home/server/{id}.
  if (allowDynamicAtHome) {
    return /^\/(data|data-saver)\/[a-f0-9]+\/[^/]+$/i.test(parsed.pathname) || parsed.pathname.includes("/data/") || parsed.pathname.includes("/data-saver/");
  }

  return false;
}

export function signImageToken(
  targetUrl: string,
  ttlSeconds = 14 * 60,
  reportAtHome = false
): string {
  if (!isSafeUpstreamImageUrl(targetUrl, reportAtHome)) {
    throw new Error("Refusing to sign unsafe upstream image URL");
  }

  const payload: SignedImagePayload = {
    u: targetUrl,
    e: Math.floor(Date.now() / 1000) + ttlSeconds,
    r: reportAtHome,
  };

  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");

  return `${encoded}.${signature}`;
}

export function verifyImageToken(
  token: string
): { targetUrl: string; reportAtHome: boolean } | null {
  if (!token || typeof token !== "string") return null;

  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0 || dotIdx === token.length - 1) return null;

  const encoded = token.slice(0, dotIdx);
  const providedSig = token.slice(dotIdx + 1);

  const expectedSig = crypto
    .createHmac("sha256", getSecret())
    .update(encoded)
    .digest("base64url");

  const providedBuf = Buffer.from(providedSig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    providedBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(providedBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8")
    ) as SignedImagePayload;

    if (
      typeof payload.u !== "string" ||
      typeof payload.e !== "number" ||
      typeof payload.r !== "boolean"
    ) {
      return null;
    }

    if (Math.floor(Date.now() / 1000) > payload.e) {
      return null;
    }

    if (!isSafeUpstreamImageUrl(payload.u, payload.r)) {
      return null;
    }

    return {
      targetUrl: payload.u,
      reportAtHome: payload.r,
    };
  } catch {
    return null;
  }
}

export function buildImageProxyUrl(
  targetUrl: string,
  ttlSeconds = 60 * 60,
  reportAtHome = false
): string {
  const token = signImageToken(targetUrl, ttlSeconds, reportAtHome);
  return `/api/v1/proxy/image?token=${encodeURIComponent(token)}`;
}
