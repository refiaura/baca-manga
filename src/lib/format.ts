import type { MangaStatus } from "@/lib/providers/types";

export const STATUS_LABELS_ID: Record<MangaStatus, string> = {
  ongoing: "Berlangsung",
  completed: "Tamat",
  hiatus: "Hiatus",
  cancelled: "Dibatalkan",
  unknown: "Tidak Diketahui",
};

export const LANG_LABELS: Record<string, string> = {
  id: "ID",
  en: "EN",
  all: "Semua",
};

export function formatRelativeTimeId(isoDate?: string | null): string {
  if (!isoDate) return "";
  const ts = Date.parse(isoDate);
  if (Number.isNaN(ts)) return "";

  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "Baru saja";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} jam lalu`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 30) return `${diffDay} hari lalu`;
  const diffMonth = Math.floor(diffDay / 30);
  if (diffMonth < 12) return `${diffMonth} bln lalu`;
  return `${Math.floor(diffMonth / 12)} thn lalu`;
}

export function formatNumberCompact(value?: number | null): string {
  if (value == null) return "-";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}jt`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}rb`;
  return String(value);
}
