-- =====================================================================
-- Dashboard P2TL UP3 Lenteng Agung — update v1.11 (pembersihan data; disetujui Seno 3 Des 2026)
-- JALANKAN SETELAH update-v1.11.sql DAN SETELAH assets v1.11 diunggah (assets lama masih mengirim kolom yang dibuang).
-- Tidak bisa dibatalkan kecuali dengan mengunggah ulang berkas aslinya.
--  1. Kolom yang tidak dipakai dashboard dibuang:
--     pemeriksaan: nomor_meter, ganti_material, status_kwh, sesuai_merk, tindaklanjut
--     dil: pembmeter (layanan prabayar/pascabayar tetap disimpan), keperluan
--  2. Pelanggan DIL berstatus BONGKAR/HAPUS yang tidak pernah diperiksa dihapus (selanjutnya otomatis setiap unggah DIL).
--  3. Indeks dobel dibuang: pemeriksaan_idpel_idx (sudah tercakup indeks idpel+tgl), pakai_pra_th_tahun_idx.
-- Ruang baru benar-benar kembali setelah pemeliharaan.sql dijalankan.
-- =====================================================================
alter table pemeriksaan drop column if exists nomor_meter, drop column if exists ganti_material, drop column if exists status_kwh,
  drop column if exists sesuai_merk, drop column if exists tindaklanjut;
alter table dil drop column if exists pembmeter, drop column if exists keperluan;
delete from dil d where d.status in ('BONGKAR', 'HAPUS') and not exists (select 1 from pemeriksaan p where p.idpel = d.idpel);
drop index if exists pemeriksaan_idpel_idx;
drop index if exists pakai_pra_th_tahun_idx;
select 'v1.11 pembersihan selesai' status, (select count(*) from dil) dil_tersisa,
  pg_size_pretty(pg_database_size(current_database())) ukuran_sebelum_pemeliharaan;
