# WaktuTemu

WaktuTemu membantu kelompok memilih satu jam rapat dengan membedakan peserta wajib dan opsional. Masukkan jam kosong dalam periode tujuh hari, bandingkan opsi, lalu ekspor jam yang terpilih ke kalender.

![Contoh fiktif dengan tiga peserta dan empat pilihan waktu](docs/hasil.jpg)

[Tampilan awal](docs/awal.jpg) · [Opsi dengan bentrok](docs/bentrok.jpg) · [Tampilan ponsel](docs/ponsel.jpg)

## Cara mencoba

Ekstrak ZIP lalu buka **WaktuTemu.html** di Chrome atau Edge modern. Aplikasi berjalan tanpa instalasi dan tanpa internet.

1. Isi judul rapat, tanggal awal, durasi dan zona semua jam, lalu pilih **Terapkan rencana**.
2. Klik **Tambah** untuk mendaftarkan peserta. Tetapkan siapa yang wajib dan tambahkan satu atau beberapa rentang ketersediaan. Klik nama untuk mengubah data.
3. Periksa **Pilihan waktu**. Jadwal yang memuat semua peserta wajib diurutkan menurut jumlah peserta yang tersedia, lalu waktu paling awal. Pilih tanggal untuk mempersempit hasil. **Tampilkan opsi bentrok** memperlihatkan siapa yang perlu menyesuaikan jadwal.
4. Klik **Unduh .ics** dan buka atau impor berkas ke aplikasi kalender untuk menyimpan acara. **Simpan JSON** membuat cadangan rencana, sedangkan **Buka JSON** memulihkannya.

## Contoh fiktif

Klik **Muat contoh fiktif**. Pada 8 Desember 2026, Rani tersedia 09.00–11.00, Dimas 09.30–10.30, dan Sari 10.00–11.00 WITA. Rani dan Dimas wajib. Untuk rapat 30 menit, **10.00–10.30 WITA** menjadi pilihan pertama karena ketiganya bisa hadir. Berkas iCalendar memuat nilai `DTSTART:20261208T020000Z` dan `DTEND:20261208T023000Z` untuk jam tersebut. Ekspor memakai waktu UTC, baris CRLF, dan pelipatan maksimal 75 byte tanpa memotong karakter UTF-8. [Rujukan format iCalendar RFC 5545](https://www.rfc-editor.org/rfc/rfc5545)

Jika durasi diubah menjadi 105 menit, contoh ini tidak memiliki opsi yang mencakup dua peserta wajib. Filter bentrok dapat dipakai untuk meninjau kekurangannya.

## Jaminan dan batasan

- Waktu yang bisa diekspor selalu mencakup **seluruh durasi** bagi setiap peserta wajib. Engine menggabungkan rentang bertumpang tindih atau bersentuhan per orang dan per tanggal, lalu menguji calon waktu terhadap gabungannya. Celah satu menit tetap membuat rentang tidak tersedia. Opsi bentrok dipisahkan dan kembali ditolak oleh engine bila diminta untuk diekspor.
- Satu rencana mencakup tujuh hari, hingga 12 peserta dan 16 rentang per peserta. Durasi 15–180 menit dan awal rapat mengikuti grid 15 menit. Jam ketersediaan bisa diisi per menit. Pertemuan dan rentang tidak melewati tengah malam. Semua jam masukan memakai satu zona tetap, yaitu WIB, WITA, atau WIT.
- Jika periode tanggal berubah, rentang yang masih berada dalam periode dipertahankan. Penghapusan rentang yang keluar dari periode memerlukan konfirmasi. Simpanan browser menyimpan satu rencana. Cadangan divalidasi seluruhnya sebelum mengganti rencana. Pakai satu tab dan unduh JSON untuk memindahkan data.
- Sistem menghitung dari ketersediaan yang dimasukkan. Waktu kosong tanpa catatan dianggap tidak tersedia. Ekspor .ics mengandung judul dan durasi acara tanpa nama peserta, dan tidak mengirim undangan otomatis. Identitas acara untuk slot yang sama tetap sama selama rencana dan zona yang dipilih sama.

## Struktur dan pengujian

| Berkas | Peran |
| --- | --- |
| `src/core.js` | Validasi, gabungan rentang, urutan rekomendasi, dan ekspor kalender |
| `src/app.js` | Editor peserta, tampilan hasil, penyimpanan lokal, impor dan ekspor |
| `src/page.html`, `src/style.css` | Tata letak responsif dan kontrol keyboard |
| `build.py` | Merakit satu HTML yang memuat semua komponen |
| `tests/` | Tes Node.js dan alur Chromium dengan jaringan dimatikan |

Membangun ulang memerlukan Python 3.10+ dan menjalankan tes logika memerlukan Node.js 20+.

```sh
python3 -B build.py
python3 -B build.py --check
node --test tests/core.test.cjs
python3 -m pip install -r requirements-test.txt
python3 -m playwright install chromium
python3 -B tests/browser.py
```

Atur `WAKTUTEMU_CHROMIUM` untuk memakai Chromium yang tersedia, atau `WAKTUTEMU_SCREENSHOTS` untuk merekam tampilan uji. Tes iCalendar memeriksa isi berkas unduhan dan konversi zona. Impor ke aplikasi kalender tertentu belum diuji.

Pada 7 Desember 2026, pemeriksaan sintaks, pemeriksaan hasil build, enam tes Node.js, dan tiga tes Chromium Linux lulus. Pengujian mencakup perbandingan 40 skenario dengan pencarian per menit, peserta wajib yang bentrok, jam UTC dari berkas yang benar-benar diunduh, penolakan cadangan cacat tanpa perubahan data, pemulihan JSON valid, dan viewport hingga 320 px.
