# HumanALE Visual Studio — Uji Nyata Windows

Candidate: commit yang sedang diuji; runner membaca SHA dari `git rev-parse HEAD`.

## Tujuan

Menyelesaikan tahap terakhir HumanALE Visual Studio tanpa membuka integrasi final ke Nara Core.

CI hanya menandai kandidat siap untuk pemeriksaan operator. Uji berikut wajib dilakukan pada PC Windows target dan tidak dapat diselesaikan oleh CI.

## Identitas kandidat dan artefak

Sebelum menguji, unduh installer atau portable ZIP dari workflow sukses untuk commit yang sama dengan checkout ini. Pada PR kandidat #309, artefak unsigned bernama `HumanALE-Windows-<sha>`. Cocokkan `head_sha` pada workflow run dengan SHA yang ditampilkan runner. Jika berbeda, hentikan uji dan catat status sebagai PENDING.

Paket PR #309 tidak ditandatangani untuk distribusi publik; catat SmartScreen/signing behavior sebagai hasil kandidat uji. Pada catatan pemeriksaan **Installer/portable**, catat URL atau run ID workflow, nama artefak, nama berkas yang dijalankan, dan SHA-256 berkas (`Get-FileHash <path> -Algorithm SHA256`). Simpan hasil JSON runner bersama catatan itu; jangan menandai PASS untuk berkas yang asal commit-nya tidak dapat dicocokkan.

## Urutan uji

1. Jalankan installer atau portable HumanALE dari workflow untuk SHA kandidat yang cocok.
2. Buka HumanALE Visual Studio.
3. Pastikan panel `FINAL REAL-TEST PREFLIGHT` menampilkan automated checks PASS.
4. Uji **Visual motion**:
   - blink natural
   - gaze mengikuti target
   - bibir bergerak saat speech
   - telinga tidak deform/flicker
   - neural/core zoom dan motion stabil
5. Uji **Voice Indonesia**:
   - izin mikrofon hanya ketika diminta
   - STT Bahasa Indonesia
   - TTS Bahasa Indonesia
   - Wake ALE dan fallback
   - mic kembali idle setelah selesai
6. Uji **Display scaling** pada 100%, 125%, dan 150%:
   - avatar tidak crop
   - panel tidak overlap bila layar cukup
   - tombol tetap dapat diklik
   - teks dan controls tetap terbaca
7. Uji **Panel interaction**:
   - click-through avatar
   - buka/tutup detached panel
   - pindahkan panel
   - ubah material/accent/brain zoom
   - renderer utama sinkron tanpa avatar kedua
8. Uji **Installer/portable**:
   - install/start
   - tray
   - reopen
   - shutdown bersih
   - catat SmartScreen/signing behavior

## Runner

Jalankan PowerShell:

```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\humanale-real-test.ps1
```

Runner membuat `scripts/humanale-real-test-result.json`. JSON mencatat commit dan branch checkout serta status/catatan operator. Hasil lokal ini bukan bukti bahwa installer berasal dari commit tersebut; cocokkan dan catat identitas artefak pada langkah di atas.

Status akhir hanya `REAL_TEST_PASS` bila kelima pemeriksaan real-device berstatus PASS.

## Boundary

Walaupun `REAL_TEST_PASS`, final HumanALE `FINAL_READY` masih memerlukan gate performa, Android, dan keamanan rilis yang dijelaskan di [Final Device + Security Gates](humanale-final-device-security.md), serta persetujuan eksplisit pencipta sebelum Nara Core integration boleh dibuka. Sertifikat lama tidak mewariskan hasil ke commit kandidat baru.
