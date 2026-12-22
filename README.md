# Baca Manga (`baca-manga`)

Aplikasi web pembaca manga yang **cepat, bersih, mobile-first, gratis, dan andal ("selalu connect")** dengan fokus pada kenyamanan pembaca Indonesia (dukungan multi-bahasa `ID` & `EN`, mode hemat kuota *Data Saver*, serta arsitektur *Hybrid Free API* dengan BFF proxy & caching berlapis).

> **Status Proyek:** MVP Phase 1 Terimplementasi (Next.js App Router + TypeScript + Tailwind CSS + IndexedDB)

---

## Fitur Utama MVP

- **Beranda & Eksplorasi:** Update chapter terbaru (`ID` / `EN` / `Semua`), manga populer, dan strip **Lanjut Baca** otomatis dari riwayat lokal.
- **Pencarian & Filter Lanjutan:** Pencarian judul (*debounce 350 ms*), filter bahasa, status publikasi, urutan, multi-genre, dan paginasi patuh batas MangaDex.
- **Detail Manga & Metadata Enrichment:** Cover, sinopsis (prioritas `ID` -> `EN`), rating & rekomendasi diperkaya oleh **AniList GraphQL** / **Jikan v4**, serta daftar chapter lengkap dengan **atribusi grup scanlation** dan tanda sudah dibaca.
- **Manga Reader Interaktif:**
  - Mode **Long Strip** (gulir vertikal), **Single Page RTL** (kanan ke kiri), dan **Single Page LTR** (kiri ke kanan).
  - Pilihan kualitas **Data Saver** (hemat kuota) & **Original HD**.
  - Preloading 3 halaman berikutnya, shortcut keyboard (`←`, `→`, `Space`, `F`), zona ketuk mobile, dan **auto-refresh URL `MangaDex@Home`** bila token 15 menit kedaluwarsa.
- **Library Lokal (Tanpa Login):** Bookmark, riwayat baca otomatis (`IndexedDB` via `Dexie.js`), serta **Ekspor / Impor Backup JSON** tervalidasi `Zod`.
- **Arsitektur Anti-Putus ("Selalu Connect"):**
  - Server-Side BFF + **Signed HMAC-SHA256 Image Proxy** (anti-SSRF & bebas hotlink/CORS).
  - **Token-Bucket Rate Limiter** (`< 4 req/s` global, `< 35 req/min` `@Home`), **429 Cooldown**, dan **Singleflight Request Coalescing**.
  - **LRU Stale-While-Revalidate Cache** + **Circuit Breaker** dengan fallback katalog otomatis ke AniList / Jikan.

---

## Menjalankan Secara Lokal

```bash
# 1. Install dependensi
npm install

# 2. Salin konfigurasi environment (opsional untuk development lokal)
cp .env.example .env.local

# 3. Jalankan dev server
npm run dev
```

Buka `http://localhost:3000` di browser.

### Perintah Verifikasi

```bash
npm run typecheck   # Validasi TypeScript
npm run lint        # ESLint + Next.js & React Compiler rules
npm test            # Unit tests (Vitest)
npm run build       # Production build
```

---

## Indeks Dokumentasi Proyek

| Dokumen | Deskripsi | Tautan |
| :--- | :--- | :--- |
| **PRD** *(Product Requirements Document)* | Visi produk, persona, KPI, cakupan MVP vs Phase 2, user stories, user journey, risiko & roadmap | [docs/PRD.md](./docs/PRD.md) |
| **SRS** *(Software Requirements Specification)* | Kebutuhan fungsional (`FR-01`–`FR-09`), antarmuka eksternal, `NFR`, dan matriks keterlacakan | [docs/SRS.md](./docs/SRS.md) |
| **SDD** *(Software Design Document)* | Arsitektur BFF Proxy, Rate Limiter, Circuit Breaker, kontrak API `/api/v1/*`, skema IndexedDB & Phase 2 ERD | [docs/SDD.md](./docs/SDD.md) |
| **Riset API Manga Gratis** | Evaluasi API manga gratis 2026 (MangaDex, AniList, Jikan vs scraper tidak resmi) & strategi koneksi stabil | [docs/API-RESEARCH.md](./docs/API-RESEARCH.md) |

---

## Atribusi & Kebijakan

Proyek ini bersifat **non-komersial dan bebas iklan** untuk mematuhi ketentuan penggunaan layanan API komunitas publik seperti **MangaDex**, **AniList**, dan **Jikan**. Seluruh kredit chapter tetap diberikan kepada kreator asli dan grup scanlation terkait.
