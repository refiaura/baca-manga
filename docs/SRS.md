# Software Requirements Specification (SRS) — Baca Manga

| Atribut | Detail |
| :--- | :--- |
| **Standar Acuan** | ISO/IEC/IEEE 29148 / IEEE 830 (Disesuaikan untuk proyek web modern) |
| **Nama Sistem** | **Baca Manga** (`baca-manga`) |
| **Versi Dokumen** | `v1.0-draft` |
| **Tanggal** | 22 Desember 2026 |
| **Dokumen Terkait** | [PRD.md](./PRD.md), [SDD.md](./SDD.md), [API-RESEARCH.md](./API-RESEARCH.md) |

---

## 1. Pendahuluan

### 1.1 Tujuan
Dokumen Software Requirements Specification (SRS) ini mendefinisikan secara lengkap, terukur, dan dapat diuji seluruh kebutuhan fungsional, kebutuhan antarmuka eksternal, serta kebutuhan non-fungsional untuk sistem **Baca Manga** versi MVP (Phase 1) serta persiapan arsitektur untuk Phase 2.

### 1.2 Ruang Lingkup Sistem
**Baca Manga** adalah aplikasi web (*Responsive Web App / PWA*) pembaca manga yang berfungsi sebagai klien modern dan lapisan *Backend-for-Frontend (BFF)* untuk mengakses data manga publik gratis (utamanya **MangaDex API v5**, diperkaya **AniList GraphQL** dan **Jikan REST API v4**), lengkap dengan proxy gambar yang mematuhi kebijakan API, sistem caching untuk ketahanan koneksi, pembaca manga multi-mode, serta manajemen bookmark dan riwayat baca lokal.

### 1.3 Definisi, Akronim, dan Singkatan

| Istilah | Definisi |
| :--- | :--- |
| **BFF** | *Backend-for-Frontend* — lapisan server perantara antara browser klien dan API eksternal. |
| **MangaDex@Home** | Jaringan CDN terdistribusi milik MangaDex untuk menyajikan file gambar halaman chapter. |
| **Data Saver** | Mode gambar terkompresi dari MangaDex untuk menghemat bandwidth dan mempercepat pemuatan. |
| **RTL / LTR** | *Right-to-Left* (arah baca manga Jepang) / *Left-to-Right* (arah baca komik Barat). |
| **Long Strip** | Mode baca vertikal berkelanjutan (*vertical scroll*), populer untuk mobile dan manhwa/webtoon. |
| **SWR** | *Stale-While-Revalidate* — strategi cache yang menyajikan data lama terlebih dahulu sambil memperbarui di latar belakang. |
| **SSRF** | *Server-Side Request Forgery* — kerentanan keamanan di mana proxy server disalahgunakan untuk mengakses URL internal/berbahaya. |
| **MoSCoW** | Skala prioritas: *Must Have*, *Should Have*, *Could Have*, *Won't Have (this phase)*. |

---

## 2. Deskripsi Umum

### 2.1 Perspektif Sistem
Sistem **Baca Manga** tidak menghosting konten manga sendiri. Sistem bekerja sebagai:
1. **Frontend Client (Browser/PWA):** Merender antarmuka eksplorasi, pencarian, halaman detail, reader interaktif, serta menyimpan preferensi, bookmark, dan riwayat baca di penyimpanan lokal browser (`IndexedDB` / `localStorage`).
2. **BFF API & Image Proxy Server:** Menerima permintaan dari klien, mengatur batas laju (*rate limiting*), mengelola cache berlapis, meneruskan permintaan ke API eksternal secara patuh kebijakan, memproksi gambar chapter/cover tanpa hotlinking, dan menerapkan fallback metadata saat layanan utama terganggu.

### 2.2 Kelas dan Karakteristik Pengguna
- **Guest Reader (MVP Utama):** Pengunjung tanpa akun yang dapat langsung mencari, membaca manga, mengubah preferensi reader, dan menyimpan bookmark/riwayat di perangkat masing-masing.
- **Registered Reader (Phase 2):** Pengguna yang masuk melalui OAuth untuk menyinkronkan koleksi dan progres baca lintas perangkat.

### 2.3 Batasan Teknis & Kebijakan (Constraints)
- **Kepatuhan MangaDex API:**
  - Wajib menyertakan header `User-Agent` valid dan non-spoofed.
  - Dilarang menyertakan header `Via` pada request ke MangaDex.
  - Dilarang hotlinking langsung gambar dari `uploads.mangadex.org` atau node `@Home`; wajib melalui proxy server.
  - Dilarang mengirim header `Authorization` atau `Referer` ke node gambar `MangaDex@Home`.
  - Wajib mematuhi rate limit global (`≤ 5 req/detik`), `/at-home/server/{id}` (`≤ 40 req/menit`), dan segera *cooldown* saat HTTP `429`/`403`.
  - Wajib menampilkan atribusi MangaDex dan kredit grup scanlation; dilarang monetisasi iklan komersial yang melanggar aturan MangaDex.
- **Filter Konten Default:** Secara default hanya menampilkan rating `safe` dan `suggestive`; kategori `pornographic` dikecualikan pada MVP.

### 2.4 Asumsi dan Ketergantungan
- API publik MangaDex v5, AniList GraphQL, dan Jikan v4 tetap tersedia untuk akses baca publik tanpa biaya.
- Pengguna menggunakan browser modern (Chrome, Firefox, Safari, Edge versi terbaru) dengan dukungan JavaScript, ES2022, dan `IndexedDB`.

---

## 3. Kebutuhan Fungsional (Functional Requirements)

### 3.1 Katalog & Eksplorasi (`FR-01`)
- **FR-01.1 (Must):** Sistem harus menampilkan halaman Beranda yang memuat minimal tiga bagian: **Populer Saat Ini**, **Update Chapter Terbaru** (difilter sesuai bahasa pilihan pengguna, default `id` dan/atau `en`), serta **Baru Ditambahkan / Trending**.
- **FR-01.2 (Must):** Sistem harus memfilter chapter terjadwal masa depan (`publishAt <= now`) agar daftar update terbaru tidak menampilkan chapter yang belum rilis.
- **FR-01.3 (Should):** Sistem harus menampilkan section **"Lanjut Baca"** di bagian atas Beranda jika pengguna memiliki riwayat baca lokal.

### 3.2 Pencarian & Penyaringan (`FR-02`)
- **FR-02.1 (Must):** Pengguna dapat mencari manga berdasarkan kata kunci judul (dengan *debounce* minimal 350 ms untuk mencegah spam request).
- **FR-02.2 (Must):** Pengguna dapat memfilter hasil pencarian berdasarkan:
  - Bahasa terjemahan tersedia (`id`, `en`, atau semua),
  - Genre / Tag (inklusi & eksklusi),
  - Status publikasi (`ongoing`, `completed`, `hiatus`, `cancelled`),
  - Urutan (*Relevance*, *Most Followed*, *Latest Uploaded Chapter*, *Rating*).
- **FR-02.3 (Must):** Sistem harus mendukung paginasi yang membatasi `limit ≤ 100` dan `offset + limit ≤ 10.000` sesuai batas keras MangaDex API.

### 3.3 Detail Manga & Enrichment Metadata (`FR-03`)
- **FR-03.1 (Must):** Halaman detail manga harus menampilkan: cover, judul utama, judul alternatif, nama author & artist, status, tahun rilis, daftar tag/genre, dan sinopsis (prioritas bahasa `id`, fallback ke `en`).
- **FR-03.2 (Should):** Sistem harus memperkaya metadata detail (skor rating komunitas, ranking, dan rekomendasi seri serupa) dari **AniList GraphQL** atau **Jikan v4** secara asinkron (*non-blocking*) sehingga keterlambatan enrichment tidak menghalangi tampilan detail utama.
- **FR-03.3 (Must):** Halaman detail harus menampilkan daftar chapter yang dapat difilter berdasarkan bahasa (`id`, `en`, semua), diurutkan (Terbaru / Terlama), dan menampilkan: nomor volume, nomor chapter, judul chapter, waktu rilis, dan **nama grup scanlation**.
- **FR-03.4 (Must):** Jika daftar chapter suatu manga melebihi 100 chapter, sistem harus mendukung paginasi atau pemuatan bertahap hingga seluruh daftar chapter dapat diakses tanpa memutus navigasi *Prev/Next*.

### 3.4 Manga Reader Interaktif (`FR-04`)
- **FR-04.1 (Must):** Reader harus mendukung mode tampilan:
  - **Long Strip (Vertical Scroll)** — default pada layar mobile (`< 768px`),
  - **Single Page** dengan pilihan arah baca **RTL** (kanan ke kiri) dan **LTR** (kiri ke kanan).
- **FR-04.2 (Must):** Reader harus menyediakan pengaturan kualitas gambar **Data Saver** (default pada koneksi/layar mobile) dan **Original (HD)** yang dapat diubah langsung di dalam reader.
- **FR-04.3 (Must):** Reader harus melakukan *preloading* minimal 2–3 halaman ke depan agar perpindahan halaman terasa instan.
- **FR-04.4 (Must):** Reader harus menyediakan navigasi:
  - Tombol Chapter Sebelumnya (*Prev*) dan Berikutnya (*Next*) dalam bahasa yang sama,
  - Pemilih halaman (*page slider* / dropdown nomor halaman),
  - Navigasi keyboard pada desktop (`ArrowLeft`, `ArrowRight`, `Space`, `F` untuk fullscreen),
  - Zona ketuk (*tap zones*) kiri/tengah/kanan pada mode halaman di mobile.
- **FR-04.5 (Must):** Jika suatu chapter memiliki `externalUrl` (misalnya rilis resmi di MangaPlus dan tidak menghosting halaman di MangaDex), sistem harus menampilkan kartu pemberitahuan jelas beserta tombol untuk membuka tautan resmi di tab baru.
- **FR-04.6 (Must):** Jika gagal memuat gambar halaman (misal karena token `baseUrl` `@Home` kedaluwarsa setelah 15 menit atau node lambat), sistem harus otomatis memanggil ulang endpoint refresh halaman (`forceRefresh=true`) maksimal 2 kali sebelum menampilkan tombol *Muat Ulang Halaman* manual kepada pengguna.

### 3.5 Proxy API & Proxy Gambar (`FR-05`)
- **FR-05.1 (Must):** Seluruh permintaan data ke API MangaDex dan seluruh permintaan gambar cover/halaman wajib melalui endpoint BFF milik sistem (bukan request langsung dari browser ke `api.mangadex.org` atau `uploads.mangadex.org`).
- **FR-05.2 (Must):** Endpoint proxy gambar wajib memvalidasi target URL terhadap daftar host yang diizinkan (*strict allowlist* + validasi token bertanda tangan/terenkripsi dari server) untuk mencegah penyalahgunaan sebagai *open proxy* / SSRF.
- **FR-05.3 (Should):** Untuk pengambilan gambar dari node non-`mangadex.org` (node volunteer `@Home`), server proxy harus melaporkan metrik keberhasilan/kegagalan ke `POST https://api.mangadex.network/report` secara asinkron (*fire-and-forget*).

### 3.6 Bookmark, Riwayat Baca, & Backup Lokal (`FR-06`)
- **FR-06.1 (Must):** Pengguna dapat menambah dan menghapus manga dari daftar **Bookmark / Library** lokal tanpa login.
- **FR-06.2 (Must):** Sistem harus secara otomatis menyimpan riwayat baca (ID manga, judul, cover, ID chapter, nomor chapter, nomor halaman terakhir, timestamp) setiap kali pengguna berpindah halaman di Reader.
- **FR-06.3 (Must):** Pengguna dapat mengekspor seluruh Bookmark dan Riwayat Baca ke file `.json` serta mengimpornya kembali (*merge* atau *replace*) dengan validasi skema.
- **FR-06.4 (Should):** Pengguna dapat menghapus satu item riwayat baca atau membersihkan seluruh riwayat baca.

### 3.7 Preferensi Pengguna & Tampilan (`FR-07`)
- **FR-07.1 (Must):** Pengguna dapat mengganti tema tampilan antara **Dark Mode** (default) dan **Light Mode** yang tersimpan secara persisten.
- **FR-07.2 (Must):** Pengguna dapat mengatur preferensi default: bahasa terjemahan (`ID`, `EN`, atau keduanya), mode baca (`Long Strip`, `Single Page RTL/LTR`), dan kualitas gambar (`Data Saver` / `Original`).

### 3.8 Penanganan Gangguan & Mode Fallback (`FR-08`)
- **FR-08.1 (Must):** Apabila MangaDex mengembalikan HTTP `429` atau `5xx`, BFF harus segera menerapkan cooldown dan menyajikan data **stale cache** (jika tersedia) disertai indikator ringan bahwa data berasal dari cache.
- **FR-08.2 (Must):** Apabila MangaDex tidak dapat dijangkau (*circuit breaker open*), halaman eksplorasi/pencarian tetap dapat menampilkan hasil katalog dari **AniList / Jikan** dengan penanda status *"Mode Katalog (Server Baca Sedang Gangguan)"*.
- **FR-08.3 (Must):** Setiap pesan error yang ditampilkan ke pengguna harus ramah dipahami dalam Bahasa Indonesia, disertai kode referensi (`requestId`) untuk debugging dan tombol *Coba Lagi*.

### 3.9 Kepatuhan Atribusi & Moderasi Grup (`FR-09`)
- **FR-09.1 (Must):** Aplikasi harus menampilkan kredit atribusi ke **MangaDex** (serta AniList/Jikan bila digunakan) di footer, dan menampilkan nama **grup scanlation** pada daftar chapter maupun header/footer Reader.
- **FR-09.2 (Should):** Sistem mendukung konfigurasi daftar blokir grup (`BLOCKED_GROUPS`) di server sehingga jika ada permintaan penghapusan dari grup scanlation, chapter dari grup tersebut disembunyikan dan mengembalikan HTTP `451 Unavailable For Legal Reasons`.

---

## 4. Kebutuhan Antarmuka Eksternal

### 4.1 Antarmuka Pengguna (User Interface)
- Desain *mobile-first responsive* untuk viewport `360px` (smartphone) hingga `1920px+` (desktop).
- Mendukung *skeleton loading* pada setiap daftar kartu dan halaman reader untuk mencegah *Cumulative Layout Shift (CLS)*.

### 4.2 Antarmuka Perangkat Lunak (External APIs)

| Layanan Eksternal | Protokol & Format | Endpoint Kunci | Batas & Aturan |
| :--- | :--- | :--- | :--- |
| **MangaDex API v5** | HTTPS (TLS 1.2/1.3) REST JSON | `GET /manga`, `GET /manga/{id}`, `GET /manga/{id}/feed`, `GET /manga/{id}/aggregate`, `GET /at-home/server/{chapterId}`, `GET /manga/tag` | Global `≤ 5 req/s`, `@Home` `≤ 40 req/min`, wajib `User-Agent`, tanpa `Via`, wajib proxy |
| **MangaDex@Home Network** | HTTPS Binary Image + Report JSON | `<baseUrl>/{data\|data-saver}/{hash}/{file}`, `POST https://api.mangadex.network/report` | `baseUrl` valid 15 menit; tanpa header `Authorization`/`Referer` |
| **AniList API** | HTTPS GraphQL JSON | `POST https://graphql.anilist.co` | `30–90 req/min`, cek `X-RateLimit-Remaining`, tanpa API key untuk publik |
| **Jikan API v4** | HTTPS REST JSON | `GET https://api.jikan.moe/v4/manga`, `GET /v4/top/manga` | `3 req/s`, `60 req/min`, tanpa API key |

---

## 5. Kebutuhan Non-Fungsional (Non-Functional Requirements)

| ID | Kategori | Spesifikasi Terukur |
| :--- | :--- | :--- |
| **NFR-PERF-01** | Performa API BFF | Waktu respons P95 endpoint BFF untuk request *cache hit* `< 150 ms`, dan untuk *cache miss* `< 1.200 ms` (di luar latensi jaringan upstream). |
| **NFR-PERF-02** | Performa Reader | Gambar halaman pertama (mode *Data Saver*) mulai dirender `< 2.5 detik` pada koneksi 4G; perpindahan ke halaman yang sudah di-preload `< 100 ms`. |
| **NFR-PERF-03** | Optimasi Web | Skor Lighthouse Performance `≥ 85` dan Accessibility `≥ 90` pada perangkat mobile. |
| **NFR-REL-01** | Keandalan & Anti-Putus | Circuit breaker aktif setelah 5 kegagalan beruntun (HTTP `5xx` atau timeout `> 8 detik`) dengan jendela half-open 30 detik. |
| **NFR-REL-02** | Kepatuhan Rate Limit | Token bucket di sisi server membatasi trafik keluar ke MangaDex maksimal `4 req/detik` (global) dan `35 req/menit` (`/at-home/server`), dengan auto-cooldown pada respons `429`. |
| **NFR-SEC-01** | Keamanan Proxy (Anti-SSRF) | Image proxy menolak segala URL yang tidak bertanda tangan HMAC dari BFF atau tidak cocok dengan pola host resmi (`uploads.mangadex.org` / token `@Home` yang diterbitkan server). |
| **NFR-SEC-02** | Keamanan Web | Seluruh komunikasi menggunakan HTTPS; header keamanan dasar (`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, CSP ketat) aktif. |
| **NFR-UX-01** | Aksesibilitas | Mendukung navigasi keyboard penuh, teks kontras memenuhi WCAG 2.1 AA (baik Dark maupun Light Mode), dan atribut `alt` pada gambar. |
| **NFR-MAINT-01** | Modularitas | Setiap integrasi API eksternal diisolasi di balik antarmuka `IMangaProvider` dengan minimal 80% *unit test coverage* pada lapisan adapter, rate limiter, dan parser. |

---

## 6. Matriks Keterlacakan Kebutuhan (RTM)

| Tujuan PRD | User Story | Kebutuhan Fungsional (FR) | Kebutuhan Non-Fungsional (NFR) |
| :--- | :--- | :--- | :--- |
| Eksplorasi & Pencarian Cepat | US-01, US-02 | FR-01, FR-02 | NFR-PERF-01, NFR-PERF-03 |
| Informasi Manga & Multi-Bahasa | US-03 | FR-03, FR-09 | NFR-PERF-01, NFR-MAINT-01 |
| Membaca Nyaman & Hemat Kuota | US-04, US-05 | FR-04, FR-05, FR-07 | NFR-PERF-02, NFR-UX-01 |
| Bookmark & Riwayat Tanpa Login | US-06, US-07 | FR-06 | NFR-SEC-02 |
| Koneksi Stabil ("Selalu Connect") | US-08 | FR-05, FR-08 | NFR-REL-01, NFR-REL-02, NFR-SEC-01 |
