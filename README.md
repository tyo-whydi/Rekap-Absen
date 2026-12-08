# Flexoflow Smart Center

Dashboard absensi dan rekap pribadi berbasis web (satu file HTML, tanpa server). Data tersimpan di browser (localStorage) dan bisa dicadangkan kapan saja.

**Demo:** https://tyo-whydi.github.io/Rekap-Absen/

## Fitur
- **Absensi:** jadwal harian karyawan, shift, master karyawan, import/ekspor Excel, salin jadwal untuk WhatsApp, foto jadwal.
- **Rekap Pribadi:** kalender kehadiran, lembur, perhitungan gaji, laporan PNG bulanan.
- **Command Palette:** tekan `Ctrl + K` untuk menjalankan perintah cepat.
- **Audit data** (`Ctrl + Shift + Q`), backup/restore, mode terang/gelap.
- **PWA:** bisa dipasang di layar utama dan tetap terbuka saat offline.

## Pintasan keyboard
| Tombol | Fungsi |
|---|---|
| `Ctrl + K` | Command Palette |
| `Ctrl + Shift + Q` | Audit kualitas data |
| `← / →` | Pindah hari (tab Absensi) |
| `T` | Ke hari ini |
| `/` | Cari karyawan di tabel |

## Struktur file
```
index.html            aplikasi utama
sw.js                 service worker (offline)
site.webmanifest      konfigurasi PWA
og-image.png          gambar pratinjau saat tautan dibagikan
404.html              halaman tidak ditemukan
icon-*.png, favicon*  ikon aplikasi
```

## Deploy
GitHub Pages: *Settings → Pages → Deploy from branch → main / (root)*.

## Cadangan data
Data hanya ada di browser. Gunakan menu **Backup** secara rutin, terutama sebelum ganti perangkat atau membersihkan data browser.

---
© 2026 PT Flexofast Solusi Indonesia · Rekap ini dibuat oleh @tyowhydi
