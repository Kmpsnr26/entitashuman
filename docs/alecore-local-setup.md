# Menyiapkan AleCore Local pada Windows

AleCore Local memakai Ollama yang berjalan pada komputer Windows. Komunikasi HumanALE ke runtime lokal dibatasi ke `127.0.0.1:11434`; HumanALE tidak membuka endpoint Ollama ke jaringan.

## Persiapan

1. Pasang Ollama dari situs resminya: https://ollama.com/download/windows.
2. Buka Ollama sekali dan pastikan ikon/runtime aktif.
3. Buka PowerShell di folder checkout HumanALE, lalu jalankan:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\Setup-AleCore-Local.ps1
```

Skrip memeriksa runtime lokal, menyiapkan folder model, dan mengunduh model `qwen3.5:2b` bila belum tersedia. Unduhan model membutuhkan koneksi internet dan ruang penyimpanan. Skrip tidak mengubah konfigurasi agar Ollama dapat diakses dari jaringan.

## Menentukan lokasi model

Secara default skrip memakai nilai `OLLAMA_MODELS` akun Windows bila sudah ada; jika tidak, skrip memilih folder model lokal. Untuk memilih folder lain secara eksplisit, misalnya drive D:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\Setup-AleCore-Local.ps1 -ModelsDirectory 'D:\AleCoreAI\Models'
```

Jika skrip baru saja menyimpan environment variable `OLLAMA_MODELS`, skrip akan meminta Ollama ditutup lalu dibuka kembali. Jalankan skrip lagi setelah runtime aktif agar model diverifikasi.

## Menggunakan di HumanALE

Buka HumanALE Desktop, pilih **AI Provider → AleCore Local · Offline**, lalu tekan **Periksa lagi**. Mode ini memproses pesan, riwayat yang diizinkan, dan foto pada Ollama lokal; tidak memanggil NARA Cloud.

Untuk memakai NARA Cloud sebagai jalur utama, pilih **NARA Cloud · Online**. Persetujuan pada checkbox berlaku untuk satu pesan saja dan secara default tidak aktif. Hanya teks pesan terbaru yang dikirim ke Cloud; riwayat, foto, serta memory context tetap lokal. Jika Cloud gagal sebelum token pertama, HumanALE mencoba AleCore Local. Jika stream terputus sesudah token pertama, jawaban tidak dicampur otomatis dengan jawaban lokal.

## Pemeriksaan masalah

- **Ollama belum merespons**: buka aplikasi Ollama, lalu ulangi `Setup-AleCore-Local.ps1`.
- **Model belum tersedia**: jalankan ulang skrip dan pastikan unduhan model selesai.
- **Folder model salah**: jalankan ulang dengan `-ModelsDirectory` yang benar.
- **Fallback lokal gagal**: pastikan provider menampilkan AleCore Local siap sebelum mengandalkan fallback. Kegagalan lokal ditampilkan sebagai error, bukan diganti dengan klaim jawaban berhasil.

HumanALE tidak memerlukan API key untuk AleCore Local. Kunci AI provider cloud tetap dikelola di sisi server NARA Cloud.
