# HumanALE god egine 2 — Floating Binary Human
Avatar wajah biner mengambang di tengah layar. Saat ALE dipanggil, biner/neural/electron mengalir dari pusat secara perlahan selama sekitar 4,2 detik, membentuk wajah dengan gerak lebih abstrak, elastis, dan lembut. Panel tersembunyi. Matrix, statistik generatif, abstrak, neural, dan campuran; kode biner membelok serta mengorbit di sekitar kursor sebagai medan magnet. Wajah tidak memakai bayang hitam atau pelat buram. Setiap glyph membentuk kontrasnya sendiri melalui outline gelap berwarna dan inti terang berwarna, sementara hue, saturasi, energi, serta opasitasnya berevolusi perlahan. Karena sisi gelap dan terang hadir bersamaan, glyph tetap terbaca di area wallpaper terang maupun gelap tanpa mengganti seluruh avatar ke satu mode. Leher biner mengikuti rotasi kepala maksimal ±30°, sementara akar neural dari belakang leher mengalirkan pulsa data dan gelombang frekuensi menuju area otak. Bibir dan glyph mulut bergerak berdasarkan energi suara saat HumanALE god egine berbicara.

## Dua alur, satu repository

Riwayat aplikasi aktif dan proyek standalone lama sudah disatukan tanpa force-push atau penggantian source secara massal. Aplikasi 2.2.0 tetap menjadi alur aktif, sedangkan snapshot standalone dipertahankan pada branch `legacy/binary-assistant-v2`. Lihat [HUMANALE-FLOWS.md](HUMANALE-FLOWS.md) untuk hubungan branch dan aturan integrasi agar kedua alur tidak saling menimpa.

## HumanALE phase 1 — NARA dan panel percakapan

Source pengembangan disimpan di GitHub pada branch [`codex/humanale-god-engine-phase1`](https://github.com/Kmpsnr26/entitashuman/tree/codex/humanale-god-engine-phase1). GitHub adalah sumber utama untuk melanjutkan pekerjaan; checkout lokal hanya diperlukan untuk menjalankan dan menguji aplikasi. Tidak ada API key, riwayat chat, atau data login yang disimpan bersama source.

Browser penuh menampilkan NARA pada panggung gelap dengan kontur holografik orisinal, panel percakapan tetap terlihat, kolom pesan, dan tombol **Dikte suara**. Tampilan layar pendek beralih ke dua kolom. Jendela desktop dan `?popup=1` tetap transparan, dengan panel terpisah/perilaku widget sebelumnya. Pengembangan UI tahap ini dikerjakan dengan GitHub Copilot CLI lalu diaudit dan diuji oleh Codex. Rincian serah-terima: [docs/copilot-ui-handoff.md](docs/copilot-ui-handoff.md).

Untuk mencoba dari GitHub: clone repo, checkout branch di atas, jalankan `npm ci`, kemudian `npm run dev` dan buka `http://127.0.0.1:4177/`. Gunakan `npm run desktop` untuk integrasi provider melalui desktop. Versi browser saat ini mendukung perintah dasar; menyimpan source ke GitHub tidak otomatis menyediakan backend AI, situs live baru, EXE, atau APK. Mikrofon hanya dimulai setelah tindakan pengguna dan izin browser; dukungan dikte tergantung runtime/pengenal ucapan yang tersedia.

## Versi desktop Windows
Jalankan HumanALE-God-Engine.exe dalam folder output HumanALE-God-Engine-Desktop. Jendela avatar 420×480 transparan tanpa bingkai, selalu di atas, dapat diseret, dan menyimpan posisi terakhir. Kontrol, percakapan, dan Developer Agent Hub membuka **jendela panel terpisah** yang dapat diseret melalui bilah judul Windows, dipindah jauh dari avatar atau ke monitor lain, serta diubah ukurannya. Mengklik kanan wajah atau menekan H membuka kontrol; Enter membuka percakapan. Avatar tetap terlihat ketika panel dipindah. HumanALE god egine dapat dipulihkan dari ikon tray saat disembunyikan. Area kosong di sekitar wajah otomatis meneruskan klik ke aplikasi di bawahnya. Untuk source development: npm install, kemudian npm run desktop. Electron 44.4.3.

Klik kanan/dobel klik wajah atau H: kontrol. Enter: percakapan. B/N/G: kedip/angguk/geleng. 1–5: gaya partikel. M: mikrofon. R: tengahkan. Esc: tutup panel dan hentikan suara. Alt+F4 menutup aplikasi. Tombol minimalkan/tutup juga ada di kontrol.

## ChatGPT tanpa API key
Versi desktop menggunakan Codex CLI resmi yang sudah login dengan ChatGPT. Login ini dapat memakai akun ChatGPT yang sama di komputer, tetapi riwayat/sesi percakapan ChatGPT yang sedang terbuka tidak otomatis disalin ke HumanALE god egine. Pemeriksaan memakai codex login status. Tombol Login ChatGPT menjalankan alur resmi codex login melalui browser. Tidak ada pembacaan/copy auth.json, cookie, password, atau token login. Tidak menggunakan API key. Mengikuti batas penggunaan akun ChatGPT/Codex. Ini bukan sinkronisasi riwayat chatgpt.com.

Percakapan dipanggil melalui IPC lokal terbatas; tidak ada endpoint HTTP untuk menjalankan Codex. Renderer hanya memuat aset lokal dengan sandbox, context isolation, tanpa Node integration. CLI menggunakan read-only sandbox, sesi ephemeral, tool shell/browser/plugin/hooks/apps/multi-agent dimatikan, dan cwd temporer terpisah. Pesan dibatasi ukurannya. Foto hanya disimpan sementara selama satu permintaan lalu dihapus.

Codex CLI ditemukan dari instalasi Codex Windows atau PATH. Untuk lokasi khusus gunakan environment `HUMANALE_CODEX_PATH` pada launcher (alias lama `DUDIDAM_CODEX_PATH` tetap didukung); jangan memasukkan kredensial.

## GitHub Copilot dalam avatar
Pilih **AI provider → GitHub Copilot** pada panel kontrol. HumanALE god egine menjalankan GitHub Copilot CLI lokal dengan akun GitHub yang sudah login. Jika belum login, tekan **Login Copilot**. Mode ini untuk percakapan berbahasa Indonesia tanpa akses tool atau edit proyek; Developer Agent Hub tetap menyediakan mode kerja proyek secara terpisah. Riwayat percakapan hanya berada di memori HumanALE god egine, dan foto belum didukung. Saat Copilot dipilih, avatar memakai aksen cyan dan label Copilot; saat ChatGPT dipilih, label dan aksen ChatGPT kembali. Ini adalah tampilan HumanALE god egine yang menunjukkan provider aktif, bukan karakter atau logo resmi kedua layanan.


## OpenAI API
Selain login ChatGPT melalui Codex CLI, HumanALE god egine dapat memakai OpenAI API secara langsung. Pilih **AI provider → OpenAI API**. Atur `OPENAI_API_KEY` pada environment Windows; model default `gpt-5.4-mini` dan dapat diganti dengan `OPENAI_MODEL`. Request dikirim dari proses Electron ke Responses API. Key tidak dikirim ke renderer, HTML, localStorage, artifact, atau GitHub. Provider ini mendukung teks dan satu foto JPEG dari kamera.

## Claude / Anthropic
Pilih **AI provider → Claude / Anthropic** dan atur `ANTHROPIC_API_KEY`. Model default `claude-sonnet-4-6` dan dapat diganti dengan `ANTHROPIC_MODEL`. HumanALE god egine menggunakan Anthropic Messages API dari proses Electron. Foto belum diteruskan melalui adapter ini.

## DeepSeek
Pilih **AI provider → DeepSeek** dan atur `DEEPSEEK_API_KEY`. Model default `deepseek-flash` dan dapat diganti dengan `DEEPSEEK_MODEL`. HumanALE god egine memakai DeepSeek Responses API dari proses Electron. Foto belum diteruskan melalui adapter ini.

## Secret setup
`.env.example` hanya berisi nama variabel dan nilai model default, tanpa secret. Untuk Windows, set key sebagai environment variable atau lewat secret manager lokal sebelum membuka HumanALE god egine. Jangan commit file `.env`, token, atau API key. GitHub Copilot CLI dapat memakai OAuth lokal; untuk non-interaktif HumanALE god egine juga mengenali `COPILOT_GITHUB_TOKEN` bila Anda memang memilih autentikasi token.

## Grok / xAI
HumanALE god egine Desktop juga dapat memakai Grok sebagai provider tambahan. Pilih **AI provider → Grok / xAI** pada panel kontrol. Koneksi berjalan dari proses Electron ke xAI Responses API; API key tidak dikirim ke renderer, tidak disimpan di source, dan tidak dimasukkan ke paket atau GitHub.

Atur environment variable Windows `XAI_API_KEY` sebelum membuka HumanALE god egine. Untuk sesi development PowerShell dapat memakai `$env:XAI_API_KEY="..."` lalu `npm run desktop`. Model default adalah `grok-4.6`; `XAI_MODEL` dapat dipakai untuk mengganti model yang tersedia pada akun xAI. Percakapan teks sudah didukung. Foto/kamera tetap diarahkan ke ChatGPT sampai dukungan vision Grok diaktifkan dan diuji terpisah.

## Gemini / Google AI
HumanALE god egine Desktop dapat memakai Gemini sebagai provider ketiga. Pilih **AI provider → Gemini / Google**. Request berjalan dari proses Electron langsung ke Gemini API dengan header autentikasi Google; key tidak pernah dikirim ke renderer, HTML, localStorage, artifact, atau GitHub.

Atur environment variable Windows `GEMINI_API_KEY` atau `GOOGLE_API_KEY` sebelum membuka HumanALE god egine. Jika keduanya ada, `GOOGLE_API_KEY` diprioritaskan. Untuk development PowerShell dapat memakai `$env:GEMINI_API_KEY="..."` lalu `npm run desktop`. Model default adalah `gemini-3.6-flash`; `GEMINI_MODEL` dapat dipakai untuk mengganti model. Gemini mendukung percakapan teks dan satu foto JPEG dari kamera HumanALE god egine melalui input inline.

## AskCodi
AskCodi tersedia sebagai provider API langsung melalui gateway OpenAI-compatible `https://api.askcodi.com/v1`. Atur `ASKCODI_API_KEY` dan `ASKCODI_MODEL`, lalu pilih **AI provider → AskCodi**. HumanALE god egine tidak menaruh key atau model secret ke renderer, HTML, localStorage, GitHub, atau artifact. Foto belum dikirim melalui adapter AskCodi ini.

## Developer Agent Hub
Tombol **Developer agents** pada kontrol desktop menampilkan Continue, Sourcegraph Cody, Pieces for Developers, AskCodi, Phind, Amazon Q Developer, Windsurf/Codeium, Tabnine, Replit Agent, Cursor, GitHub Copilot, OpenAI Codex, Claude, DeepSeek, dan konektor lain yang terdaftar. Hub mendeteksi CLI lokal atau environment konfigurasi tanpa menyalin token ke UI.

Pemanggilan langsung dari HumanALE god egine memiliki mode **Analisis** untuk agent yang didukung. Untuk **GitHub Copilot** dan **OpenAI Codex** tersedia mode **Lanjutkan pekerjaan** yang dapat mengedit file checkout proyek. GitHub Copilot dibatasi ke tool view/grep/glob/edit/create/apply_patch tanpa shell bebas; Codex memakai sandbox `workspace-write`. Sebelum Codex ditandai siap atau dijalankan, Agent Hub memeriksa `codex login status`; jika CLI ada tetapi login tidak aktif, UI menampilkan instruksi login dan tidak memulai pekerjaan. Eksekusi Codex memakai output JSON Lines agar kegagalan turn dapat dibedakan dari pesan model. Timeout default adalah 120 detik untuk Analisis dan 600 detik untuk Lanjutkan pekerjaan; dapat diubah dengan `HUMANALE_AGENT_TIMEOUT_MS` dalam batas 30–900 detik (alias lama `DUDIDAM_AGENT_TIMEOUT_MS` tetap didukung). Keduanya diberi instruksi untuk tidak `git push`, publish, atau mengubah kredensial. Continue tetap memakai `cn -p ... --readonly`, Cody memakai `cody chat`, dan Cursor memakai `agent -p ... --mode=ask`. Set `HUMANALE_PROJECT_ROOT` ke folder checkout repo (alias lama `DUDIDAM_PROJECT_ROOT` tetap didukung) agar agent membaca proyek yang benar.

Koneksi lain mengikuti kemampuan resmi produknya: Pieces melalui URL MCP lokal (`PIECES_MCP_URL`), Sourcegraph/Cody dapat memakai Sourcegraph MCP atau Cody CLI, Amazon Q/Tabnine/Windsurf/Replit berperan sebagai MCP-capable agent/client di lingkungan masing-masing. Phind ditampilkan sebagai layanan eksternal karena adapter API/MCP publik resmi belum dipakai dalam HumanALE god egine.

## Suara, musik, dan kamera
Panel **Gerak dari audio** menggerakkan bibir serta kepala dari energi mikrofon, file musik yang dipilih, atau audio perangkat Windows. Audio perangkat memakai loopback Electron dan hanya dimulai setelah tombol ditekan. File musik tetap lokal di perangkat. Pemeriksaan izin media Electron mengizinkan origin lokal HumanALE god egine dan tetap menampilkan persetujuan pengguna sebelum mikrofon atau kamera aktif. Pada versi desktop, setiap balasan dari pertanyaan yang diketik otomatis dibacakan oleh model lokal Piper Indonesia `id_ID-news_tts-medium` dalam `%LOCALAPPDATA%\HumanALE god egine\voice-models\piper`; suara Windows/Chromium Bahasa Indonesia (`id-ID`) tetap menjadi cadangan untuk versi web. Teks balasan tidak dikirim ke layanan suara lain. Jika voice lokal belum ada, balasan tetap tampil sebagai teks agar tidak dibaca oleh suara bahasa lain.

Kamera menggunakan izin pengguna dan hanya mengirim satu foto ketika tombol Kirim satu foto & jelaskan ditekan. Tidak merekam video. Kamera berhenti saat panel chat ditutup atau aplikasi tersembunyi.
Tombol **Dikte suara** memeriksa mikrofon dan izin, lalu memakai pengenal lokal Faster Whisper untuk Bahasa Indonesia bila tersedia. Rekaman dibatasi 12 detik, diproses di komputer, dan file sementaranya dihapus. Model multilingual `base` disimpan di `%LOCALAPPDATA%\HumanALE god egine\voice-models`; setelah penyiapan, dikte dan suara Piper dapat berjalan tanpa internet. Pada komputer ini runtime Python Codex terdeteksi otomatis. Untuk komputer lain, atur `HUMANALE_PYTHON_PATH` ke Python 3.12 (alias lama `DUDIDAM_PYTHON_PATH` tetap didukung) dan jalankan `Setup-suara-Indonesia.ps1` dari folder paket; penyiapan mengunduh dependensi dan kedua model tanpa hak administrator. Jika runtime lokal tidak tersedia, HumanALE god egine mencoba SpeechRecognition browser dan menjelaskan kegagalannya. Wake “ALE” tetap memakai SpeechRecognition saat diaktifkan dan dapat gagal pada Electron; pintasan global Ctrl+Alt+5 tetap tersedia. Wake nonaktif setiap aplikasi dibuka. Mikrofon dan kamera tidak merekam terus menerus tanpa diaktifkan.

## Sites
https://binary-human-assistant.sitihasnah109.chatgpt.site
Proyek yang sama dipertahankan pada .openai/hosting.json dan tetap memakai kebijakan akses publik yang sudah ada. Sites menampilkan wajah biner saja dan login identitas resmi. Browser tidak dapat membuat latar tembus sampai desktop. Tombol pop-up membuka jendela browser kecil; transparansi OS, mode tembus klik, dan model via login tersedia pada desktop lokal. Tidak ada API key yang diminta di versi 2.

Situs **HumanALE Hologram** yang memakai wajah NARA terbaru merupakan sumber avatar resmi aplikasi utama. Mesin wajah, rig, neural core, dan aset referensinya berada di [`sites/humanale-hologram/`](sites/humanale-hologram/README.md), lalu disalin otomatis ke build web, paket Windows, dan Android wrapper. Integrasi ini orisinal untuk HumanALE dan tidak memakai source atau artwork proprietary APEX. Perubahan di GitHub tidak otomatis menerbitkan situs tersebut.


## Verifikasi dan paket Windows
Jalankan `npm run verify` untuk menjalankan test dan build web dalam satu perintah. Di Windows, `npm run package:desktop` membuat folder portable `HumanALE-God-Engine-Desktop` dari runtime Electron yang sudah terpasang dan mengganti executable menjadi `HumanALE-God-Engine.exe`. Paket ini tidak memasukkan kredensial atau data login ChatGPT.

Tes logika validator Android, stabilitas, keamanan rilis, dan laporan GPU juga berjalan di Linux/macOS bila PowerShell 7 (`pwsh`) tersedia di PATH. Gunakan `HUMANALE_POWERSHELL` untuk lokasi executable khusus; lokasi yang tidak valid akan membuat tes gagal. Jika PowerShell tidak tersedia, tes tersebut menampilkan alasan skip. Pengujian ini memakai fixture untuk perintah perangkat, proses, dan signer; validasi perangkat fisik, GPU hardware, serta Authenticode Windows tetap memerlukan target asli. Deteksi terminal diuji pada semua platform, dan pemeriksaan CMD asli tetap berlaku pada Windows.

GitHub Actions menjalankan verifikasi pada pull request dan push ke `main`, membangun paket Windows, lalu menjalankan smoke test startup dan terminal pada runtime portable serta installer untuk memastikan runtime dan renderer lokal dapat dimuat. Artefak `HumanALE-Windows-<commit SHA>` hanya diunggah lewat `workflow_dispatch` dengan `upload_test_artifact` atau `build_signed_artifact` aktif; unggahan artefak tidak otomatis menerbitkan rilis. Smoke test model nyata tetap dijalankan manual karena memerlukan akun ChatGPT yang sudah login.

## Develop / verify
node server.mjs — http://127.0.0.1:4177
node build.mjs — dist/client dan dist/server
node --test tests/*.test.mjs
npm run desktop — popup native
node desktop/smoke.mjs — satu permintaan model nyata menggunakan akun ChatGPT (memakai kuota)

NARA Studio memvalidasi header `Host` pada semua endpoint `/api/`. Permintaan yang mengubah state (`POST`, `PUT`, `PATCH`, `DELETE`) juga wajib memakai `Origin` yang sama persis dengan alamat Studio, termasuk port, serta `Content-Type: application/json`. Klien HTTP lokal harus mengirim header tersebut; tombol reset Studio sudah mengikuti aturan ini. Gunakan hostname yang sama dengan konfigurasi bind Studio (`127.0.0.1`, `localhost`, atau IPv6), bukan alias lain. Batas ini berlaku juga pada mode pengembangan tanpa password dan tidak menggantikan autentikasi creator.

Statistik pada partikel adalah efek visual generatif, bukan metrik sistem. Tidak ada autostart Windows atau perubahan pet bawaan Codex.

# Avatar, telinga, emosi, dan suara Indonesia

Kontrol avatar menyediakan **Karakter emosi** (otomatis dari balasan, netral, bahagia, marah, kesal, sedih) dan **Efek suara** (bayi robot atau natural). Preset bayi robot memakai model suara Indonesia lokal Piper bila tersedia; suara Windows Indonesia menjadi cadangan. Telinga biner bereaksi terhadap pita frekuensi rendah, menengah, dan tinggi dari Mikrofon visual, Audio perangkat, atau file musik yang dipilih. Mikrofon tetap memerlukan izin pengguna.

## NARA startup provider observations

Desktop startup checks existing ChatGPT/Codex login status, the Copilot CLI version, and local OpenAI/Gemini configuration. It never starts login or sends provider prompts. Each status check is bounded to 15 seconds and publishes fixed public metadata in the NARA `providers` snapshot; credentials, provider models, CLI output, and raw errors are excluded.

API key presence and a Copilot executable mean configured/installed, with authentication unverified. ChatGPT/Codex login status can establish a local session; Copilot is verified only after a successful existing user request. None of these observations proves that an isolated maintenance worker can authenticate or that paid provider inference works.

A successful owner-requested text reply records `successful-request` evidence for that provider in the current process. Configuration-only polls preserve that observation; a failed or empty reply clears it and reports unknown status. API configuration alone cannot clear that uncertainty; a later successful request can. Missing configuration and starting a new login also clear prior evidence. Local ChatGPT login checks can revalidate a session without proving another inference succeeded. No extra provider request is made to update these observations.

`startupConnections` records project availability and authenticated local executors separately from the existing `engine.autopilot` scheduler. Startup does not arm maintenance or start a realtime loop. Agent work still requires an explicit task and the existing capability, repository, and maintenance boundaries.


## HumanALE Android · OpenCode Termux bridge

The Android APK uses the OpenCode HTTP API on the same device. Keep the server bound to loopback; do not use `0.0.0.0`.

In Termux, update OpenCode if needed, then start the local server:

```sh
opencode upgrade
export OPENCODE_PASSWORD='buat-password-lokal-yang-kuat'
opencode serve --hostname 127.0.0.1 --port 4096
```

In HumanALE Android, open the three-dot settings, keep the server address at `http://127.0.0.1:4096`, enter the same password once, and press **Periksa koneksi**. Select ChatGPT or GitHub Copilot and use **Login** to complete the provider's official OAuth flow. The server password is stored in Android Keystore-backed encrypted storage; it is not saved in browser local storage.

OpenCode's OAuth provider integration, model inventory, session prompt, wait, and message endpoints are used directly. ChatGPT and Copilot access still depends on the user's own account entitlement. GitHub repository access is a separate integration from Copilot.
# NARA Core di Ruang Percakapan

Panduan mode kerja dan kontrol desktop tersedia di [docs/NARA_CONVERSATION_DESKTOP.md](docs/NARA_CONVERSATION_DESKTOP.md).
