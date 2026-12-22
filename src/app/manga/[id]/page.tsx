import type { Metadata } from "next";
import { MangaDetailClient } from "@/components/manga/MangaDetailClient";

export const metadata: Metadata = {
  title: "Detail Manga",
  description: "Informasi lengkap manga, sinopsis, rating, dan daftar chapter multi-bahasa.",
};

export default async function MangaDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MangaDetailClient mangaId={decodeURIComponent(id)} />;
}
