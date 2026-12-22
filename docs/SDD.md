# Software Design Document (SDD) — Baca Manga

| Atribut | Detail |
| :--- | :--- |
| **Nama Sistem** | **Baca Manga** (`baca-manga`) |
| **Versi Dokumen** | `v1.0-draft` |
| **Tanggal** | 22 Desember 2026 |
| **Dokumen Terkait** | [PRD.md](./PRD.md), [SRS.md](./SRS.md), [API-RESEARCH.md](./API-RESEARCH.md) |

---

## 1. Pendahuluan & Tujuan Desain

Dokumen Software Design Document (SDD) ini menjabarkan arsitektur teknis, pemilihan teknologi, struktur modul, kontrak API internal, skema data, alur interaksi, dan strategi keandalan untuk mengimplementasikan kebutuhan pada [SRS.md](./SRS.md).

Fokus utama desain arsitektur ini adalah menjawab dua tantangan paling kritis pada aplikasi pembaca manga gratis:
1. **Selalu Connect & Anti-Blokir:** Mencegah pemblokiran IP/rate-limit dari API gratis (MangaDex) melalui arsitektur BFF Proxy, Token-Bucket Rate Limiter, Request Coalescing, Caching berlapis (*Stale-While-Revalidate*), dan Circuit Breaker dengan fallback metadata (AniList/Jikan).
2. **Pengalaman Membaca Cepat & Hemat Data:** Streaming proxy gambar yang aman (anti-SSRF), auto-refresh URL `MangaDex@Home` saat kedaluwarsa, preloading cerdas, dan penyimpanan lokal cepat menggunakan `IndexedDB`.

---

## 2. Rekomendasi Tech Stack & Keputusan Arsitektur (ADR)

### 2.1 Tech Stack yang Direkomendasikan (Untuk Review)

| Lapisan | Teknologi | Alasan Pemilihan |
| :--- | :--- | :--- |
| **Full-Stack & BFF Framework** | **Next.js 15+ (App Router) + TypeScript** | Menyatukan Frontend SSR/CSR dan Route Handlers (BFF + Image Proxy) dalam satu repositori, hemat biaya hosting, dan mudah di-deploy. |
| **Styling & UI** | **Tailwind CSS + shadcn/ui (Radix UI)** | Desain modern, aksesibel (WCAG AA), ringan, dan mendukung Dark/Light Mode secara bawaan. |
| **Client State & Data Fetching** | **TanStack Query (React Query) + Zustand** | Caching sisi klien yang matang, dedup request otomatis, dan manajemen preferensi/state reader yang bersih. |
| **Local Persistence (MVP)** | **IndexedDB (via `Dexie.js`) + `localStorage`** | Kapasitas besar dan cepat untuk ratusan bookmark & riwayat baca tanpa perlu server database di MVP. |
| **Server Cache & Rate Limit** | **In-Memory LRU Cache (dev/single-node)** + **Upstash Redis (opsional/prod serverless)** | Menjaga rate limit konsisten di lingkungan multi-instance/serverless serta menyimpan *stale cache* saat upstream terganggu. |
| **Database & Auth (Phase 2)** | **PostgreSQL (Prisma/Drizzle) atau Firestore + Auth.js / Firebase Auth** | Disiapkan di skema data untuk sinkronisasi akun lintas perangkat setelah MVP divalidasi. |
| **Testing** | **Vitest + Testing Library + Playwright** | Pengujian unit cepat untuk adapter/rate-limiter dan E2E untuk alur baca manga. |

### 2.2 Ringkasan Architecture Decision Records (ADR)
- **ADR-001 — BFF Proxy Wajib untuk API & Gambar:** Browser tidak pernah memanggil `api.mangadex.org` atau node `@Home` secara langsung untuk mematuhi kebijakan CORS/anti-hotlinking MangaDex dan menyembunyikan detail rate limiting.
- **ADR-002 — Signed Image Proxy Token (Anti-SSRF):** Alih-alih menerima parameter `?url=https://...` secara bebas di `/api/v1/proxy/image`, BFF menandatangani payload `{ targetUrl, exp }` dengan **HMAC-SHA256** menggunakan secret server. Proxy hanya mengambil gambar jika tanda tangan valid dan belum kedaluwarsa, sehingga **menutup total celah SSRF / open proxy**.
- **ADR-003 — Provider Adapter Pattern:** Semua sumber data dibungkus di balik interface `IMangaCatalogProvider` dan `IChapterReaderProvider` agar sistem tidak terikat mati pada satu vendor API.

---

## 3. Arsitektur Sistem Tingkat Tinggi

```mermaid
flowchart TD
    subgraph Client["Client Browser / PWA"]
        UI["UI Katalog, Detail & Reader"]
        TQ["TanStack Query Cache"]
        IDB["IndexedDB (Bookmark & History)"]
        UI --> TQ
        UI --> IDB
    end

    subgraph BFF["Next.js BFF & Image Proxy Server"]
        API["REST API Route Handlers (/api/v1/*)"]
        IMG["Signed Image Proxy (/api/v1/proxy/image)"]
        CACHE["Cache Layer (LRU / Redis + Stale Fallback)"]
        RL["Token-Bucket Rate Limiter + Coalescer"]
        CB["Circuit Breaker & Fallback Orchestrator"]

        API --> CACHE
        CACHE -->|"Cache Miss / Revalidate"| CB
        CB --> RL
        IMG --> RL
    end

    subgraph Providers["Provider Adapters"]
        MD["MangaDexAdapter (Primary Catalog + Chapters)"]
        AL["AniListAdapter (Metadata Enrichment + Fallback)"]
        JK["JikanAdapter (Secondary Metadata Fallback)"]
    end

    subgraph External["External Free APIs"]
        EXT_MD["api.mangadex.org"]
        EXT_AH["MangaDex@Home CDN Nodes"]
        EXT_AL["graphql.anilist.co"]
        EXT_JK["api.jikan.moe/v4"]
    end

    TQ -->|"HTTPS JSON"| API
    UI -->|"HTTPS Image Stream"| IMG

    RL --> MD
    CB --> AL
    CB --> JK

    MD --> EXT_MD
    IMG --> EXT_AH
    AL --> EXT_AL
    JK --> EXT_JK
```

---

## 4. Desain Komponen & Modul

### 4.1 Struktur Direktori Proyek (Target Implementasi)

```text
baca-manga/
├── docs/
│   ├── API-RESEARCH.md         # Evaluasi & strategi API manga gratis
│   ├── PRD.md                  # Product Requirements Document
│   ├── SRS.md                  # Software Requirements Specification
│   └── SDD.md                  # Software Design Document
├── src/
│   ├── app/
│   │   ├── page.tsx            # Beranda (Populer, Update Terbaru, Lanjut Baca)
│   │   ├── search/page.tsx     # Pencarian & Filter Lanjutan
│   │   ├── manga/[id]/page.tsx # Detail Manga & Daftar Chapter
│   │   ├── read/[chapterId]/page.tsx  # Manga Reader Interaktif
│   │   ├── library/page.tsx    # Bookmark, Riwayat Baca & Backup JSON
│   │   └── api/v1/             # BFF Route Handlers
│   │       ├── manga/route.ts
│   │       ├── manga/[id]/route.ts
│   │       ├── manga/[id]/chapters/route.ts
│   │       ├── chapters/[id]/pages/route.ts
│   │       ├── proxy/image/route.ts
│   │       └── health/route.ts
│   ├── components/
│   │   ├── layout/             # Navbar, Footer (Atribusi), ThemeToggle
│   │   ├── manga/              # MangaCard, FilterBar, ChapterList
│   │   └── reader/             # LongStripViewer, PagedViewer, ReaderToolbar
│   ├── lib/
│   │   ├── providers/
│   │   │   ├── types.ts        # Interface IMangaProvider & Unified Domain Model
│   │   │   ├── mangadex.ts     # Adapter MangaDex API v5
│   │   │   ├── anilist.ts      # Adapter AniList GraphQL
│   │   │   ├── jikan.ts        # Adapter Jikan REST v4
│   │   │   └── orchestrator.ts # Circuit Breaker & Fallback Coordinator
│   │   ├── resilience/
│   │   │   ├── rate-limiter.ts # Token Bucket + 429 Cooldown
│   │   │   ├── cache.ts        # SWR Cache Abstraction (Memory / Redis)
│   │   │   └── circuit-breaker.ts
│   │   ├── security/
│   │   │   └── image-token.ts  # HMAC-SHA256 Sign & Verify untuk Image Proxy
│   │   └── storage/
│   │       └── db.ts           # Skema Dexie (IndexedDB) + Export/Import JSON
└── tests/
    ├── unit/                   # Adapter, RateLimiter, Token HMAC, Parser
    └── e2e/                    # Playwright Reader & Navigation Flows
```

### 4.2 Abstraksi Provider Adapter (`IMangaProvider`)

```typescript
export interface MangaSummary {
  id: string;                  // Format: "md:<uuid>" atau "al:<id>"
  source: "mangadex" | "anilist" | "jikan";
  title: string;
  altTitles: string[];
  coverProxyUrl: string;       // URL aman menuju /api/v1/proxy/image?token=...
  status: "ongoing" | "completed" | "hiatus" | "cancelled" | "unknown";
  availableLanguages: string[];
  rating?: number;
  tags: string[];
  readable: boolean;           // false jika hanya metadata fallback (AniList/Jikan)
}

export interface ChapterItem {
  id: string;
  mangaId: string;
  volume: string | null;
  chapter: string | null;
  title: string | null;
  language: string;            // ISO 639-1: "id", "en", dll.
  pagesCount: number;
  publishAt: string;           // ISO 8601
  scanlationGroups: { id: string; name: string }[];
  externalUrl: string | null;  // Jika chapter di-host resmi di situs eksternal
}

export interface ChapterPages {
  chapterId: string;
  quality: "data" | "data-saver";
  expiresAt: number;           // Epoch ms (estimasi 15 menit dari fetch)
  pages: {
    index: number;
    proxyUrl: string;          // Signed proxy URL (bukan raw @Home URL)
  }[];
}
```

### 4.3 Mekanisme Ketahanan Koneksi (Resilience Layer)
1. **Token-Bucket Rate Limiter + Global Cooldown:**
   - Bucket Global MangaDex: kapasitas 4 token, isi ulang 4 token/detik.
   - Bucket `@Home`: kapasitas 35 token, isi ulang per menit.
   - Jika respons upstream `429` atau `403`, baca header `Retry-After` (atau default cooldown 30 detik), hentikan seluruh request keluar ke host tersebut sampai cooldown selesai, dan langsung kembalikan *stale cache* bila ada.
2. **In-Flight Request Coalescing (Singleflight):**
   - Jika 20 pengguna membuka Beranda atau Chapter yang sama secara bersamaan saat *cache miss*, hanya **1 request** yang dikirim ke MangaDex; 19 lainnya menunggu promise yang sama.
3. **Circuit Breaker:**
   - State `CLOSED` -> jika 5 kegagalan upstream beruntun dalam 60 detik -> berubah menjadi `OPEN` selama 30 detik -> masuk `HALF_OPEN` (izinkan 1 probe request) -> jika sukses kembali `CLOSED`.

---

## 5. Desain API Internal (BFF Contract)

Semua endpoint berada di bawah prefix `/api/v1` dan mengembalikan amplop JSON konsisten:

```json
{
  "data": { },
  "meta": {
    "source": "mangadex",
    "cached": true,
    "stale": false,
    "requestId": "req_9f2a8c1b"
  }
}
```

| Method | Endpoint | Deskripsi | Cache TTL (Fresh / Stale) |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/manga` | Daftar & pencarian manga (`q`, `lang`, `tags`, `status`, `sort`, `limit`, `offset`) | 5 menit / 1 jam |
| `GET` | `/api/v1/manga/:id` | Detail manga + enrichment metadata AniList/Jikan (asinkron/cached) | 30 menit / 24 jam |
| `GET` | `/api/v1/manga/:id/chapters` | Daftar chapter (`lang`, `order`, `limit`, `offset`), filter `publishAt <= now` & `BLOCKED_GROUPS` | 5 menit / 1 jam |
| `GET` | `/api/v1/chapters/:id/pages` | Mengambil daftar signed proxy URL halaman (`quality=data-saver\|data`, `refresh=true`) | 10 menit (maks < 15 menit `@Home`) |
| `GET` | `/api/v1/proxy/image` | Stream gambar cover/halaman berbasis `?token=<signed-hmac-token>` | `Cache-Control: public, max-age=86400, immutable` |
| `GET` | `/api/v1/tags` | Daftar tag/genre resmi MangaDex | 24 jam / 7 hari |
| `GET` | `/api/v1/health` | Status kesehatan BFF, state Circuit Breaker, dan konektivitas provider | No cache |

### Standar Kode Error BFF
- `400 BAD_REQUEST` — Parameter query tidak valid (mis. `limit > 100` atau `offset + limit > 10000`).
- `403 INVALID_IMAGE_TOKEN` — Token proxy gambar tidak valid atau kedaluwarsa (klien memicu auto-refresh halaman).
- `404 NOT_FOUND` — Manga atau chapter tidak ditemukan.
- `451 UNAVAILABLE_FOR_LEGAL_REASONS` — Chapter berasal dari grup yang meminta penghapusan (`BLOCKED_GROUPS`).
- `429 RATE_LIMITED` — Upstream sedang cooldown dan tidak ada stale cache tersedia (menyertakan `retryAfterSeconds`).
- `503 UPSTREAM_UNAVAILABLE` — Provider utama gangguan; metadata fallback dapat tetap dipakai di endpoint katalog.

---

## 6. Desain Data & Penyimpanan

### 6.1 Penyimpanan Lokal MVP (`IndexedDB` via Dexie)

| Tabel Lokal | Primary Key | Kolom Utama | Indeks |
| :--- | :--- | :--- | :--- |
| `bookmarks` | `mangaId` | `title`, `coverUrl`, `status`, `addedAt`, `lastCheckedChapterId` | `addedAt` |
| `readingHistory` | `mangaId` | `title`, `coverUrl`, `lastChapterId`, `lastChapterNumber`, `lastPageIndex`, `totalPages`, `language`, `updatedAt` | `updatedAt` |
| `chapterReadMarks` | `chapterId` | `mangaId`, `readAt` | `mangaId` |
| `preferences` (`localStorage`) | `baca-manga:prefs:v1` | `theme`, `preferredLangs`, `readingMode`, `readingDirection`, `imageQuality` | — |

### 6.2 Skema Database Relasional (Persiapan Phase 2 — Cloud Sync)

```mermaid
erDiagram
    USERS ||--o{ BOOKMARKS : "memiliki"
    USERS ||--o{ READING_HISTORY : "mencatat"
    USERS ||--o{ USER_PREFERENCES : "mengatur"

    USERS {
        uuid id PK
        string email UK
        string display_name
        string avatar_url
        timestamp created_at
    }

    BOOKMARKS {
        uuid id PK
        uuid user_id FK
        string manga_id
        string source
        string reading_status
        string cached_title
        string cached_cover
        timestamp created_at
    }

    READING_HISTORY {
        uuid id PK
        uuid user_id FK
        string manga_id
        string chapter_id
        string chapter_number
        int last_page_index
        int total_pages
        string language
        timestamp updated_at
    }

    USER_PREFERENCES {
        uuid user_id PK
        string theme
        string reading_mode
        string image_quality
        string preferred_languages
        timestamp updated_at
    }
```

---

## 7. Alur Urutan Utama (Sequence Diagrams)

### 7.1 Membaca Chapter & Auto-Refresh URL `MangaDex@Home`

```mermaid
sequenceDiagram
    actor User as Pembaca
    participant Reader as Frontend Reader
    participant BFF as Next.js BFF & Proxy
    participant MD as MangaDex API
    participant AH as MangaDex@Home Node

    User->>Reader: Buka Chapter (quality = data-saver)
    Reader->>BFF: GET /api/v1/chapters/{id}/pages?quality=data-saver
    BFF->>MD: GET /at-home/server/{id} (User-Agent valid, rate-limited)
    MD-->>BFF: baseUrl, hash, dataSaver[]
    BFF->>BFF: Generate Signed HMAC Image Tokens (TTL 14m)
    BFF-->>Reader: Daftar pages[] berisi proxyUrl

    Reader->>BFF: GET /api/v1/proxy/image?token=...
    BFF->>BFF: Verifikasi HMAC Token & Host
    BFF->>AH: GET {baseUrl}/data-saver/{hash}/{file} (tanpa Auth/Referer)
    alt Berhasil (200 OK)
        AH-->>BFF: Stream Image Bytes
        BFF-->>Reader: Stream Image (Cache-Control: immutable)
        BFF--)MD: Async POST api.mangadex.network/report (success: true)
    else Token/URL Kedaluwarsa (403/404)
        AH-->>BFF: 403 / 404
        BFF--)MD: Async POST api.mangadex.network/report (success: false)
        BFF-->>Reader: 403 / 502 Image Expired
        Reader->>BFF: GET /api/v1/chapters/{id}/pages?refresh=true
        BFF->>MD: Re-fetch GET /at-home/server/{id}
        BFF-->>Reader: Daftar proxyUrl baru
        Reader->>BFF: Retry load gambar halaman
    end
```

### 7.2 Pencarian Katalog dengan Circuit Breaker & Fallback Metadata

```mermaid
sequenceDiagram
    actor User as Pembaca
    participant UI as Frontend Search
    participant BFF as BFF Orchestrator
    participant Cache as Cache (SWR)
    participant MD as MangaDex Adapter
    participant AL as AniList Adapter

    User->>UI: Cari "One Piece" (lang=id)
    UI->>BFF: GET /api/v1/manga?q=One+Piece&lang=id
    BFF->>Cache: Cek key "search:one-piece:id"
    alt Cache Fresh Hit
        Cache-->>BFF: Data Fresh
        BFF-->>UI: 200 OK (cached: true, stale: false)
    else Cache Miss / Expired
        alt Circuit Breaker CLOSED
            BFF->>MD: GET /manga?title=One+Piece&availableTranslatedLanguage[]=id
            alt MangaDex Sukses
                MD-->>BFF: Daftar Manga
                BFF->>Cache: Simpan (Fresh 5m, Stale 1h)
                BFF-->>UI: 200 OK (source: mangadex)
            else MangaDex 429 / 5xx / Timeout
                BFF->>Cache: Cek Stale Cache
                alt Ada Stale Cache
                    Cache-->>BFF: Data Stale
                    BFF-->>UI: 200 OK (stale: true, notice: "cache")
                else Tidak Ada Stale Cache
                    BFF->>AL: Query GraphQL Fallback (Metadata Only)
                    AL-->>BFF: Daftar Metadata Manga (readable: false)
                    BFF-->>UI: 200 OK (source: anilist, mode: catalog-fallback)
                end
            end
        else Circuit Breaker OPEN
            BFF->>AL: Langsung Fallback ke AniList / Stale Cache
            AL-->>BFF: Metadata Katalog
            BFF-->>UI: 200 OK (source: anilist, mode: catalog-fallback)
        end
    end
```

---

## 8. Desain Antarmuka & Pengalaman Reader

### 8.1 Tata Letak Utama
- **Header Ringkas:** Logo **Baca Manga**, kolom pencarian cepat, tautan *Library*, dan toggle *Dark/Light Mode*.
- **Beranda:**
  1. Baris **"Lanjut Baca"** (muncul otomatis jika ada riwayat lokal, dengan progress bar chapter).
  2. Grid **"Update Terbaru (`ID` / `EN`)"** dengan badge bahasa dan waktu rilis.
  3. Carousel/Grid **"Populer & Trending"**.
- **Manga Reader (Imersif):**
  - Header & bottom control bar otomatis tersembunyi (*auto-hide*) saat membaca dan muncul saat layar diketuk di tengah atau kursor digerakkan.
  - Panel Pengaturan Cepat (Drawer/Modal): pilih *Long Strip* / *Single Page RTL* / *Single Page LTR*, *Data Saver* / *Original*, dan *Fit Width* / *Fit Height*.
  - Indikator progres tipis di tepi bawah (`Halaman 4 / 21 — Ch. 112`).

---

## 9. Keamanan, Kepatuhan, & Observabilitas

1. **Perlindungan SSRF pada Image Proxy:**
   - Secret HMAC (`IMAGE_PROXY_SECRET`) disimpan di environment variable server (tidak pernah diekspos ke client bundle).
   - Validasi ketat `Content-Type` respons upstream hanya mengizinkan `image/jpeg`, `image/png`, `image/webp`, `image/gif`, `image/avif` serta batas ukuran file maksimum (mis. 15 MB per halaman).
2. **Header Hygiene (Kepatuhan MangaDex):**
   - Menetapkan `User-Agent: BacaManga/1.0 (+https://github.com/refiaura/baca-manga)`.
   - Menghapus header `Via`, `Referer`, `Origin`, `Cookie`, dan `Authorization` sebelum mengirim permintaan ke server gambar.
3. **Observabilitas & Logging:**
   - Setiap request BFF memiliki `requestId` unik.
   - Untuk setiap error `4xx`/`5xx` dari MangaDex, server mencatat header `X-Request-ID` dari respons MangaDex untuk keperluan pelaporan/debugging sesuai panduan resmi MangaDex.
   - Endpoint `/api/v1/health` memantau status setiap provider (`UP`, `DEGRADED`, `OPEN`).

---

## 10. Strategi Pengujian & Deployment

| Jenis Pengujian | Cakupan | Alat |
| :--- | :--- | :--- |
| **Unit Tests** | Normalisasi response MangaDex/AniList/Jikan, Token Bucket Rate Limiter, Circuit Breaker transitions, verifikasi HMAC image token, filter `publishAt <= now` | Vitest |
| **Integration / Contract Tests** | Pengujian Route Handlers `/api/v1/*` menggunakan mock HTTP server (MSW) untuk simulasi `200`, `429 Retry-After`, `403 @Home expired`, dan `503 fallback` | Vitest + MSW |
| **End-to-End (E2E) Tests** | Alur cari manga -> buka detail -> ganti bahasa `ID`/`EN` -> buka reader -> auto-simpan riwayat -> ekspor/impor bookmark | Playwright |
| **CI/CD** | Lint, Typecheck, Unit & Integration tests otomatis di setiap Pull Request via GitHub Actions | GitHub Actions |
