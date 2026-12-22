import { describe, expect, it } from "vitest";
import {
  isSafeUpstreamImageUrl,
  signImageToken,
  verifyImageToken,
} from "@/lib/security/image-token";

describe("Signed Image Token & Anti-SSRF", () => {
  it("accepts official MangaDex cover URLs and verifies valid HMAC tokens", () => {
    const url = "https://uploads.mangadex.org/covers/abc-123/cover.jpg.512.jpg";
    expect(isSafeUpstreamImageUrl(url, false)).toBe(true);

    const token = signImageToken(url, 60, false);
    const verified = verifyImageToken(token);
    expect(verified).toEqual({ targetUrl: url, reportAtHome: false });
  });

  it("allows dynamic HTTPS @Home paths only when signed with reportAtHome=true", () => {
    const atHomeUrl =
      "https://node123.example.net/data-saver/abcdef123456/page-1.jpg";
    expect(isSafeUpstreamImageUrl(atHomeUrl, false)).toBe(false);
    expect(isSafeUpstreamImageUrl(atHomeUrl, true)).toBe(true);

    const token = signImageToken(atHomeUrl, 60, true);
    expect(verifyImageToken(token)).toEqual({
      targetUrl: atHomeUrl,
      reportAtHome: true,
    });
  });

  it("blocks SSRF private IPs, localhost, and plain HTTP URLs", () => {
    const unsafe = [
      "http://uploads.mangadex.org/covers/a/b.jpg",
      "https://localhost/data/abc/1.jpg",
      "https://127.0.0.1/data/abc/1.jpg",
      "https://169.254.169.254/latest/meta-data/",
      "https://10.0.0.5/data/abc/1.jpg",
      "https://192.168.1.1/data/abc/1.jpg",
      "https://evil.example.com/admin",
    ];
    for (const u of unsafe) {
      expect(isSafeUpstreamImageUrl(u, true)).toBe(false);
      expect(() => signImageToken(u, 60, true)).toThrow();
    }
  });

  it("rejects tampered or expired tokens", () => {
    const url = "https://uploads.mangadex.org/covers/abc/cover.jpg";
    const valid = signImageToken(url, 60, false);
    const tampered = `${valid.slice(0, -2)}xx`;
    expect(verifyImageToken(tampered)).toBeNull();

    const expired = signImageToken(url, -10, false);
    expect(verifyImageToken(expired)).toBeNull();
  });
});
