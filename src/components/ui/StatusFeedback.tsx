"use client";

import { AlertTriangle, Info, RefreshCw } from "lucide-react";

interface NoticeBannerProps {
  tone?: "warning" | "info";
  message: string;
  onRetry?: () => void;
}

export function NoticeBanner({
  tone = "warning",
  message,
  onRetry,
}: NoticeBannerProps) {
  const Icon = tone === "warning" ? AlertTriangle : Info;
  const accentColor = tone === "warning" ? "var(--gold)" : "var(--emerald)";

  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm"
      style={{
        backgroundColor: "var(--surface)",
        borderColor: "var(--border-strong)",
      }}
    >
      <div className="flex items-center gap-2.5">
        <Icon className="h-4 w-4 shrink-0" style={{ color: accentColor }} />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors hover:bg-[var(--surface-2)] cursor-pointer"
          style={{ borderColor: "var(--border-strong)" }}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Muat Ulang
        </button>
      )}
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  message: string;
  requestId?: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = "Gagal Memuat Data",
  message,
  requestId,
  onRetry,
}: ErrorStateProps) {
  return (
    <div
      className="flex flex-col items-center justify-center gap-3 rounded-2xl border px-6 py-12 text-center"
      style={{
        backgroundColor: "var(--surface)",
        borderColor: "var(--border)",
      }}
    >
      <AlertTriangle className="h-8 w-8" style={{ color: "var(--accent)" }} />
      <div className="space-y-1 max-w-md">
        <h2 className="text-base font-bold">{title}</h2>
        <p className="text-sm" style={{ color: "var(--text-muted)" }}>
          {message}
        </p>
        {requestId && (
          <p
            className="font-mono text-[11px] pt-1"
            style={{ color: "var(--text-muted)" }}
          >
            ID Referensi: {requestId}
          </p>
        )}
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-1 inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-[#f3f1eb] transition-colors cursor-pointer"
          style={{ backgroundColor: "var(--accent)" }}
        >
          <RefreshCw className="h-4 w-4" />
          Coba Lagi
        </button>
      )}
    </div>
  );
}
