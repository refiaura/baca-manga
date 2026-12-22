import { Suspense } from "react";
import type { Metadata } from "next";
import { SearchClient } from "@/components/search/SearchClient";

export const metadata: Metadata = {
  title: "Jelajah & Pencarian Manga",
  description:
    "Cari dan filter manga berdasarkan judul, genre, status, dan bahasa terjemahan Indonesia atau Inggris.",
};

export default function SearchPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
          <div className="skeleton h-10 w-64 rounded-lg" />
        </div>
      }
    >
      <SearchClient />
    </Suspense>
  );
}
