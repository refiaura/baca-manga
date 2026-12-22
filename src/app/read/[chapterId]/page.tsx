import { Suspense } from "react";
import type { Metadata } from "next";
import { MangaReaderClient } from "@/components/reader/MangaReaderClient";

export const metadata: Metadata = {
  title: "Membaca Chapter",
  description: "Pembaca manga interaktif dengan mode Long Strip, RTL/LTR, dan Data Saver.",
};

export default async function ReadChapterPage({
  params,
}: {
  params: Promise<{ chapterId: string }>;
}) {
  const { chapterId } = await params;
  const decoded = decodeURIComponent(chapterId);
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-[#0a0b0d] text-sm text-[#a09d96]">
          Memuat pembaca...
        </div>
      }
    >
      <MangaReaderClient key={decoded} chapterId={decoded} />
    </Suspense>
  );
}
