# HumanALE Desktop dan God Engine

Hasil rekonstruksi Windows, 24 Desember 2026. Status keseluruhan **PARTIAL**. Paket portabel berhasil dibangun dan dibuka melalui profil uji terpisah. Koneksi model langsung, pengelolaan kunci, dan integrasi browser belum memenuhi seluruh kriteria penerimaan.

## A. Executive Summary

Panel percakapan kini mengelola model, agen, pilihan per percakapan, model cadangan, dan konfigurasi MCP. Runtime NARA dapat menjalankan alat proyek, keterampilan, alat desktop, dan alat MCP yang terdaftar. UI desktop memuat aset melalui protokol internal Electron. Pengujian terarah mencatat 57 lulus dan peluncuran paket Windows berhasil. Hasil ini tidak membuktikan koneksi provider atau kendali desktop langsung.

## B. Project Inventory

Sumber utama ialah `Kmpsnr26/entitashuman`, cabang dasar `codex/nara-conversation-desktop-20261224` pada commit `00b1c9a388a19afbbdae664a8bbf824aec517668`.

| Bagian | Isi |
| --- | --- |
| `desktop/` | Electron, konektor model, runtime percakapan, alat desktop, terminal, agent hub, pengelola model dan agen |
| `public/` | Avatar, panel percakapan, pengaturan, UI NARA dan pengelola model |
| `nara-core/` | Brain, decision, execution, integration, learning, memory, persistence, runtime, skills, studio, supervisor, verification, voice dan workflow |
| `humanale-core/` | Implementasi dan pengujian inti HumanALE |
| `nara-cloud/` | Komponen layanan cloud yang sudah ada |
| `sites/humanale-hologram/` | Sumber dan hasil build avatar |
| `tests/`, `scripts/`, `docs/` | Pengujian, alat bantu dan dokumentasi |
| `server.mjs`, NARA Studio | Jalur web dan studio opsional yang masih menggunakan HTTP lokal |

Inventaris awal dan hasil pemeriksaan dasar tercatat di [RECONSTRUCTION_BASELINE.md](RECONSTRUCTION_BASELINE.md).

## C. Initial Audit

Desktop sebelumnya membuka HTTP loopback pada port dinamis untuk memuat UI. Mode web memakai port 4177 dan studio NARA memakai 4178 secara bawaan. Daftar awal mencantumkan 27 agen dan 22 keterampilan bawaan, tetapi pencantuman tidak membuktikan eksekusi langsung. OpenCode dan NVIDIA belum memiliki entri konektor percakapan tersendiri pada dasar ini.

## D. Architecture Changes

Electron kini memuat `humanale-app://app/` melalui `desktop/app-assets.cjs`. Fungsi inti UI tidak memerlukan server HTTP loopback atau perintah `npm start` terpisah. IPC desktop menghubungkan panel, penyimpanan metadata dan runtime. Jalur web lama serta NARA Studio opsional tetap ada dan masih memakai HTTP lokal bila dijalankan. OpenCode CLI dapat memakai server privat internal melalui mode standalone miliknya.

## E. Provider Integration

| Provider | Status implementasi | Koneksi langsung |
| --- | --- | --- |
| OpenAI API, Claude, Gemini, DeepSeek, Grok, AskCodi | Konektor lama menerima ID model, batas token keluaran dan pembatalan permintaan HTTP yang didukung | NOT TESTED |
| ChatGPT, GitHub Copilot | Jalur CLI yang sudah ada dipertahankan. Pemilihan ID model khusus tidak didukung pada konektor ini | NOT TESTED |
| OpenCode | Konektor CLI mode plan, pilihan `provider/model`, pembatalan dan pembacaan JSONL | Fixture lulus, koneksi nyata NOT TESTED |
| NVIDIA | Melalui OpenCode dengan penyedia `nvidia` dan ID model yang dipilih | Pemetaan lulus, koneksi nyata NOT TESTED |
| OpenRouter, LM Studio, endpoint kompatibel lain | Belum ada konektor khusus yang ditambahkan | NOT TESTED |

Status OpenCode dan NVIDIA di UI mendeteksi keberadaan CLI, belum memverifikasi akses model. ChatGPT dan API OpenAI memiliki jalur terpisah. Streaming langsung belum diterapkan oleh panel baru. Model cadangan dicoba sekali saat permintaan awal gagal. NARA tidak berpindah model setelah hasil alat diterima. Model cadangan ditampilkan kepada pengguna.

Referensi integrasi CLI ialah [perintah resmi OpenCode](https://opencode.ai/docs/cli/commands) dan [katalog NVIDIA OpenCode](https://models.opencode.ai/providers/nvidia/). Referensi API NVIDIA tersedia di [dokumentasi NVIDIA](https://docs.api.nvidia.com/nim/reference/llm-apis).

## F. Browser Integration

Integrasi browser Windows khusus belum ditambahkan atau diuji. Kendali desktop NARA memiliki deklarasi alat untuk daftar jendela, fokus, tangkapan layar, klik, pengetikan dan tombol. Pengujian hanya memeriksa jalur fungsi dengan fixture. Tidak ada bukti kendali langsung atas sesi Edge atau Chrome.

## G. God Engine

Runtime percakapan menjalankan permintaan model, memilih alat terdaftar, meminta persetujuan untuk tindakan yang ditandai, menyampaikan hasil alat, membatasi jumlah langkah dan mendukung pembatalan kooperatif. Model dan agen dapat dipilih per percakapan. Pengujian terarah mencakup koordinator, keputusan, memori, workflow dan suara pada baseline. Operasi jangka panjang, pemulihan layanan eksternal dan integrasi semua modul belum teruji menyeluruh.

## H. Plugin, MCP & Skills

Alat proyek mencakup daftar, baca, tulis, buat direktori, daftar script dan menjalankan script terdaftar. Keterampilan `project.overview` dan `project.verify` tersedia. Agen dapat memilih alat, keterampilan dan plugin. Konfigurasi MCP stdio dapat ditambah, diubah dan dihapus dari panel. Runtime memuat ulang konektor untuk pekerjaan baru sambil mempertahankan generasi lama bagi pekerjaan yang sedang berjalan. Fixture MCP lokal berhasil menjalankan alat setelah persetujuan. Instalasi plugin pihak ketiga umum belum tersedia sebagai pengelola mandiri.

## I. Security Audit

BLOCKED. Audit keamanan, pengelolaan kunci, perubahan autentikasi dan sesi browser tidak dikerjakan. Penyimpanan panel hanya mencakup metadata model, agen dan konfigurasi MCP. Tidak ada pengelola kunci API baru di aplikasi ini. Jangan memasukkan kunci ke argumen MCP.

## J. Real Test Results

| Pemeriksaan | Hasil aktual |
| --- | --- |
| `npm ci --no-audit --no-fund` pada baseline | PASS, 18 paket. npm memberi peringatan terkait script instalasi opsional `node-pty`. |
| Pengujian fungsional baseline terpilih | PASS, 65/65 |
| Pengujian fungsional hasil rekonstruksi | PASS, 57/57, 0 gagal, sekitar 2,16 detik |
| `npm run build` | PASS, menghasilkan `dist/client` dan `dist/server` |
| `npm run package:desktop` | PASS, paket portabel Windows |
| Paket `HumanALE-God-Engine.exe --ui-smoke` | PASS, exit 0. Protokol, formulir chat, bridge NARA, bridge workspace dan pengelola terdeteksi. |
| MCP stdio dan OpenCode | PASS untuk fixture lokal. Koneksi model eksternal tidak diuji. |
| Kendali Windows nyata, terminal native, suara dan browser langsung | NOT TESTED |

Pengujian akhir memakai `node --test` untuk file `desktop-assets-selection`, `model-agent-store`, `model-agent-selection`, `model-fallback`, `nvidia-opencode`, `opencode-cli`, `nara-conversation-runtime`, `nara-model-adapter`, `nara-runtime-integration`, `nara-conversation-ui`, `conversation-stage`, `nara-agent-coordinator-v3` dan `windows-desktop-actions`. Suite lengkap tidak dijalankan.

## K. Performance Results

Satu sampel paket Windows mencatat startup UI 603 ms, working set gabungan 387.600 KiB dan CPU gabungan 5,64% pada interval satu detik. Pengukuran diambil oleh Electron pada profil uji. Angka mencakup proses Electron yang terlapor dan dapat berubah. Stabilitas jangka panjang belum diukur.

## L. Remaining Issues

- Koneksi dan akses model nyata belum diuji. Tidak ada jaminan lisensi, kuota atau biaya provider.
- Pengelola kunci API, login baru dan integrasi browser khusus belum dibuat.
- Server web dan NARA Studio tetap tersedia sebagai fitur opsional berbasis HTTP. OpenCode dapat memakai server internalnya sendiri.
- Kendali Windows nyata belum diverifikasi. Shortcut global `Ctrl+Alt+5` tidak tersedia saat uji karena sudah dipakai atau tidak dapat didaftarkan. Penyebab pasti belum diverifikasi.
- Paket portabel belum diuji sebagai installer. Dukungan streaming dan plugin pihak ketiga umum masih belum lengkap.

## M. Final Build

Paket portabel versi 2.5.1 tersedia sebagai `HumanALE-NARA-Desktop-20261224.zip`. Ekstrak seluruh isi, lalu jalankan `HumanALE-God-Engine.exe`. Jangan memindahkan file exe tanpa folder pendampingnya. Pilih **Model dan agen** pada ruang percakapan untuk mengatur model dan agen. Untuk NVIDIA, pilih provider `nvidia` dan ID model katalog NVIDIA melalui OpenCode CLI yang sudah tersedia pada perangkat.

SHA-256 arsip `AFF6D489953C904C2B9377FC26605B23A8DB6B12A3E0411A0A77A77CAA85EE75`.

## N. Final Acceptance Matrix

| Kategori | Status |
| --- | --- |
| Build dan startup desktop portabel | PASS |
| UI inti tanpa HTTP lokal | PASS |
| Model dan agen per percakapan | PASS untuk fungsi terarah |
| API key dan autentikasi dalam aplikasi | BLOCKED |
| Provider langsung dan akses model nyata | NOT TESTED |
| Browser Edge dan Chrome | NOT TESTED |
| God Engine dan memori | PARTIAL |
| Keterampilan dan alat proyek | PASS untuk fixture terarah |
| MCP stdio | PASS untuk fixture lokal |
| Plugin pihak ketiga | PARTIAL |
| Kendali desktop nyata | NOT TESTED |
| Streaming | PARTIAL |
| Pemulihan dan model cadangan | PASS untuk pengujian terarah |
| Audit keamanan | BLOCKED |
| Stabilitas jangka panjang dan suite lengkap | NOT TESTED |
