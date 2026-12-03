-- =====================================================================
--  Dashboard P2TL — pemeliharaan ruang database (v1.11)
--
--  Kapan dijalankan: setelah update-v1.11-bersih.sql, bila kartu "Pemakaian ruang database" di Kelola Data
--  di atas ±80%, atau sekali setelah unggahan besar / hapus data per tahun.
--
--  Mengapa perlu: Postgres menyimpan versi lama baris setiap kali data diperbarui atau dihitung ulang
--  (DPM/OLAP per tahun, Calon TO, pola). Ruangnya dipakai ulang, tetapi tidak dikembalikan. VACUUM FULL menulis
--  ulang tabel sehingga ukurannya kembali ke isi sebenarnya. Tidak ada data yang dihapus.
--
--  Cara pakai: Supabase › SQL Editor › New query › tempel isi file ini (SATU perintah saja, jangan digabung
--  dengan perintah lain) › Run. Lama ±2–4 menit; tunda unggahan selama berjalan.
-- =====================================================================
--  Urutan tabel dari yang kecil ke yang besar: VACUUM FULL butuh ruang sementara seukuran tabel yang sedang ditulis
--  ulang, jadi ruang dari tabel kecil sudah kembali sebelum tabel terbesar (dil, pemeriksaan ±94 MB) diproses.
vacuum full analyze stg_paska, stg_pra, kondisi_pra_kubus, clear_tamper, kondisi_paska_kubus, ts_bayar, pola_paska, pola_pra,
  skor_dasar, calon_pra, calon_paska, pakai_paska_th, pakai_pra_th, dil, pemeriksaan;
