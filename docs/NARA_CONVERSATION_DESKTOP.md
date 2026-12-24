# NARA Core di Ruang Percakapan

Pada HumanALE God Engine Desktop, panel **Ruang percakapan** menyediakan pilihan NARA Core **Otomatis**, **Kerja**, dan **Percakapan biasa**. Mode otomatis meneruskan permintaan proyek dan desktop yang dikenali ke NARA. Mode Kerja selalu menggunakan NARA untuk pesan teks. Percakapan biasa tetap memakai provider yang dipilih.

## Menjalankan

Pada folder aplikasi, jalankan `npm ci` lalu `npm run desktop`. Gunakan akun Creator yang sudah dibuka pada aplikasi, pilih provider percakapan yang telah dikonfigurasi, dan pilih folder proyek melalui kontrol proyek HumanALE. Aplikasi desktop membutuhkan sesi Windows interaktif untuk kontrol Windows.

Contoh permintaan

- “Periksa struktur proyek ini.”
- “Jalankan script test proyek.”
- “Tampilkan daftar jendela Windows.”
- “Ambil gambar desktop dan jelaskan apa yang terlihat.”

NARA meminta persetujuan pada panel untuk penulisan, eksekusi script, tangkapan layar, dan tindakan desktop. Periksa nama alat dan argumennya sebelum menyetujui. Tangkapan layar yang disetujui dikirim ke provider percakapan terpilih agar dapat dianalisis. Hindari menampilkan informasi pribadi saat menggunakan fitur ini.

## Batasan dan verifikasi

Alat desktop memerlukan Windows. Antivirus Windows pada lingkungan pengujian memblokir skrip bridge saat parsing sehingga eksekusi desktop nyata belum terverifikasi di lingkungan tersebut. Jangan menonaktifkan perlindungan sistem. Tes unit menggunakan simulasi dan tidak menggerakkan desktop.

Adapter model menggunakan provider HumanALE yang telah dipilih dan meminta keluaran JSON untuk usulan tindakan. Respons yang tidak sesuai format dihentikan. Eksekusi alat dibatasi ke alat terdaftar dan berjalan melalui NARA Skill Executor. Hasil tindakan ditampilkan pada percakapan.
