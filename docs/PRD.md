# Product Requirements Document (PRD) — Baca Manga

| Atribut | Detail |
| :--- | :--- |
| **Nama Produk** | **Baca Manga** (`baca-manga`) |
| **Versi Dokumen** | `v1.0-draft` (Untuk Review) |
| **Tanggal** | 22 Desember 2026 |
| **Pemilik Proyek** | `refiaura` |
| **Status** | Draft — Menunggu Review & Persetujuan |

---

## 1. Ringkasan Eksekutif & Visi Produk

### 1.1 Visi
Membangun aplikasi web pembaca manga (**Baca Manga**) yang **cepat, bersih, bebas iklan mengganggu, mobile-first, dan andal ("selalu connect")** dengan fokus utama pada kenyamanan membaca pembaca manga di Indonesia (mendukung terjemahan Bahasa Indonesia & Inggris).

### 1.2 Latar Belakang & Masalah (Problem Statement)
Banyak situs baca manga gratis yang digunakan pembaca saat ini memiliki beberapa masalah utama:
1. **Pengalaman Pengguna Buruk:** Penuh iklan pop-up, redirect berbahaya, dan tata letak yang lambat di perangkat mobile.
2. **Koneksi & Gambar Sering Gagal Muat:** Sumber API scraper tidak resmi sering mati/terblokir, gambar gagal dimuat di tengah chapter, dan tidak ada mode hemat data untuk jaringan seluler.
3. **Navigasi & Pelacakan Baca Kurang Nyaman:** Pengguna sering lupa chapter terakhir yang dibaca, sulit memfilter chapter Bahasa Indonesia vs Inggris, dan tidak memiliki kontrol mode baca (Webtoon vertical scroll vs halaman kanan-ke-kiri).

### 1.3 Solusi yang Ditawarkan
**Baca Manga** menggunakan arsitektur **Hybrid Free API** berbasis **MangaDex API v5** (sebagai sumber baca utama yang resmi, gratis, dan mendukung multi-bahasa) dipadukan dengan **AniList GraphQL / Jikan v4** (untuk enrichment metadata & fallback katalog), dilengkapi proxy server-side, caching berlapis, dan pembaca (reader) responsif yang mendukung mode hemat data (*Data Saver*).

---

## 2. Target Pengguna & Persona

### Persona 1: Raka — Pembaca Mobile Harian (Mahasiswa, 20 tahun)
- **Kebiasaan:** Membaca manga di HP saat perjalanan atau waktu luang menggunakan paket data seluler.
- **Kebutuhan:** Loading cepat, mode *Data Saver* hemat kuota, mode baca *Vertical Scroll* (Webtoon) satu tangan, filter otomatis Bahasa Indonesia (`ID`), dan otomatis ingat halaman/chapter terakhir tanpa wajib login.

### Persona 2: Nadia — Penggemar Manga Berat / Binge Reader (Pekerja, 26 tahun)
- **Kebiasaan:** Membaca puluhan chapter sekaligus di laptop/tablet pada malam hari.
- **Kebutuhan:** Mode gelap (*Dark Mode*), navigasi keyboard (`←` / `→` / `Space`), mode halaman kanan-ke-kiri (RTL) atau dua halaman (*Double Page*), preloading halaman berikutnya tanpa jeda, dan daftar bookmark yang rapi.

### Persona 3: Dimas — Penjelajah Judul Baru (Pelajar, 17 tahun)
- **Kebiasaan:** Sering mencari manga baru berdasarkan genre, rating tertinggi, atau judul yang sedang populer/trending.
- **Kebutuhan:** Pencarian cepat dengan filter genre/status/bahasa, informasi rating & sinopsis yang lengkap (diperkaya dari AniList/MAL), serta daftar manga terkait/rekomendasi.

---

## 3. Tujuan Produk & Metrik Keberhasilan (KPI)

| Kategori | Metrik | Target MVP |
| :--- | :--- | :--- |
| **Keandalan (Reliability)** | Tingkat keberhasilan muat halaman chapter (*Page Load Success Rate*) | `≥ 98%` (dengan auto-retry URL `@Home`) |
| **Keandalan (Availability)** | Uptime tampilan katalog/beranda (termasuk saat primary API cooldown via cache/fallback) | `≥ 99.5%` |
| **Performa (Speed)** | Waktu muat halaman pertama chapter (*First Page Render*) | `< 2.5 detik` (mode Data Saver pada 4G) |
| **Pengalaman Baca** | Rasio penyelesaian baca chapter (*Chapter Completion Rate*) | `≥ 75%` |
| **Kepatuhan API** | Insiden HTTP `429` / pemblokiran IP dari MangaDex | `0` insiden ban IP |

---

## 4. Ruang Lingkup Produk (Scope)

### 4.1 Phase 1 — MVP (Minimum Viable Product)
Fokus pada pengalaman inti membaca manga yang super cepat, stabil, dan langsung bisa dipakai tanpa registrasi akun:
1. **Beranda & Discovery:** Daftar Manga Populer, Update Chapter Terbaru (prioritas bahasa `ID` & `EN`), dan Manga Rekomendasi/Trending.
2. **Pencarian & Filter Lanjutan:** Cari berdasarkan judul, filter genre/tag, status publikasi (*Ongoing*, *Completed*, *Hiatus*), rating konten (*Safe* / *Suggestive* — default aman), dan ketersediaan bahasa terjemahan (`ID` / `EN`).
3. **Halaman Detail Manga:** Cover HD, judul utama & alternatif, penulis/ilustrator, status, genre, sinopsis, skor rating (enrichment AniList/Jikan), daftar chapter yang dikelompokkan berdasarkan bahasa & nomor chapter, serta kredit grup scanlation.
4. **Manga Reader Interaktif:**
   - Mode baca: **Long Strip (Vertical Scroll)**, **Single Page (RTL / LTR)**, dan **Fit-to-Width / Fit-to-Height**.
   - Pilihan kualitas gambar: **Data Saver** (default mobile) & **Original HD**.
   - Preloading halaman berikutnya (2–3 halaman ke depan) agar bebas lag.
   - Navigasi chapter Sebelumnya / Berikutnya, lompat halaman (*page slider*), shortcut keyboard (desktop), dan zona ketuk (*tap zones*) di mobile.
   - Auto-retry otomatis jika gambar atau token `@Home` gagal/kedaluwarsa.
   - Dukungan tautan keluar untuk chapter eksternal resmi (misalnya MangaPlus).
5. **Library Lokal (Tanpa Login):**
   - **Bookmark / Favorit** (tersimpan di `IndexedDB` / `localStorage`).
   - **Riwayat Baca (Reading History):** Otomatis mencatat manga, chapter terakhir, dan nomor halaman terakhir dengan tombol *"Lanjut Baca"*.
   - **Ekspor / Impor Backup JSON** agar pengguna bisa memindahkan bookmark antar perangkat.
6. **Tema & Preferensi:** Dark Mode (default untuk kenyamanan mata) & Light Mode, preferensi bahasa baca default (`ID` lalu fallback `EN`), dan preferensi kualitas gambar.
7. **Atribusi & Transparansi:** Footer kredit resmi ke MangaDex, AniList/Jikan, dan nama grup scanlation di setiap chapter; bebas iklan komersial.

### 4.2 Phase 2 — Enhancement & Sinkronisasi (Pasca-MVP)
- **Akun Pengguna & Cloud Sync:** Login (OAuth Google/GitHub) untuk menyinkronkan bookmark, progres baca, dan daftar bacaan (*Reading*, *Plan to Read*, *Completed*) lintas perangkat.
- **Notifikasi Update Chapter:** Penanda chapter baru (*unread badge*) pada manga yang di-bookmark.
- **PWA & Offline Caching Terbatas:** Instalasi sebagai Progressive Web App (*Add to Home Screen*) dan penyimpanan sementara chapter yang baru dibuka.
- **Integrasi Multi-Provider Lanjutan:** Dukungan sumber tambahan berbasis adapter (misalnya koleksi pribadi OPDS/Komga atau provider API legal tambahan).

### 4.3 Di Luar Ruang Lingkup (Out of Scope)
- Upload/hosting file gambar manga ilegal di server sendiri (aplikasi hanya bertindak sebagai pembaca & proxy transparan sesuai ketentuan API).
- Pemasangan iklan berbayar/komersial atau paywall (dilarang oleh ketentuan penggunaan non-komersial MangaDex API).
- Konten eksplisit/pornografi (`pornographic` / `erotica` akan disembunyikan secara default dan dikecualikan dari indeks MVP).
- Fitur sosial kompleks seperti forum, komentar pengguna internal, atau sistem donasi internal di MVP.

---

## 5. User Stories & Kriteria Penerimaan Utama

| ID | Sebagai... | Saya ingin... | Agar... | Prioritas |
| :--- | :--- | :--- | :--- | :--- |
| **US-01** | Pembaca | Melihat daftar manga populer dan update chapter terbaru Bahasa Indonesia di beranda | Saya langsung menemukan bacaan baru tanpa repot mencari | Must Have |
| **US-02** | Pembaca | Mencari manga berdasarkan judul serta memfilter genre, status, dan bahasa terjemahan | Saya mudah menemukan manga yang sesuai selera dan tersedia dalam bahasa yang saya pahami | Must Have |
| **US-03** | Pembaca | Melihat detail manga lengkap (sinopsis, cover, rating, daftar chapter, nama grup penerjemah) | Saya bisa menilai apakah manga tersebut menarik dan memilih terjemahan yang diinginkan | Must Have |
| **US-04** | Pembaca Mobile | Membaca manga dalam mode *Long Strip* (gulir vertikal) dengan pilihan kualitas *Data Saver* | Saya bisa membaca nyaman dengan satu tangan dan hemat kuota internet | Must Have |
| **US-05** | Pembaca Desktop | Membaca dalam mode halaman (RTL/LTR) menggunakan tombol panah keyboard | Pengalaman membaca terasa seperti komik fisik dan cepat | Should Have |
| **US-06** | Pembaca | Sistem otomatis melanjutkan dari halaman & chapter terakhir yang saya baca | Saya tidak perlu mengingat-ingat batas bacaan sebelumnya | Must Have |
| **US-07** | Pembaca | Menyimpan manga favorit ke Bookmark dan mengekspornya sebagai file cadangan | Koleksi bacaan saya aman walau berpindah browser/perangkat | Must Have |
| **US-08** | Pembaca | Aplikasi tetap bisa menampilkan katalog & pesan yang jelas (bukan layar rusak) saat API utama sedang padat/gangguan | Pengalaman terasa stabil dan saya tahu kapan bisa mencoba ulang | Must Have |

---

## 6. Alur Pengguna Utama (User Journey)

```mermaid
flowchart LR
    A["Buka Beranda"] --> B{"Pilih Cara Cari"}
    B -->|"Update Terbaru / Populer"| C["Pilih Kartu Manga"]
    B -->|"Search & Filter (Judul/Genre/Bahasa)"| C
    B -->|"Lanjut Baca (Riwayat)"| F["Manga Reader"]
    C --> D["Halaman Detail Manga"]
    D --> E["Pilih Bahasa & Chapter"]
    E -->|"Chapter Tersedia di API"| F
    E -->|"Chapter Eksternal Resmi"| G["Buka Tautan Resmi di Tab Baru"]
    F --> H["Baca & Preload Halaman"]
    H --> I["Auto-Simpan Progres ke Riwayat Lokal"]
    I --> J{"Selesai Chapter?"}
    J -->|"Ya"| K["Lanjut ke Chapter Berikutnya"]
    K --> F
```

---

## 7. Risiko, Asumsi, & Mitigasi

| Risiko | Dampak | Mitigasi |
| :--- | :--- | :--- |
| **Rate limit / blokir IP MangaDex** | Gagal memuat chapter untuk semua pengguna | Terapkan BFF proxy dengan token-bucket rate limiter (< 4 req/s), request coalescing, caching berlapis, dan `User-Agent` valid. |
| **Chapter tertentu hilang karena DMCA atau tidak ada terjemahan `ID`** | Pengguna kecewa melihat daftar chapter kosong | Tampilkan fallback bahasa Inggris (`EN`) secara opsional, tampilkan indikator chapter eksternal resmi (mis. MangaPlus), dan jelaskan status ketersediaan dengan transparan. |
| **URL gambar `MangaDex@Home` kedaluwarsa setelah 15 menit** | Gambar gagal muncul jika pengguna jeda membaca lama | Deteksi error `403`/`404` pada gambar, otomatis refresh endpoint `/at-home/server/{chapterId}` di belakang layar, dan muat ulang gambar. |
| **Gangguan server MangaDex** | Halaman utama tidak bisa diakses | Aktifkan *Stale-While-Revalidate cache* dan fallback metadata discovery ke AniList/Jikan. |

---

## 8. Peta Jalan (Roadmap)

1. **Minggu 1 — Review & Finalisasi Dokumen:** Review PRD, SRS, SDD, dan konfirmasi pilihan tech stack serta batasan MVP bersama pemilik proyek.
2. **Minggu 2 — Fondasi & BFF Proxy Layer:** Inisialisasi proyek, implementasi `MangaDexProvider`, `AniListProvider`, Rate Limiter, Cache, dan Image Proxy aman.
3. **Minggu 3 — UI Katalog, Pencarian, & Detail Manga:** Pembuatan Beranda, Pencarian/Filter, Halaman Detail, serta Dark/Light Mode.
4. **Minggu 4 — Manga Reader, Library Lokal, & Pengujian:** Implementasi Reader (Long Strip, Paged RTL/LTR, Data Saver, Preloading), Bookmark/History lokal, uji keandalan/resilience, dan rilis MVP.

---

## 9. Poin Review untuk Pemilik Proyek

Sebelum masuk ke tahap implementasi kode, mohon konfirmasi hal-hal berikut:
1. **Target Platform:** Apakah MVP dimulai dari **Web App (Responsive + PWA)** dulu, atau juga menargetkan aplikasi mobile native (Flutter/React Native)?
2. **Tech Stack:** Apakah setuju menggunakan **Next.js (TypeScript) + Tailwind CSS** sebagai full-stack + BFF Proxy (mudah di-deploy gratis/murah dan langsung menangani proxy gambar tanpa backend terpisah)?
3. **Bahasa Default:** Apakah default filter chapter diset ke **Bahasa Indonesia (`id`) dengan toggle cepat ke Inggris (`en`)**?
4. **Fitur Akun (Login):** Apakah untuk MVP cukup penyimpanan lokal (`IndexedDB` + Export/Import JSON) tanpa login dulu agar cepat rilis, lalu login & cloud sync di Phase 2?
