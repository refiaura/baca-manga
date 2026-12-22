# Baca Manga (`baca-manga`)

Aplikasi web pembaca manga yang **cepat, bersih, mobile-first, gratis, dan andal ("selalu connect")** dengan fokus pada kenyamanan pembaca Indonesia (dukungan multi-bahasa `ID` & `EN`, mode hemat kuota *Data Saver*, serta arsitektur *Hybrid Free API* dengan proxy & caching berlapis).

> **Status Proyek:** Tahap Perencanaan & Review Dokumentasi (`v1.0-draft`)

---

## Indeks Dokumentasi Proyek

Silakan review dokumen perencanaan berikut sebelum masuk ke tahap implementasi kode:

| Dokumen | Deskripsi | Tautan |
| :--- | :--- | :--- |
| **PRD** *(Product Requirements Document)* | Visi produk, persona pengguna, fitur MVP vs Phase 2, user stories, user journey, risiko, dan poin review | [docs/PRD.md](./docs/PRD.md) |
| **SRS** *(Software Requirements Specification)* | Spesifikasi kebutuhan fungsional (`FR-01`–`FR-09`), antarmuka eksternal, kebutuhan non-fungsional (`NFR`), dan matriks keterlacakan | [docs/SRS.md](./docs/SRS.md) |
| **SDD** *(Software Design Document)* | Arsitektur sistem (BFF Proxy, Rate Limiter, Circuit Breaker), rekomendasi tech stack, kontrak API internal, skema data, dan diagram urutan | [docs/SDD.md](./docs/SDD.md) |
| **Riset API Manga Gratis** | Evaluasi jujur status API manga 2026 (MangaDex, AniList, Jikan, vs scraper tidak resmi) & strategi agar aplikasi selalu connect | [docs/API-RESEARCH.md](./docs/API-RESEARCH.md) |

---

## Ringkasan Strategi API Gratis & Selalu Connect

1. **Primary Reader & Catalog — MangaDex API v5 (`https://api.mangadex.org`):**
   - Gratis, tanpa API key untuk baca publik, mendukung bahasa Indonesia (`id`) & Inggris (`en`), serta menyediakan mode gambar `data-saver` dan `data` via `MangaDex@Home`.
   - Diakses melalui **BFF Proxy + Signed Image Proxy** dengan `User-Agent` valid, Token-Bucket Rate Limiter (`< 4 req/s`), dan auto-refresh URL `@Home` (15 menit) agar tidak pernah terkena blokir IP atau error hotlink/CORS.
2. **Metadata Enrichment & Fallback — AniList GraphQL & Jikan REST v4:**
   - Gratis dan sangat stabil untuk skor rating, sinopsis kaya, ranking, rekomendasi, serta mode katalog fallback jika API utama sedang cooldown/gangguan.
3. **Resilience Layer:**
   - *Stale-While-Revalidate Caching*, *Request Coalescing*, dan *Circuit Breaker* menjaga aplikasi tetap responsif dan tidak menampilkan layar error kosong.

---

## Daftar Cek Review Pemilik Proyek

- [ ] Review ruang lingkup MVP & fitur di [docs/PRD.md](./docs/PRD.md)
- [ ] Konfirmasi target platform (**Web Responsive + PWA** dulu vs mobile native)
- [ ] Konfirmasi tech stack (**Next.js App Router + TypeScript + Tailwind CSS + IndexedDB**)
- [ ] Review spesifikasi & aturan kepatuhan API di [docs/SRS.md](./docs/SRS.md) dan [docs/SDD.md](./docs/SDD.md)
- [ ] Mulai implementasi kode MVP setelah dokumentasi disetujui

---

## Atribusi & Kebijakan

Proyek ini dirancang bersifat **non-komersial dan bebas iklan** untuk mematuhi ketentuan penggunaan layanan API komunitas publik seperti **MangaDex**, **AniList**, dan **Jikan**. Seluruh kredit chapter tetap diberikan kepada kreator asli dan grup scanlation terkait.
