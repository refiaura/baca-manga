# Riset & Evaluasi API Manga Gratis yang Andal — Baca Manga

> **Tanggal Riset:** Desember 2026  
> **Tujuan:** Menentukan sumber API manga yang **gratis**, **stabil ("selalu connect")**, memiliki dukungan baca chapter bergambar, serta memahami batasan teknis agar aplikasi **Baca Manga** tidak mudah putus atau terblokir.

---

## 1. Ringkasan Eksekutif

Di ekosistem manga publik, **tidak ada satu pun API tunggal yang 100% tanpa batas** karena biaya bandwidth gambar halaman manga sangat tinggi serta adanya isu hak cipta (DMCA). Namun, dengan menggabungkan **API resmi/komunitas yang stabil** dan **arsitektur Backend-for-Frontend (BFF) Proxy + Caching + Fallback**, aplikasi dapat mencapai ketersediaan tinggi dan pengalaman baca yang mulus secara **gratis**.

### Rekomendasi Arsitektur API Terbaik (Hybrid Multi-Provider)

| Peran | Provider API | Biaya & Auth | Fungsi Utama | Tingkat Stabilitas |
| :--- | :--- | :--- | :--- | :--- |
| **Primary Reader & Catalog** | **MangaDex API v5** (`https://api.mangadex.org`) | Gratis, **tanpa API key** untuk baca publik | Katalog manga, pencarian, daftar chapter multi-bahasa (`id`, `en`, dll.), dan gambar halaman chapter via **MangaDex@Home** | **Tinggi** (API resmi OpenAPI, aktif sejak lama, non-profit) |
| **Metadata Enrichment & Fallback** | **AniList GraphQL API** (`https://graphql.anilist.co`) | Gratis, **tanpa API key** untuk publik | Skor/rating, sinopsis kaya, trending/populer, karakter, rekomendasi, dan fallback saat MangaDex cooldown | **Sangat Tinggi** (CORS-friendly, cepat, sangat stabil) |
| **Secondary Metadata Fallback** | **Jikan REST API v4** (`https://api.jikan.moe/v4`) | Gratis, open-source, **tanpa API key** | Data MyAnimeList (ranking MAL, skor, ulasan, genre, rekomendasi) | **Tinggi** (open-source & terawat aktif) |
| **Release Tracking (Opsional Phase 2)** | **MangaUpdates API v1** (`https://api.mangaupdates.com/v1`) | Gratis untuk baca publik | Pelacakan rilisan chapter baru dan metadata seri | **Tinggi** |

---

## 2. Evaluasi Mendalam Kandidat API Manga (Status 2026)

### 2.1 MangaDex API v5 (Rekomendasi Utama untuk Baca Chapter)

- **Base URL:** `https://api.mangadex.org`
- **Dokumentasi Resmi:** `https://api.mangadex.org/docs/` (Swagger/OpenAPI tersedia)
- **Biaya:** Gratis (non-profit, **dilarang penggunaan komersial / memasang iklan** yang melanggar kebijakan MangaDex).
- **Dukungan Bahasa Indonesia:** Ya, mendukung filter `availableTranslatedLanguage[]=id` dan `translatedLanguage[]=id` (serta fallback `en`).
- **Kualitas Gambar:** Menyediakan 2 mode resmi melalui `GET /at-home/server/{chapterId}`:
  - `data`: Kualitas asli (resolusi penuh).
  - `data-saver`: Kualitas terkompresi (sangat cocok untuk pengguna mobile Indonesia agar hemat kuota & cepat dimuat).

#### Syarat Teknis Wajib agar "Selalu Connect" & Tidak Kena Blokir IP
MangaDex menerapkan aturan anti-abuse ketat (termasuk pembaruan *API Abuse Enforcement* pada 2026). Jika dilanggar, IP server dapat terkena HTTP `429`, `403`, hingga blokir sementara/permanen:

1. **Wajib Server-Side Proxy (BFF) untuk API & Gambar:**
   - MangaDex **tidak mengizinkan CORS** dari situs pihak ketiga dan **melarang hotlinking** langsung ke `uploads.mangadex.org` atau node `MangaDex@Home` (hotlink akan diganti gambar placeholder/error).
   - Semua panggilan API dan pengambilan gambar **harus melalui proxy backend** aplikasi kita.
2. **Header HTTP Wajib:**
   - Wajib menyertakan header `User-Agent` yang jujur dan tidak di-spoof, contoh: `BacaManga/1.0 (+https://github.com/refiaura/baca-manga)`.
   - **Dilarang** mengirim header `Via` (non-transparent proxy).
   - **Dilarang** mengirim header `Authorization` atau `Referer` saat mengambil gambar dari node `MangaDex@Home`.
3. **Rate Limit Resmi (per IP):**
   - **Global:** ~5 request/detik per IP.
   - **`GET /at-home/server/{chapterId}`:** 40 request/menit.
   - **`GET /manga/random`:** 60 request/menit.
   - Jika menerima `429 Too Many Requests` atau `403`, sistem **wajib segera berhenti (cooldown)** dan menerapkan *exponential backoff* (jangan spam retry).
4. **Penanganan URL Dinamis `MangaDex@Home`:**
   - URL `baseUrl` yang dikembalikan `/at-home/server/{chapterId}` **jangan pernah di-hardcode** dan hanya dijamin valid selama **15 menit**.
   - Jika gagal memuat halaman setelah 15 menit (HTTP `403`/`404`), panggil ulang `/at-home/server/{chapterId}`.
   - Untuk node pihak ketiga (bukan `mangadex.org`), sangat disarankan mengirim laporan metrik ke `POST https://api.mangadex.network/report`.
5. **Atribusi & Penghormatan Konten:**
   - Wajib menampilkan kredit ke **MangaDex** dan **nama grup scanlation** (`includes[]=scanlation_group`) pada setiap chapter.
   - Beberapa judul populer dapat memiliki chapter yang dihapus karena DMCA (atau berstatus *external URL* ke MangaPlus/situs resmi); aplikasi harus menangani chapter eksternal dengan membuka tautan resmi dan menampilkan status yang jelas jika chapter tidak tersedia.

---

### 2.2 AniList GraphQL API (Enrichment & Fallback Katalog)

- **Endpoint:** `https://graphql.anilist.co`
- **Biaya & Auth:** Gratis, tanpa API key untuk data publik (OAuth2 opsional jika ingin sinkron akun AniList pengguna).
- **Rate Limit:** 30–90 request/menit (header `X-RateLimit-Remaining` disediakan).
- **Kelebihan:**
  - Satu query GraphQL dapat mengambil judul, sinopsis, skor rata-rata, popularitas, genre, cover HD, banner, dan rekomendasi sekaligus.
  - Sangat stabil, cepat, dan mendukung CORS.
- **Keterbatasan:** Hanya menyediakan metadata & database (tidak menyediakan gambar halaman chapter).

---

### 2.3 Jikan REST API v4 (Secondary Metadata Fallback)

- **Endpoint:** `https://api.jikan.moe/v4`
- **Biaya & Auth:** Gratis, open-source, tanpa API key.
- **Rate Limit:** 3 request/detik dan 60 request/menit.
- **Kelebihan:** Menyediakan skor & ranking MyAnimeList (MAL) yang sangat populer di kalangan pembaca Indonesia, lengkap dengan ulasan dan daftar rekomendasi.
- **Keterbatasan:** Hanya metadata (tidak menyediakan gambar halaman chapter); data berasal dari caching/scraping MyAnimeList sehingga kadang sedikit tertinggal dari update real-time.

---

### 2.4 API / Sumber yang Tidak Direkomendasikan sebagai Sumber Utama

| Sumber | Status 2026 | Alasan Tidak Direkomendasikan sebagai Primary |
| :--- | :--- | :--- |
| **ComicK (`comick.io` / `comick.dev`)** | Mengalami shutdown/perubahan besar (Sept 2025); kini beroperasi sebagai tracker/database, bukan host pembaca chapter | Tidak lagi menyediakan hosting gambar chapter berhak cipta secara publik; domain lama sempat mati dan banyak situs kloning palsu. |
| **API Scraper Tidak Resmi** (Consumet scraper, MangaHook, scraper web Indonesia seperti `komikcast`/`kiryuu` wrapper) | Fluktuatif / rawan putus | Bergantung pada struktur HTML situs target & proteksi Cloudflare; sering tiba-tiba HTTP 500/403 tanpa pemberitahuan. |
| **MangaPlus (Shueisha) Unofficial Client** | Protokol Protobuf internal (bukan Public API) | Legal & berkualitas resmi, tetapi tidak memiliki API publik resmi sehingga skema Protobuf dapat berubah sewaktu-waktu; lebih aman diarahkan via tautan resmi (external chapter link) dari MangaDex. |
| **Kitsu API (`kitsu.io/api/edge`)** | Aktif (JSON:API) | Valid sebagai cadangan metadata, tetapi ekosistem & kecepatan data manga masih kalah dibandingkan AniList dan Jikan. |

---

## 3. Strategi Agar Aplikasi "Selalu Connect" (High Availability)

Karena tidak ada API pihak ketiga yang memiliki SLA 100%, kunci agar **Baca Manga** terasa "selalu connect" bagi pengguna adalah **arsitektur ketahanan di sisi sistem kita**:

1. **Multi-Layer Caching (Stale-While-Revalidate):**
   - Katalog/pencarian di-cache 5–15 menit; detail manga & cover di-cache 1–24 jam; gambar halaman di-cache di CDN/Browser (`Cache-Control: public, max-age=86400, immutable`).
   - Jika upstream sedang *rate-limited* atau *down*, backend tetap menyajikan **stale cache** terakhir daripada menampilkan layar error kosong.
2. **Server-Side Rate Limiter (Token Bucket):**
   - Memastikan total request keluar ke `api.mangadex.org` tidak pernah melebihi **4 req/detik** (di bawah batas 5 req/detik) dan `/at-home/server` di bawah **35 req/menit** (di bawah batas 40/menit), dengan antrean ringan (*request coalescing* untuk request identik bersamaan).
3. **Circuit Breaker & Graceful Degradation:**
   - Jika MangaDex mengalami gangguan/timeout beruntun, Circuit Breaker terbuka (*open*) sementara:
     - Halaman Beranda, Trending, dan Pencarian otomatis mengambil metadata dari **AniList / Jikan** atau stale cache.
     - Halaman Reader menampilkan banner status jujur + tombol *Retry* (atau membaca chapter yang sudah ter-cache di browser/PWA).
4. **Provider Adapter Pattern (Pluggable Architecture):**
   - Seluruh akses API dibungkus dalam antarmuka `IMangaProvider`. Jika di masa depan pengguna ingin menambahkan provider legal lain, feed OPDS, atau server koleksi pribadi (seperti **Komga** / **Suwayomi**), cukup menambahkan satu adapter baru tanpa mengubah UI.

---

## 4. Referensi Resmi

- MangaDex API Documentation: https://api.mangadex.org/docs/
- MangaDex Limitations & Requirements: https://api.mangadex.org/docs/2-limitations/
- MangaDex Retrieving Chapter Images (`@Home`): https://api.mangadex.org/docs/04-chapter/retrieving-chapter/
- AniList GraphQL Documentation: https://docs.anilist.co/
- Jikan REST API v4 Documentation: https://docs.api.jikan.moe/
