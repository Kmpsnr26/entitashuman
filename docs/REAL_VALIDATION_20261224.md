# Validasi nyata HumanALE Desktop

Hasil keseluruhan **PARTIAL**. Paket Windows 2.5.1 berjalan dan alur ChatGPT → NARA → berkas serta ChatGPT → NARA → MCP berhasil. Beberapa provider belum dapat dihubungi. Pengujian ini tidak membuktikan seluruh fitur atau seluruh akun provider berfungsi.

## Bukti pengujian

| Komponen | Hasil | Bukti |
| --- | --- | --- |
| Paket desktop | PASS | `npm run package:desktop` berhasil. EXE dijalankan dengan profil uji terpisah dan keluar dengan kode 0. Dialog chat, panel model, dan perubahan mode NARA terdeteksi. |
| Terminal Windows | PASS | Pengujian paket dengan PTY interaktif menjalankan CMD, membaca keluaran, menemukan Git, memulai ulang dan menutup sesi. Percobaan tanpa PTY mencatat peringatan `AttachConsole`; uji dengan PTY lulus tanpa peringatan itu. |
| Pengujian fungsi | PASS | 91/91 tes terarah lulus. Build `npm run build` juga lulus. Suite lengkap tidak dijalankan. |
| ChatGPT/Codex | PASS | Permintaan singkat langsung selesai dalam 3.826 ms. Dari modul paket, NARA meminta `project_write`, persetujuan uji diberikan, dan isi berkas hasil cocok. Alur selesai dalam 8.515 ms. |
| MCP filesystem resmi | PASS | `@modelcontextprotocol/server-filesystem` 2.5.0 dijalankan sebagai proses stdio pada direktori uji sementara. 18 alat ditemukan. ChatGPT meminta pembacaan berkas uji melalui NARA dan jawaban cocok, dengan satu persetujuan. Alur paket selesai dalam 8.208 ms. |
| Notepad Windows | PASS | Daftar jendela, fokus, pengetikan Unicode termasuk emoji, dan Ctrl+S berhasil pada jendela uji terpisah. Isi berkas hasil cocok persis. |
| Edge dan Chrome | PASS untuk kontrol desktop | Profil uji baru membuka halaman HTML lokal. Daftar, fokus, ketik, dan Enter terverifikasi melalui judul halaman. Tidak ada sesi browser pengguna yang dipakai. |
| Tangkapan dan klik | PASS | Tangkapan menghasilkan JPEG dengan batas layar valid. Klik pada tombol halaman uji Edge mengubah judul menjadi `CLICKED`. Gambar layar tidak disimpan atau ditampilkan. |
| OpenAI API, Claude, Gemini, DeepSeek, Grok, AskCodi, Copilot | BLOCKED | Konektor melaporkan konfigurasi atau akses belum tersedia. Tidak ada respons model langsung yang berhasil. |
| OpenCode dan NVIDIA via OpenCode | BLOCKED | Probe masing-masing melewati batas waktu sekitar 50 detik. Pemeriksaan OpenCode tambahan dengan stdin selama 45 detik dan argumen selama 30 detik tidak menghasilkan keluaran. Penyebab belum diketahui. |
| Browser khusus | PARTIAL | Kontrol desktop pada halaman lokal berhasil. Integrasi browser khusus, navigasi melalui API browser, dan sesi akun tidak diuji. |

## Perbaikan setelah uji nyata

- Instruksi percakapan biasa sebelumnya bertentangan dengan permintaan JSON alat NARA. Konektor sekarang memakai panduan perencanaan yang sesuai untuk NARA. Uji langsung penulisan berkas dan MCP berhasil setelah perubahan.
- Panel model dan NARA mencoba memuat ulang data ketika tampilan atau ketersediaan berubah. Ini mengatasi tampilan yang tetap kosong setelah data awal belum tersedia.
- Input tombol Windows memakai `UInt16`. Pengetikan Unicode kini dipacu, dengan batas waktu yang menyesuaikan panjang teks. Uji Notepad memeriksa isi berkas hasil.

## Pengukuran paket

Satu sampel startup UI mencatat 523 ms, working set gabungan 379.936 KiB dan CPU gabungan 6,82% selama interval satu detik. Ini pengukuran singkat pada perangkat uji. Stabilitas jangka panjang belum diukur. Shortcut global `Ctrl+Alt+5` tidak berhasil didaftarkan selama smoke test. Penyebabnya belum dipastikan.

## Batasan

Pengelolaan kunci, login baru, dan audit keamanan tidak dilakukan. Provider yang belum tersedia tetap memerlukan akses yang sesuai. Pengujian suara, mikrofon, cloud sync, installer, dan seluruh jalur pemulihan belum lengkap. Mode web dan NARA Studio opsional masih memakai HTTP lokal. OpenCode CLI dapat memakai server privat internalnya.

## Mengulang pengujian

`npm run smoke:desktop-ui` menjalankan UI dengan profil uji terpisah. Tes langsung model bersifat opsional dan dapat memakai kuota akun.

```text
node scripts/live-nara-workflow.mjs --live
node scripts/live-mcp-workflow.mjs --live --server-entry <path-ke-dist/index.js>
```

Tambahkan `--app-root <folder-resources/app>` untuk menguji modul dari paket. Server filesystem resmi dijelaskan dalam [dokumentasi proyek MCP](https://github.com/modelcontextprotocol/servers/blob/main/src/filesystem/README.md).

## Paket Windows

Ekstrak seluruh `HumanALE-NARA-Desktop-Validated-20261224.zip`, lalu jalankan `HumanALE-God-Engine.exe` dari folder hasil ekstraksi.

SHA-256 `EABF761D007AE99507EFF8396BE01DDDAF365BE0B16E26D9E8416FE408F5F827`.
