import type { Metadata } from "next";
import { LibraryClient } from "@/components/library/LibraryClient";

export const metadata: Metadata = {
  title: "Library & Riwayat Baca",
  description:
    "Kelola bookmark, riwayat baca otomatis, dan cadangan JSON lokal tanpa login.",
};

export default function LibraryPage() {
  return <LibraryClient />;
}
