# Rencana Teknis — Blob Tracking di HP

Status: **RENCANA, belum dieksekusi.**
Tanggal: 11 Desember 2026

---

## 1. Keputusan yang sudah diambil

| Hal | Keputusan |
|---|---|
| Gaya visual | Gaya trend: kotak putih, garis ke blob terdekat, label kecil (ID / koordinat), sebagian kotak di-invert, titik sudut kecil, teks `TRACK 0123 · 08 BLOBS` |
| Video input | ≤ 60 detik, maksimal 1080p (lebih besar → diperkecil otomatis) |
| Target HP | Android, Chrome |
| Hasil | MP4 (H.264) dengan audio asli |
| Tempat proses | Di HP sendiri (tanpa server, video tidak di-upload ke mana pun) |
| Bentuk aplikasi | Web app (PWA) — dibuka dari link, bisa "Add to Home Screen" |
| Biaya | Gratis (hosting statis gratis) |

---

## 2. Alur pemakaian di HP

```
┌─────────────┐   ┌──────────────┐   ┌──────────────┐   ┌──────────────┐   ┌──────────────┐
│ 1. Pilih    │ → │ 2. Preview   │ → │ 3. Atur      │ → │ 4. Proses    │ → │ 5. Simpan /  │
│    video    │   │    3 detik   │   │    (opsional)│   │    progress  │   │    Share     │
│ dari galeri │   │    pertama   │   │    slider    │   │    + sisa    │   │    MP4       │
└─────────────┘   └──────────────┘   └──────────────┘   │    waktu     │   └──────────────┘
                         ↑                  │           └──────────────┘
                         └──────────────────┘ (ulang preview setelah diatur)
```

- **Preview 3 detik**: memproses potongan awal video saja supaya hasil terlihat dalam hitungan detik, sebelum memproses full.
- **Pengaturan dibuat sedikit dan berbahasa Indonesia** (lihat bagian 4.5). Default sudah bagus untuk kebanyakan video.
- **Simpan/Share**: tombol download + tombol Share Android (langsung kirim ke TikTok/IG/WA/Galeri).

---

## 3. Arsitektur

```
 File video (galeri HP)
        │
        ▼
 Mediabunny  ── baca & decode per frame (WebCodecs, hardware HP)
        │
        ▼  setiap frame, berurutan, TIDAK ADA yang dilewati
 ┌──────────────────────────────────────────────┐
 │  MESIN EFEK  (per frame)                     │
 │  1. Deteksi  → kandidat blob                 │
 │  2. Tracking → kotak dengan ID stabil        │
 │  3. Gambar   → kotak, garis, label, invert   │
 │  4. Komposit → digabung ke frame asli        │
 └──────────────────────────────────────────────┘
        │
        ▼
 Mediabunny  ── encode H.264 (hardware HP) + SALIN audio asli tanpa diubah
        │
        ▼
 MP4 → disimpan sementara di penyimpanan browser (OPFS) → Download / Share
```

Kenapa begini (bukan rekam real-time seperti repo Aswin/helloiammaxim):
- Hasil **tidak patah-patah** walau HP lambat — HP lambat hanya berarti proses lebih lama, kualitas tetap sama.
- Resolusi & frame rate **sama dengan video asli**.
- Audio **disalin**, bukan di-decode ulang → menghindari masalah "audio hilang di HP" pada repo alex.

---

## 4. Mesin efek (detail)

Sumber utama: spesifikasi metode repo **k1sh0r/blob-tracker** (lisensi MIT — boleh dipakai, wajib cantumkan lisensinya).

### 4.1 Deteksi
Frame diperkecil ke resolusi kerja (sisi pendek 540 px) dan dijadikan grayscale, lalu dibuat 4 "mask":

| Mask | Artinya | Cara |
|---|---|---|
| Terang (B) | area paling terang | piksel di atas persentil ke-90 kecerahan **frame itu sendiri** (otomatis menyesuaikan video) |
| Gelap (D) | area paling gelap | piksel di bawah persentil ke-9 |
| Tepi (E) | area banyak detail | deteksi tepi Canny |
| Gerak (M) | area yang bergerak | beda dengan frame 3 langkah sebelumnya |

Setiap mask → dikelompokkan jadi blob → diberi skor (ukuran × kontras, gerak dapat bobot 2×) → dipilih dengan **kuota per ukuran** (besar / sedang / kecil) dan blob yang tumpang tindih dibuang.

### 4.2 Tracking
- Kotak baru dicocokkan ke kotak frame sebelumnya pakai gabungan **tumpang tindih (IoU) + jarak**.
- Posisi dihaluskan (45% lama + 55% baru) → kotak tidak gemetar.
- ID tidak pernah dipakai ulang.
- Titik sudut kecil mengikuti gerakan gambar (optical flow), di-reset tiap 45 frame.

### 4.3 Gambar
- Garis ke 2 tetangga terdekat + rantai tipis kiri-ke-kanan.
- Kotak putih; kotak besar dapat garis lebih tebal + "siku" di pojok; sebagian dapat crosshair.
- Label putih berteks hitam (font JetBrains Mono): `ID 07`, `0.512  0.334`, atau `B07  A01234`.
- Sebagian kotak isinya **di-invert** atau **digeser** sedikit.
- Teks status di pojok bawah: `TRACK 0123  08 BLOBS  24 PTS`.
- Semua pilihan "acak" sebenarnya tetap per ID → tiap kotak konsisten tampilannya sepanjang video.

### 4.4 Komposit
Garis digambar putih di lapisan terpisah lalu dicampur mode **Screen** (kesan menyala, tidak sekadar tempel), label dicampur normal di atasnya.

### 4.5 Pengaturan yang ditampilkan ke pengguna

| Label di aplikasi | Parameter mesin | Default |
|---|---|---|
| Jumlah kotak (Sedikit / Sedang / Banyak) | `large`, `medium`, `small` | Sedang |
| Fokus deteksi (Terang / Gelap / Gerak / Semua) | `bright`, `dark`, `motion` | Semua |
| Banyak label | `labels` | default k1sh0r |
| Kotak invert | `invert`, `shift` | default k1sh0r |
| Kecerahan garis | `screen` | default k1sh0r |
| Titik sudut (on/off) | `corners` | on |
| Tombol **Reset** | semua | — |

---

## 5. Teknologi

| Bagian | Pilihan | Catatan |
|---|---|---|
| Bahasa | JavaScript murni (ES modules) | tanpa framework, tanpa build step yang rumit |
| Mesin efek | Modul `blobtrack.js` dari k1sh0r (MIT) + OpenCV.js | sudah teruji setara versi Python-nya |
| Baca/tulis video | Mediabunny (MPL-2.0) | dipakai apa adanya dari CDN / di-bundle |
| Penyimpanan hasil | OPFS (penyimpanan privat browser) | hemat RAM |
| Offline & install | Service worker + manifest (PWA) | OpenCV.js (~10 MB) hanya diunduh sekali, lalu tersimpan di cache |
| Hosting | GitHub Pages | gratis, HTTPS (wajib untuk WebCodecs) |
| Tes otomatis | Node + Chrome headless (Playwright atau Puppeteer) | |

**Catatan soal OpenCV.js:** awalnya saya usulkan menulis ulang tanpa OpenCV. Setelah membaca kodenya, rencana yang lebih aman adalah **memakai modul k1sh0r yang sudah teruji dulu** (Fase 1), lalu mengukur kecepatannya di HP. Penulisan ulang dalam JS murni dijadikan Fase 4, dan hanya dikerjakan kalau hasil pengukuran menunjukkan perlu. Bagian yang bergantung pada OpenCV: blur, threshold, morfologi, Canny, connected components, `goodFeaturesToTrack`, optical flow Lucas-Kanade. Lima yang pertama mudah ditulis ulang; dua yang terakhir paling sulit.

### Struktur folder (rencana)
```
blob-tracking/
├── PLAN.md                  ← dokumen ini
├── index.html               ← satu halaman, tampilan HP
├── css/app.css
├── js/
│   ├── app.js               ← UI: pilih video, preview, slider, progress, share
│   ├── pipeline.js          ← Mediabunny: decode → mesin efek → encode, OPFS
│   ├── preview.js           ← proses 3 detik pertama
│   └── vendor/
│       ├── blobtrack.js     ← dari k1sh0r (MIT), + LICENSE
│       └── JetBrainsMono-Regular.ttf (+ lisensi OFL)
├── sw.js                    ← service worker (cache offline)
├── manifest.webmanifest     ← agar bisa di-install
├── icons/
└── tests/                   ← tes otomatis + video contoh pendek
```

---

## 6. Tahapan kerja

Setiap fase punya **syarat selesai**. Saya tidak lanjut ke fase berikutnya sebelum syaratnya terpenuhi.

### Fase 0 — Uji kecepatan di HP (paling penting, dikerjakan pertama)
- Halaman uji minimal: pilih video → proses → tampilkan **milidetik per frame** dan total waktu.
- Diuji di HP Android kamu dengan video 60 detik 1080p.
- **Syarat selesai:** angka waktu proses nyata dari HP kamu sudah didapat.
- **Keputusan setelahnya:**
  - ≤ 3 menit untuk video 60 detik → lanjut Fase 1 apa adanya.
  - 3–6 menit → turunkan resolusi kerja atau batasi ke 30fps.
  - > 6 menit atau macet → Fase 4 (tulis ulang JS murni) dimajukan.

### Fase 1 — Mesin + export
- Alur penuh: pilih video → proses semua frame → MP4 dengan audio.
- Penanganan error yang jelas: format tidak didukung, video terlalu panjang/besar, timestamp rusak, audio tidak bisa disalin.
- **Syarat selesai:** di laptop (Chrome) dan di HP Android, satu video hasil HP kamu sendiri keluar sebagai MP4 yang ada audionya, jumlah frame sama dengan aslinya, dan bisa diputar di galeri.

### Fase 2 — Tampilan HP
- Layar sesuai bagian 2: pilih video, preview 3 detik, slider, progress dengan sisa waktu, tombol batal, Download + Share.
- Layar tetap menyala selama proses (Wake Lock API), plus peringatan "jangan tutup aplikasi".
- **Syarat selesai:** seluruh alur bisa dilakukan dengan satu jempol di HP, tanpa zoom.

### Fase 3 — PWA + hosting
- Service worker (cache OpenCV.js, Mediabunny, font) → bisa dipakai offline setelah dibuka sekali.
- Manifest + ikon → "Add to Home Screen".
- Deploy ke GitHub Pages.
- **Syarat selesai:** dibuka dari link di HP, di-install ke home screen, lalu dipakai dengan mode pesawat dan tetap berhasil.

### Fase 4 — Optimasi (hanya jika perlu, berdasarkan Fase 0)
- Tulis ulang deteksi tanpa OpenCV (JS murni, sebagian bisa pakai Web Worker).
- Bandingkan hasilnya dengan versi OpenCV pada video yang sama (kotak dan ID harus hampir sama).

---

## 7. Cara pengujian

| Jenis | Cara |
|---|---|
| Otomatis (di laptop) | Video contoh pendek → proses di Chrome headless → cek: file MP4 valid, jumlah frame sama, durasi sama, ada track audio |
| Visual | Ambil beberapa frame hasil → saya lihat apakah kotak menempel di objek dan gayanya sesuai |
| HP sungguhan | Kamu buka link di Android Chrome, proses video dari galeri sendiri, laporkan waktu & hasilnya |
| Debug HP (opsional) | Chrome remote debugging via kabel USB, untuk melihat error di HP dari laptop |

Catatan: WebCodecs hanya jalan di HTTPS atau `localhost`. Jadi pengujian di HP paling mudah lewat link GitHub Pages, bukan lewat alamat IP laptop.

---

## 8. Risiko & antisipasi

| Risiko | Dampak | Antisipasi |
|---|---|---|
| HP lambat | proses lama | Fase 0 mengukur dulu; opsi resolusi kerja lebih kecil / 30fps |
| Video HP 60fps | jumlah frame 2× → waktu 2× | opsi "Cepat (30fps)" kalau Fase 0 menunjukkan perlu |
| Video HDR (umum di HP baru) | deteksi terlalu sedikit/banyak | browser otomatis mengubah ke SDR; cek dengan video HDR asli dari HP kamu |
| Frame rate tidak tetap (VFR) / timestamp rusak | tracking kacau | dideteksi dan diberi pesan jelas, bukan hasil rusak diam-diam |
| Audio format tidak umum | audio hilang | Mediabunny encode ulang ke AAC; jika gagal, diberi peringatan yang jelas |
| Aplikasi ditutup / layar mati saat proses | proses berhenti | Wake Lock + peringatan; video ≤ 60 detik membuat proses relatif singkat |
| OpenCV.js 10 MB | buka pertama lambat | di-cache service worker, hanya sekali |
| Lisensi | — | hanya kode MIT (k1sh0r) yang dipakai langsung; tracefield & Aswin (tanpa lisensi) hanya diambil idenya |

---

## 9. Yang dibutuhkan dari kamu saat eksekusi

1. **HP Android dengan Chrome versi terbaru** — untuk Fase 0 dan uji tiap fase.
2. **1–3 video contoh dari HP kamu** (≤ 60 detik), idealnya yang mewakili video yang biasa kamu edit. Ditaruh di folder proyek ini.
3. **Persetujuan membuat repo GitHub publik** untuk hosting GitHub Pages (diperlukan di Fase 0 agar bisa diuji di HP). Repo publik berarti kodenya bisa dilihat orang; video kamu **tidak** ikut ter-upload.

---

## 10. Sumber referensi

- k1sh0r/blob-tracker (MIT) — mesin & alur export: https://github.com/k1sh0r/blob-tracker
- Mediabunny (MPL-2.0): https://mediabunny.dev/
- Ide UI/fitur (tidak disalin kodenya): mavroul1s/tracefield, AswinDesign/blobtrack-studio, helloiammaxim/blobtracker, alexjiganov179-lab/blob-tracker
