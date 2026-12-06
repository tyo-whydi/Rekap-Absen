# Flexoflow Smart Center — Full Stack + AI

Paket ini mempertahankan dashboard HTML Flexoflow yang sudah ada, lalu menambahkan backend API, autentikasi admin, sinkronisasi cloud berbasis server, penyimpanan SQLite, audit log, dan AI Assistant.

## Fitur

- Dashboard absensi, jadwal, rekap, payroll, master, ekspor, backup dan fitur lama tetap ada.
- Backend Node.js + Express.
- Database SQLite lokal server (`data/flexoflow.sqlite`).
- Login admin dengan password hash bcrypt dan token JWT (masa berlaku 8 jam).
- Sinkronisasi state lokal ke server; kontrol versi mencegah penimpaan diam-diam saat terjadi konflik.
- AI Assistant memakai OpenAI API dari backend. API key tidak dikirim ke browser.
- Jika API key belum diatur, AI Assistant memberikan analisis statistik lokal sederhana.
- Rate limit untuk login dan endpoint AI.
- Helmet security headers, batas ukuran request, audit log, backup JSON server.

## Kebutuhan

- Node.js 20 atau lebih baru (disarankan Node 22 LTS)
- npm
- Koneksi internet saat install dependency dan saat memakai AI cloud

## Menjalankan di Windows

1. Ekstrak ZIP ke folder kerja.
2. Jalankan `start-windows.bat`.
3. Saat pertama kali, file `.env` akan dibuat dan dibuka.
4. Ganti `JWT_SECRET` dengan secret acak minimal 32 karakter.
5. Atur `ADMIN_EMAIL` dan `ADMIN_PASSWORD` yang kuat (minimal 12 karakter).
6. Simpan `.env`, jalankan kembali `start-windows.bat`.
7. Buka `http://localhost:3000`.
8. Di dashboard, pilih **Cloud Sync**, lalu login menggunakan akun admin dari `.env`.

Bila ingin AI generatif:
- Isi `OPENAI_API_KEY` di `.env` pada server.
- Restart server.
- API key hanya disimpan di server, jangan pernah menaruhnya di HTML/JavaScript browser atau mengunggah `.env`.

## Sinkronisasi data

Dashboard tetap dapat digunakan offline. Cloud Sync bersifat pilihan:
- **Kirim data lokal** mengirim state browser ke server.
- **Ambil data server** mengganti data lokal browser dengan salinan server. Buat backup lokal sebelum menjalankannya.
- Autosync berjalan setelah perubahan saat sesi cloud aktif.
- Jika muncul konflik versi, ambil data terbaru dari server lalu lakukan perubahan kembali. Jangan mengirim ulang versi lama secara paksa.

## Keamanan dan batasan

- Versi ini adalah starter deployment internal, bukan sistem enterprise yang sudah diaudit keamanan.
- Akun admin awal berasal dari `.env`; jangan memakai password contoh.
- Gunakan HTTPS dan reverse proxy saat diakses melalui jaringan kantor/internet.
- Batasi akses port server melalui firewall/VPN; jangan mengekspos server development langsung ke internet.
- File `.env`, database `data/`, dan backup berisi data operasional harus dijaga dan tidak dikirim ke repositori publik.
- Login cloud tidak mengubah mode lokal jika server tidak tersedia.
- AI hanya menerima agregat jadwal/rekap dari browser; AI bukan penentu payroll atau keputusan disiplin. Verifikasi rekomendasi dengan data sumber.
- Fitur multi-role/approval workflow, integrasi database WMS/SQL Server, dan sinkronisasi foto absensi ke object storage belum termasuk dalam paket ini dan perlu disambungkan sesuai infrastruktur perusahaan.

## Struktur

```text
Flexoflow_FullStack_AI/
├── public/
│   └── index.html
├── data/                 # dibuat otomatis saat server berjalan
├── server.js
├── package.json
├── .env.example
├── start-windows.bat
└── README.md
```
