-- =====================================================================
-- Dashboard P2TL UP3 Lenteng Agung — update v1.11 (fitur)
--  1. Pascabayar: kode baca DPM per kode menurut daftar resmi (teks format lama → huruf format baru).
--     Bobot dihitung per kode; kode 2 (ganti kWh meter) tidak lagi ikut "kode tidak normal".
--     Ceklis Calon TO baru: 'kode' (daftar kode). Pola, calon, dan kondisi dihitung ulang di akhir skrip.
--  2. Prabayar: tanda pantauan Clear Tamper — CT 12 bulan dan pembelian token sebelum/sesudah CT terakhir
--     (f_ct_seri, f_ct_pra_kini, RPC f_ct_pra; f_calon_pra menerima ceklis ct12_min, ct_turun dan urut 'ct' / 'ct_turun').
--     Belum menambah skor.
--  3. Kelola Data: f_ruang (pemakaian ruang), f_hapus_tahun (admin), f_rapikan_dil (DIL BONGKAR/HAPUS tanpa pemeriksaan).
--  4. f_profil_pra / f_profil_paska tidak lagi membaca kolom DIL "keperluan" (dibuang di update-v1.11-bersih.sql).
-- Perlu v1.10a, v1.10b, dan v1.10c sudah terpasang. Aman dijalankan ulang. Lama ±1–2 menit (hitung ulang pascabayar).
-- Urutan pasang v1.11: (1) skrip ini → (2) unggah assets → (3) update-v1.11-bersih.sql → (4) pemeliharaan.sql.
-- =====================================================================

-- ---------- 1. Pascabayar: kode baca per kode ----------
create or replace function f_paska_sev(p text) returns int language sql immutable parallel safe as $$
  select case when p is null or p in ('', '#N/A') then null
       when p in ('MCB PERLU DIPERIKSA', 'K') then 40
       when p in ('KWH METER MACET', 'A') then 39
       when p in ('KWH METER MUNDUR', 'B') then 38
       when p in ('KWH METER TIDAK ADA', 'C') then 37
       when p in ('KWH METER BURAM/PECAH', 'H') then 36
       when p in ('SEGEL TIDAK ADA', 'J') then 35
       when p in ('KWH LEBIH TAGIH', 'N') then 30
       when p in ('RUMAH KOSONG', 'F') then 29
       when p in ('PELANGGAN TIDAK SESUAI RBM', 'D') then 28
       when p in ('KWH KURANG TAGIH', 'M') then 27
       when p in ('RUMAH TUTUP', 'E') then 26
       when p in ('KWH METER TINGGI', '1') then 25
       when p in ('KWH METER DIDALAM BANGUNAN', 'I') then 24
       when p in ('TARIF TIDAK SESUAI', 'L') then 23
       when p in ('STAN DARI PELANGGAN', '7') then 22
       when p in ('ANJING GALAK', '3') then 21
       when p in ('BENCANA', 'W') then 20
       when p in ('PEMADAMAN', 'U') then 19
       when p in ('GANTI KWH METER', '2') then 10
       when p in ('NORMAL', 'Z') then 0
       else 5 end
$$;

create or replace function f_refresh_pola_paska_internal()
returns integer language plpgsql security definer set search_path = public
set statement_timeout = '120s' set work_mem = '64MB' set jit = off as $fn$
declare n int; v_awal int;
begin
  select min(blth) into v_awal from bulan_data where dataset = 'paska' and status = 'ok';
  delete from pola_paska where true;
  if v_awal is null then return 0; end if;
  insert into pola_paska (id_p2tl, idpel, tgl, gol, temuan, rupiah_ts, ts_wajar, tarif, daya, th, merk, kwh, jnm, kdm,
                          w0, w1, jn, nol, lonjak, data_cek, kode, kw_b, jn_b, kd_b, th_b, dy_b)
  with kb as materialized (select kk.a, (select array_agg(blth) from bulan_data where dataset = 'paska' and status = 'ok') bd from f_paska_kode() kk),
  b as materialized (
    select p.id_p2tl, p.idpel, p.tgl, p.gol, p.rupiah_ts, p.ts_wajar,
           case when p.tahun_meter between 1980 and extract(year from p.tgl) then p.tahun_meter end th,
           nullif(upper(trim(p.merk_meter)), '') mk,
           extract(year from p.tgl)::int y,
           extract(year from p.tgl)::int * 12 + extract(month from p.tgl)::int - 1 i
    from pemeriksaan p
    where p.jenislayanan = 'PASKABAYAR' and p.tgl is not null and p.idpel ~ '^[0-9]+$' and p.tgl >= (make_date(v_awal / 100, v_awal % 100, 1) + interval '1 month')::date),
  a as materialized (
    select b.id_p2tl, coalesce(t1.tarif, t0.tarif) tarif, (t1.idpel is not null or t0.idpel is not null) ada_th,
      array[case when ((b.i - 12) / 12) * 100 + ((b.i - 12) % 12 + 1) = any(kb.bd) then case when (b.i - 12) / 12 = b.y then bln(t1.kwh, t1.ada, ((b.i - 12) % 12 + 1)) else bln(t0.kwh, t0.ada, ((b.i - 12) % 12 + 1)) end end, case when ((b.i - 11) / 12) * 100 + ((b.i - 11) % 12 + 1) = any(kb.bd) then case when (b.i - 11) / 12 = b.y then bln(t1.kwh, t1.ada, ((b.i - 11) % 12 + 1)) else bln(t0.kwh, t0.ada, ((b.i - 11) % 12 + 1)) end end, case when ((b.i - 10) / 12) * 100 + ((b.i - 10) % 12 + 1) = any(kb.bd) then case when (b.i - 10) / 12 = b.y then bln(t1.kwh, t1.ada, ((b.i - 10) % 12 + 1)) else bln(t0.kwh, t0.ada, ((b.i - 10) % 12 + 1)) end end, case when ((b.i - 9) / 12) * 100 + ((b.i - 9) % 12 + 1) = any(kb.bd) then case when (b.i - 9) / 12 = b.y then bln(t1.kwh, t1.ada, ((b.i - 9) % 12 + 1)) else bln(t0.kwh, t0.ada, ((b.i - 9) % 12 + 1)) end end, case when ((b.i - 8) / 12) * 100 + ((b.i - 8) % 12 + 1) = any(kb.bd) then case when (b.i - 8) / 12 = b.y then bln(t1.kwh, t1.ada, ((b.i - 8) % 12 + 1)) else bln(t0.kwh, t0.ada, ((b.i - 8) % 12 + 1)) end end, case when ((b.i - 7) / 12) * 100 + ((b.i - 7) % 12 + 1) = any(kb.bd) then case when (b.i - 7) / 12 = b.y then bln(t1.kwh, t1.ada, ((b.i - 7) % 12 + 1)) else bln(t0.kwh, t0.ada, ((b.i - 7) % 12 + 1)) end end, case when ((b.i - 6) / 12) * 100 + ((b.i - 6) % 12 + 1) = any(kb.bd) then case when (b.i - 6) / 12 = b.y then bln(t1.kwh, t1.ada, ((b.i - 6) % 12 + 1)) else bln(t0.kwh, t0.ada, ((b.i - 6) % 12 + 1)) end end, case when ((b.i - 5) / 12) * 100 + ((b.i - 5) % 12 + 1) = any(kb.bd) then case when (b.i - 5) / 12 = b.y then bln(t1.kwh, t1.ada, ((b.i - 5) % 12 + 1)) else bln(t0.kwh, t0.ada, ((b.i - 5) % 12 + 1)) end end, case when ((b.i - 4) / 12) * 100 + ((b.i - 4) % 12 + 1) = any(kb.bd) then case when (b.i - 4) / 12 = b.y then bln(t1.kwh, t1.ada, ((b.i - 4) % 12 + 1)) else bln(t0.kwh, t0.ada, ((b.i - 4) % 12 + 1)) end end, case when ((b.i - 3) / 12) * 100 + ((b.i - 3) % 12 + 1) = any(kb.bd) then case when (b.i - 3) / 12 = b.y then bln(t1.kwh, t1.ada, ((b.i - 3) % 12 + 1)) else bln(t0.kwh, t0.ada, ((b.i - 3) % 12 + 1)) end end, case when ((b.i - 2) / 12) * 100 + ((b.i - 2) % 12 + 1) = any(kb.bd) then case when (b.i - 2) / 12 = b.y then bln(t1.kwh, t1.ada, ((b.i - 2) % 12 + 1)) else bln(t0.kwh, t0.ada, ((b.i - 2) % 12 + 1)) end end, case when ((b.i - 1) / 12) * 100 + ((b.i - 1) % 12 + 1) = any(kb.bd) then case when (b.i - 1) / 12 = b.y then bln(t1.kwh, t1.ada, ((b.i - 1) % 12 + 1)) else bln(t0.kwh, t0.ada, ((b.i - 1) % 12 + 1)) end end]::real[] kwh,
      array[case when ((b.i - 12) / 12) * 100 + ((b.i - 12) % 12 + 1) = any(kb.bd) then case when (b.i - 12) / 12 = b.y then bln(t1.jn, t1.ada, ((b.i - 12) % 12 + 1)) else bln(t0.jn, t0.ada, ((b.i - 12) % 12 + 1)) end end, case when ((b.i - 11) / 12) * 100 + ((b.i - 11) % 12 + 1) = any(kb.bd) then case when (b.i - 11) / 12 = b.y then bln(t1.jn, t1.ada, ((b.i - 11) % 12 + 1)) else bln(t0.jn, t0.ada, ((b.i - 11) % 12 + 1)) end end, case when ((b.i - 10) / 12) * 100 + ((b.i - 10) % 12 + 1) = any(kb.bd) then case when (b.i - 10) / 12 = b.y then bln(t1.jn, t1.ada, ((b.i - 10) % 12 + 1)) else bln(t0.jn, t0.ada, ((b.i - 10) % 12 + 1)) end end, case when ((b.i - 9) / 12) * 100 + ((b.i - 9) % 12 + 1) = any(kb.bd) then case when (b.i - 9) / 12 = b.y then bln(t1.jn, t1.ada, ((b.i - 9) % 12 + 1)) else bln(t0.jn, t0.ada, ((b.i - 9) % 12 + 1)) end end, case when ((b.i - 8) / 12) * 100 + ((b.i - 8) % 12 + 1) = any(kb.bd) then case when (b.i - 8) / 12 = b.y then bln(t1.jn, t1.ada, ((b.i - 8) % 12 + 1)) else bln(t0.jn, t0.ada, ((b.i - 8) % 12 + 1)) end end, case when ((b.i - 7) / 12) * 100 + ((b.i - 7) % 12 + 1) = any(kb.bd) then case when (b.i - 7) / 12 = b.y then bln(t1.jn, t1.ada, ((b.i - 7) % 12 + 1)) else bln(t0.jn, t0.ada, ((b.i - 7) % 12 + 1)) end end, case when ((b.i - 6) / 12) * 100 + ((b.i - 6) % 12 + 1) = any(kb.bd) then case when (b.i - 6) / 12 = b.y then bln(t1.jn, t1.ada, ((b.i - 6) % 12 + 1)) else bln(t0.jn, t0.ada, ((b.i - 6) % 12 + 1)) end end, case when ((b.i - 5) / 12) * 100 + ((b.i - 5) % 12 + 1) = any(kb.bd) then case when (b.i - 5) / 12 = b.y then bln(t1.jn, t1.ada, ((b.i - 5) % 12 + 1)) else bln(t0.jn, t0.ada, ((b.i - 5) % 12 + 1)) end end, case when ((b.i - 4) / 12) * 100 + ((b.i - 4) % 12 + 1) = any(kb.bd) then case when (b.i - 4) / 12 = b.y then bln(t1.jn, t1.ada, ((b.i - 4) % 12 + 1)) else bln(t0.jn, t0.ada, ((b.i - 4) % 12 + 1)) end end, case when ((b.i - 3) / 12) * 100 + ((b.i - 3) % 12 + 1) = any(kb.bd) then case when (b.i - 3) / 12 = b.y then bln(t1.jn, t1.ada, ((b.i - 3) % 12 + 1)) else bln(t0.jn, t0.ada, ((b.i - 3) % 12 + 1)) end end, case when ((b.i - 2) / 12) * 100 + ((b.i - 2) % 12 + 1) = any(kb.bd) then case when (b.i - 2) / 12 = b.y then bln(t1.jn, t1.ada, ((b.i - 2) % 12 + 1)) else bln(t0.jn, t0.ada, ((b.i - 2) % 12 + 1)) end end, case when ((b.i - 1) / 12) * 100 + ((b.i - 1) % 12 + 1) = any(kb.bd) then case when (b.i - 1) / 12 = b.y then bln(t1.jn, t1.ada, ((b.i - 1) % 12 + 1)) else bln(t0.jn, t0.ada, ((b.i - 1) % 12 + 1)) end end]::real[] jnm,
      array[case when ((b.i - 12) / 12) * 100 + ((b.i - 12) % 12 + 1) = any(kb.bd) then kb.a[case when (b.i - 12) / 12 = b.y then bln(t1.kd, t1.ada, ((b.i - 12) % 12 + 1)) else bln(t0.kd, t0.ada, ((b.i - 12) % 12 + 1)) end] end, case when ((b.i - 11) / 12) * 100 + ((b.i - 11) % 12 + 1) = any(kb.bd) then kb.a[case when (b.i - 11) / 12 = b.y then bln(t1.kd, t1.ada, ((b.i - 11) % 12 + 1)) else bln(t0.kd, t0.ada, ((b.i - 11) % 12 + 1)) end] end, case when ((b.i - 10) / 12) * 100 + ((b.i - 10) % 12 + 1) = any(kb.bd) then kb.a[case when (b.i - 10) / 12 = b.y then bln(t1.kd, t1.ada, ((b.i - 10) % 12 + 1)) else bln(t0.kd, t0.ada, ((b.i - 10) % 12 + 1)) end] end, case when ((b.i - 9) / 12) * 100 + ((b.i - 9) % 12 + 1) = any(kb.bd) then kb.a[case when (b.i - 9) / 12 = b.y then bln(t1.kd, t1.ada, ((b.i - 9) % 12 + 1)) else bln(t0.kd, t0.ada, ((b.i - 9) % 12 + 1)) end] end, case when ((b.i - 8) / 12) * 100 + ((b.i - 8) % 12 + 1) = any(kb.bd) then kb.a[case when (b.i - 8) / 12 = b.y then bln(t1.kd, t1.ada, ((b.i - 8) % 12 + 1)) else bln(t0.kd, t0.ada, ((b.i - 8) % 12 + 1)) end] end, case when ((b.i - 7) / 12) * 100 + ((b.i - 7) % 12 + 1) = any(kb.bd) then kb.a[case when (b.i - 7) / 12 = b.y then bln(t1.kd, t1.ada, ((b.i - 7) % 12 + 1)) else bln(t0.kd, t0.ada, ((b.i - 7) % 12 + 1)) end] end, case when ((b.i - 6) / 12) * 100 + ((b.i - 6) % 12 + 1) = any(kb.bd) then kb.a[case when (b.i - 6) / 12 = b.y then bln(t1.kd, t1.ada, ((b.i - 6) % 12 + 1)) else bln(t0.kd, t0.ada, ((b.i - 6) % 12 + 1)) end] end, case when ((b.i - 5) / 12) * 100 + ((b.i - 5) % 12 + 1) = any(kb.bd) then kb.a[case when (b.i - 5) / 12 = b.y then bln(t1.kd, t1.ada, ((b.i - 5) % 12 + 1)) else bln(t0.kd, t0.ada, ((b.i - 5) % 12 + 1)) end] end, case when ((b.i - 4) / 12) * 100 + ((b.i - 4) % 12 + 1) = any(kb.bd) then kb.a[case when (b.i - 4) / 12 = b.y then bln(t1.kd, t1.ada, ((b.i - 4) % 12 + 1)) else bln(t0.kd, t0.ada, ((b.i - 4) % 12 + 1)) end] end, case when ((b.i - 3) / 12) * 100 + ((b.i - 3) % 12 + 1) = any(kb.bd) then kb.a[case when (b.i - 3) / 12 = b.y then bln(t1.kd, t1.ada, ((b.i - 3) % 12 + 1)) else bln(t0.kd, t0.ada, ((b.i - 3) % 12 + 1)) end] end, case when ((b.i - 2) / 12) * 100 + ((b.i - 2) % 12 + 1) = any(kb.bd) then kb.a[case when (b.i - 2) / 12 = b.y then bln(t1.kd, t1.ada, ((b.i - 2) % 12 + 1)) else bln(t0.kd, t0.ada, ((b.i - 2) % 12 + 1)) end] end, case when ((b.i - 1) / 12) * 100 + ((b.i - 1) % 12 + 1) = any(kb.bd) then kb.a[case when (b.i - 1) / 12 = b.y then bln(t1.kd, t1.ada, ((b.i - 1) % 12 + 1)) else bln(t0.kd, t0.ada, ((b.i - 1) % 12 + 1)) end] end]::text[] kdm,
      coalesce(case when ((b.i - 1) / 12) * 100 + ((b.i - 1) % 12 + 1) = any(kb.bd) then case when (b.i - 1) / 12 = b.y then bln(t1.daya, t1.ada, ((b.i - 1) % 12 + 1)) else bln(t0.daya, t0.ada, ((b.i - 1) % 12 + 1)) end end, case when ((b.i - 2) / 12) * 100 + ((b.i - 2) % 12 + 1) = any(kb.bd) then case when (b.i - 2) / 12 = b.y then bln(t1.daya, t1.ada, ((b.i - 2) % 12 + 1)) else bln(t0.daya, t0.ada, ((b.i - 2) % 12 + 1)) end end, case when ((b.i - 3) / 12) * 100 + ((b.i - 3) % 12 + 1) = any(kb.bd) then case when (b.i - 3) / 12 = b.y then bln(t1.daya, t1.ada, ((b.i - 3) % 12 + 1)) else bln(t0.daya, t0.ada, ((b.i - 3) % 12 + 1)) end end, case when ((b.i - 4) / 12) * 100 + ((b.i - 4) % 12 + 1) = any(kb.bd) then case when (b.i - 4) / 12 = b.y then bln(t1.daya, t1.ada, ((b.i - 4) % 12 + 1)) else bln(t0.daya, t0.ada, ((b.i - 4) % 12 + 1)) end end, case when ((b.i - 5) / 12) * 100 + ((b.i - 5) % 12 + 1) = any(kb.bd) then case when (b.i - 5) / 12 = b.y then bln(t1.daya, t1.ada, ((b.i - 5) % 12 + 1)) else bln(t0.daya, t0.ada, ((b.i - 5) % 12 + 1)) end end, case when ((b.i - 6) / 12) * 100 + ((b.i - 6) % 12 + 1) = any(kb.bd) then case when (b.i - 6) / 12 = b.y then bln(t1.daya, t1.ada, ((b.i - 6) % 12 + 1)) else bln(t0.daya, t0.ada, ((b.i - 6) % 12 + 1)) end end) dy
    from b
    left join pakai_paska_th t1 on t1.idpel = b.idpel and t1.tahun = b.y
    left join pakai_paska_th t0 on t0.idpel = b.idpel and t0.tahun = b.y - 1
    cross join kb),
  src as materialized (
    select b.*, a.kwh, a.jnm, a.kdm, a.dy, a.tarif, a.ada_th,
           a.kwh[7]::float8 k1, a.kwh[8]::float8 k2, a.kwh[9]::float8 k3, a.kwh[10]::float8 k4, a.kwh[11]::float8 k5, a.kwh[12]::float8 k6,
           a.jnm[7]::float8 j1, a.jnm[8]::float8 j2, a.jnm[9]::float8 j3, a.jnm[10]::float8 j4, a.jnm[11]::float8 j5, a.jnm[12]::float8 j6,
           a.kdm[7] d1, a.kdm[8] d2, a.kdm[9] d3, a.kdm[10] d4, a.kdm[11] d5, a.kdm[12] d6,
           f_paska_sev(a.kdm[7]) v1, f_paska_sev(a.kdm[8]) v2, f_paska_sev(a.kdm[9]) v3,
           f_paska_sev(a.kdm[10]) v4, f_paska_sev(a.kdm[11]) v5, f_paska_sev(a.kdm[12]) v6
    from b join a using (id_p2tl)),
  c1_ as (select src.*, (coalesce(j1, 0) + coalesce(j2, 0) + coalesce(j3, 0) + coalesce(j4, 0) + coalesce(j5, 0) + coalesce(j6, 0))::float8 sj_, ((j1 is not null)::int + (j2 is not null)::int + (j3 is not null)::int + (j4 is not null)::int + (j5 is not null)::int + (j6 is not null)::int) nj_ from src),
  c2_ as materialized (select c1_.*, coalesce(j1 >= 720 and j1 >= 5 * greatest(coalesce((sj_ - j1) / nullif(nj_ - 1, 0), j1), 1), false) p1, coalesce(j2 >= 720 and j2 >= 5 * greatest(coalesce((sj_ - j2) / nullif(nj_ - 1, 0), j2), 1), false) p2, coalesce(j3 >= 720 and j3 >= 5 * greatest(coalesce((sj_ - j3) / nullif(nj_ - 1, 0), j3), 1), false) p3, coalesce(j4 >= 720 and j4 >= 5 * greatest(coalesce((sj_ - j4) / nullif(nj_ - 1, 0), j4), 1), false) p4, coalesce(j5 >= 720 and j5 >= 5 * greatest(coalesce((sj_ - j5) / nullif(nj_ - 1, 0), j5), 1), false) p5, coalesce(j6 >= 720 and j6 >= 5 * greatest(coalesce((sj_ - j6) / nullif(nj_ - 1, 0), j6), 1), false) p6 from c1_),
  c3_ as materialized (select c2_.*,
      (case when (not p1 and k1 is not null) then k1 else 0 end + case when (not p2 and k2 is not null) then k2 else 0 end + case when (not p3 and k3 is not null) then k3 else 0 end) / nullif((not p1 and k1 is not null)::int + (not p2 and k2 is not null)::int + (not p3 and k3 is not null)::int, 0) w0,
      (case when (not p4 and k4 is not null) then k4 else 0 end + case when (not p5 and k5 is not null) then k5 else 0 end + case when (not p6 and k6 is not null) then k6 else 0 end) / nullif((not p4 and k4 is not null)::int + (not p5 and k5 is not null)::int + (not p6 and k6 is not null)::int, 0) w1,
      ((not p1 and k1 is not null)::int + (not p2 and k2 is not null)::int + (not p3 and k3 is not null)::int) c0,
      ((not p4 and k4 is not null)::int + (not p5 and k5 is not null)::int + (not p6 and k6 is not null)::int) c1,
      (coalesce(not p4 and k4 = 0, false)::int + coalesce(not p5 and k5 = 0, false)::int + coalesce(not p6 and k6 = 0, false)::int) nol,
      (case when (not p4 and j4 is not null) then j4 else 0 end + case when (not p5 and j5 is not null) then j5 else 0 end + case when (not p6 and j6 is not null) then j6 else 0 end) / nullif((not p4 and j4 is not null)::int + (not p5 and j5 is not null)::int + (not p6 and j6 is not null)::int, 0) jn,
      (p4 or p5 or p6) lonjak,
      coalesce((not p4 and j4 > 2160) or (not p5 and j5 > 2160) or (not p6 and j6 > 2160), false) dcek,
      greatest(v4, v5, v6) sev,
      case when v6 is not null and v6 = greatest(v4, v5, v6) then d6 when v5 is not null and v5 = greatest(v4, v5, v6) then d5 when v4 is not null then d4 end kode
    from c2_),
  cr as (
    select c3_.*,
      case when c1 < 2 then 'na' when nol >= 2 then 'nol2' when nol = 1 then 'nol1'
           when c0 < 2 then 'na' when coalesce(w0, 0) = 0 then 'stabil'
           when w1 <= w0 * 0.5 then 't50' when w1 <= w0 * 0.8 then 't20' when w1 >= w0 * 1.2 then 'naik' else 'stabil' end kw_b,
      case when dcek then 'cek' when jn is null then 'na' when jn < 20 then 'lt20' when jn < 40 then '20-40' when jn < 400 then '40-400'
           when jn < 500 then '400-500' when jn < 720 then '500-720' else 'ge720' end jn_b,
      case sev when 40 then 'K' when 39 then 'A' when 38 then 'B' when 37 then 'C' when 36 then 'H' when 35 then 'J' when 30 then 'N' when 29 then 'F' when 28 then 'D' when 27 then 'M' when 26 then 'E' when 25 then '1' when 24 then 'I' when 23 then 'L' when 22 then '7' when 21 then '3' when 20 then 'W' when 19 then 'U' when 10 then '2' when 0 then 'normal' when 5 then 'lain' else 'na' end kd_b
    from c3_)
  select cr.id_p2tl, cr.idpel, cr.tgl, cr.gol, cr.gol <> 'Sesuai', cr.rupiah_ts, cr.ts_wajar,
         coalesce(cr.tarif, d.tarif), coalesce(cr.dy, d.daya), cr.th,
         case when cr.mk ~ '^[A-Z][A-Z .&/-]*$' and cr.mk not like 'PILIH%' then cr.mk end,
         cr.kwh, cr.jnm, cr.kdm,
         round(cr.w0::numeric, 1), round(cr.w1::numeric, 1), round(cr.jn::numeric, 1), cr.nol, cr.lonjak, cr.dcek, cr.kode,
         case when not cr.ada_th and not exists (select 1 from pakai_paska_th q where q.idpel = cr.idpel) then 'dpm0' else cr.kw_b end,
         cr.jn_b, cr.kd_b,
         case when cr.th is null then 'na' when cr.th <= 2012 then 'le2012' when cr.th <= 2018 then '2013-2018' else 'ge2019' end,
         f_paska_dy_b(coalesce(cr.dy, d.daya))
  from cr left join dil d on d.idpel = cr.idpel;
  get diagnostics n = row_count;
  analyze pola_paska;
  return n;
end $fn$;

create or replace function f_refresh_calon_paska_internal()
returns integer language plpgsql security definer set search_path = public
set statement_timeout = '120s' set work_mem = '64MB' set enable_mergejoin = 'off' set jit = off as $fn$
declare n int; v_a int; v_i int; v_mb int; v_al text; i int; v_bn numeric; v_bt numeric;
  ek text[] := '{}'; ej text[] := '{}'; ed text[] := '{}'; ev text[] := '{}'; v_sql text;
begin
  -- bobot dari pola pemeriksaan (kelipatan hit rate x 10, dibatasi 5–35; 0 bila < 10 temuan atau tidak di atas rata-rata)
  delete from bobot_paska where true;
  select count(*), count(*) filter (where temuan) into v_bn, v_bt from pola_paska;
  if v_bn > 0 and v_bt > 0 then
    insert into bobot_paska (dim, b, n, t, lift, bobot)
    select x.dim, x.b, x.n, x.t, round((x.t::numeric / x.n) / (v_bt / v_bn), 2),
           case when x.b in ('na', 'cek', 'dpm0') or x.t < 10 or (x.t::numeric / x.n) / (v_bt / v_bn) <= 1 then 0
                else least(35, greatest(5, round((x.t::numeric / x.n) / (v_bt / v_bn) * 10)))::int end
    from (
      select 'kw' dim, kw_b b, count(*) n, count(*) filter (where temuan) t from pola_paska group by 2
      union all select 'jn', jn_b, count(*), count(*) filter (where temuan) from pola_paska group by 2
      union all select 'kd', kd_b, count(*), count(*) filter (where temuan) from pola_paska group by 2
      union all select 'th', th_b, count(*), count(*) filter (where temuan) from pola_paska group by 2
      union all select 'dy', dy_b, count(*), count(*) filter (where temuan) from pola_paska group by 2
      union all select 'lonjak', 'ya', count(*), count(*) filter (where temuan) from pola_paska where lonjak) x
    where x.n > 0;
  end if;

  delete from calon_paska where true;
  select max(blth) into v_a from bulan_data where dataset = 'paska' and status = 'ok';
  insert into calon_paska_info (id, a, dibuat) values (1, v_a, now())
    on conflict (id) do update set a = excluded.a, dibuat = excluded.dibuat, n_lonjak = null, n_cek = null;
  if v_a is null then return 0; end if;

  -- ekspresi 6 bulan DPM terakhir (1..3 pembanding, 4..6 jendela); bulan yang belum diunggah = null
  v_i := (v_a / 100) * 12 + v_a % 100 - 1;
  for i in 1..6 loop
    v_mb := ((v_i - (6 - i)) / 12) * 100 + (v_i - (6 - i)) % 12 + 1;
    if exists (select 1 from bulan_data where dataset = 'paska' and status = 'ok' and blth = v_mb) then
      v_al := case when v_mb / 100 = v_a / 100 then 't1' else 't0' end;
      ek := ek || format('bln(%1$s.kwh, %1$s.ada, %2$s)::float8 k%3$s', v_al, v_mb % 100, i);
      ej := ej || format('bln(%1$s.jn, %1$s.ada, %2$s)::float8 j%3$s', v_al, v_mb % 100, i);
      ed := ed || format('kb.a[bln(%1$s.kd, %1$s.ada, %2$s)] d%3$s', v_al, v_mb % 100, i);
      ev := ev || format('kb.s[bln(%1$s.kd, %1$s.ada, %2$s)] v%3$s', v_al, v_mb % 100, i);
    else
      ek := ek || format('null::float8 k%s', i); ej := ej || format('null::float8 j%s', i);
      ed := ed || format('null::text d%s', i); ev := ev || format('null::int v%s', i);
    end if;
  end loop;

  v_sql := format($q$
    insert into calon_paska (idpel, tarif, daya, w0, w1, nol, jn, lonjak, data_cek, kode, th, kw_b, jn_b, kd_b, th_b, dy_b, periksa_tgl, periksa_gol, skor, merk)
    with kb as materialized (select * from f_paska_kode()),
    src as materialized (
      select t1.idpel, t1.tarif, t1.daya[%3$s] dy, %4$s, %5$s, %6$s, %7$s
      from pakai_paska_th t1
      left join pakai_paska_th t0 on t0.idpel = t1.idpel and t0.tahun = %2$s
      cross join kb
      where t1.tahun = %1$s and t1.ada & %8$s <> 0),
    c1_ as (select src.*, (coalesce(j1, 0) + coalesce(j2, 0) + coalesce(j3, 0) + coalesce(j4, 0) + coalesce(j5, 0) + coalesce(j6, 0))::float8 sj_, ((j1 is not null)::int + (j2 is not null)::int + (j3 is not null)::int + (j4 is not null)::int + (j5 is not null)::int + (j6 is not null)::int) nj_ from src),
  c2_ as materialized (select c1_.*, coalesce(j1 >= 720 and j1 >= 5 * greatest(coalesce((sj_ - j1) / nullif(nj_ - 1, 0), j1), 1), false) p1, coalesce(j2 >= 720 and j2 >= 5 * greatest(coalesce((sj_ - j2) / nullif(nj_ - 1, 0), j2), 1), false) p2, coalesce(j3 >= 720 and j3 >= 5 * greatest(coalesce((sj_ - j3) / nullif(nj_ - 1, 0), j3), 1), false) p3, coalesce(j4 >= 720 and j4 >= 5 * greatest(coalesce((sj_ - j4) / nullif(nj_ - 1, 0), j4), 1), false) p4, coalesce(j5 >= 720 and j5 >= 5 * greatest(coalesce((sj_ - j5) / nullif(nj_ - 1, 0), j5), 1), false) p5, coalesce(j6 >= 720 and j6 >= 5 * greatest(coalesce((sj_ - j6) / nullif(nj_ - 1, 0), j6), 1), false) p6 from c1_),
  c3_ as materialized (select c2_.*,
      (case when (not p1 and k1 is not null) then k1 else 0 end + case when (not p2 and k2 is not null) then k2 else 0 end + case when (not p3 and k3 is not null) then k3 else 0 end) / nullif((not p1 and k1 is not null)::int + (not p2 and k2 is not null)::int + (not p3 and k3 is not null)::int, 0) w0,
      (case when (not p4 and k4 is not null) then k4 else 0 end + case when (not p5 and k5 is not null) then k5 else 0 end + case when (not p6 and k6 is not null) then k6 else 0 end) / nullif((not p4 and k4 is not null)::int + (not p5 and k5 is not null)::int + (not p6 and k6 is not null)::int, 0) w1,
      ((not p1 and k1 is not null)::int + (not p2 and k2 is not null)::int + (not p3 and k3 is not null)::int) c0,
      ((not p4 and k4 is not null)::int + (not p5 and k5 is not null)::int + (not p6 and k6 is not null)::int) c1,
      (coalesce(not p4 and k4 = 0, false)::int + coalesce(not p5 and k5 = 0, false)::int + coalesce(not p6 and k6 = 0, false)::int) nol,
      (case when (not p4 and j4 is not null) then j4 else 0 end + case when (not p5 and j5 is not null) then j5 else 0 end + case when (not p6 and j6 is not null) then j6 else 0 end) / nullif((not p4 and j4 is not null)::int + (not p5 and j5 is not null)::int + (not p6 and j6 is not null)::int, 0) jn,
      (p4 or p5 or p6) lonjak,
      coalesce((not p4 and j4 > 2160) or (not p5 and j5 > 2160) or (not p6 and j6 > 2160), false) dcek,
      greatest(v4, v5, v6) sev,
      case when v6 is not null and v6 = greatest(v4, v5, v6) then d6 when v5 is not null and v5 = greatest(v4, v5, v6) then d5 when v4 is not null then d4 end kode
    from c2_),
  cr as (
    select c3_.*,
      case when c1 < 2 then 'na' when nol >= 2 then 'nol2' when nol = 1 then 'nol1'
           when c0 < 2 then 'na' when coalesce(w0, 0) = 0 then 'stabil'
           when w1 <= w0 * 0.5 then 't50' when w1 <= w0 * 0.8 then 't20' when w1 >= w0 * 1.2 then 'naik' else 'stabil' end kw_b,
      case when dcek then 'cek' when jn is null then 'na' when jn < 20 then 'lt20' when jn < 40 then '20-40' when jn < 400 then '40-400'
           when jn < 500 then '400-500' when jn < 720 then '500-720' else 'ge720' end jn_b,
      case sev when 40 then 'K' when 39 then 'A' when 38 then 'B' when 37 then 'C' when 36 then 'H' when 35 then 'J' when 30 then 'N' when 29 then 'F' when 28 then 'D' when 27 then 'M' when 26 then 'E' when 25 then '1' when 24 then 'I' when 23 then 'L' when 22 then '7' when 21 then '3' when 20 then 'W' when 19 then 'U' when 10 then '2' when 0 then 'normal' when 5 then 'lain' else 'na' end kd_b
    from c3_),
    lp as (select distinct on (idpel) idpel, tgl, gol from pemeriksaan where tgl is not null and idpel is not null order by idpel, tgl desc),
    h as (
      select cr.*, d.tahun_tera th, coalesce(cr.tarif, d.tarif) tr, coalesce(cr.dy, d.daya) dya, lp.tgl, lp.gol, nullif(upper(trim(d.merk)), '') mrk,
             case when d.tahun_tera is null then 'na' when d.tahun_tera <= 2012 then 'le2012' when d.tahun_tera <= 2018 then '2013-2018' else 'ge2019' end th_b
      from cr left join dil d on d.idpel = cr.idpel left join lp on lp.idpel = cr.idpel)
    select h.idpel, h.tr, h.dya, round(h.w0::numeric, 1), round(h.w1::numeric, 1), h.nol, round(h.jn::numeric, 1), h.lonjak, h.dcek, h.kode, h.th,
           h.kw_b, h.jn_b, h.kd_b, h.th_b, f_paska_dy_b(h.dya), h.tgl, h.gol,
           case when h.dcek then 0 else least(100, coalesce(b1.bobot, 0) + coalesce(b2.bobot, 0) + coalesce(b3.bobot, 0) + coalesce(b4.bobot, 0)
             + coalesce(b5.bobot, 0) + case when h.lonjak then coalesce(b6.bobot, 0) else 0 end) end, h.mrk
    from h
    left join bobot_paska b1 on b1.dim = 'kw' and b1.b = h.kw_b
    left join bobot_paska b2 on b2.dim = 'jn' and b2.b = h.jn_b
    left join bobot_paska b3 on b3.dim = 'kd' and b3.b = h.kd_b
    left join bobot_paska b4 on b4.dim = 'th' and b4.b = h.th_b
    left join bobot_paska b5 on b5.dim = 'dy' and b5.b = f_paska_dy_b(h.dya)
    left join bobot_paska b6 on b6.dim = 'lonjak' and b6.b = 'ya' $q$,
    v_a / 100, v_a / 100 - 1, v_a % 100,
    array_to_string(ek, ', '), array_to_string(ej, ', '), array_to_string(ed, ', '), array_to_string(ev, ', '),
    1 << (v_a % 100 - 1));
  execute v_sql;
  get diagnostics n = row_count;
  update calon_paska_info set n_lonjak = (select count(*) from calon_paska where lonjak),
                              n_cek = (select count(*) from calon_paska where data_cek) where id = 1;
  analyze calon_paska;
  return n;
end $fn$;

create or replace function f_paska_lolos(p jsonb, w0 real, w1 real, nol int, jn real, jn_b text, kd_b text, daya int, th int, tgl date)
returns boolean language sql immutable as $$
  select (p->>'turun_min' is null or (w0 > 0 and (w0 - w1) / w0 * 100 >= (p->>'turun_min')::numeric))
     and (p->>'nol_min' is null or coalesce(nol, 0) >= (p->>'nol_min')::int)
     and (p->>'jn_max' is null or jn < (p->>'jn_max')::numeric)
     and (p->>'jn_min' is null or jn >= (p->>'jn_min')::numeric)
     and (p->>'jn720' is null or jn_b = 'ge720')
     and (p->>'kd_ab' is null or kd_b in ('K', 'A', 'B', 'C', 'H', 'J', 'N', 'F', 'D', 'M', 'E', '1', 'I', 'L', '7', '3', 'W', 'U'))
     and (p->>'huruf' is null or kd_b in ('K', 'A', 'B', 'C', 'H', 'J', 'N', 'F', 'D', 'M', 'E', '1', 'I', 'L', '7', '3', 'W', 'U'))
     and (p->'kode' is null or kd_b = any (array(select jsonb_array_elements_text(p->'kode'))))
     and (p->>'daya_max' is null or daya <= (p->>'daya_max')::int)
     and (p->>'th_max' is null or th <= (p->>'th_max')::int)
     and (p->>'belum_bulan' is null or tgl is null or tgl < current_date - make_interval(months => (p->>'belum_bulan')::int))
$$;

create or replace function f_pola_paska_daftar(p_from date, p_to date, p_f jsonb default '{}'::jsonb, p_limit int default 300)
returns json language plpgsql stable security definer set search_path = public set statement_timeout = '60s' as $fn$
declare r json;
begin
  perform guard();
  with d as (
    select p.* from pola_paska p
    where p.tgl between p_from and p_to
      and (p_f->>'gol' is null or not p.temuan or p.gol = p_f->>'gol')
      and (p_f->>'kw_b' is null or p.kw_b = p_f->>'kw_b')
      and (p_f->>'jn_b' is null or p.jn_b = p_f->>'jn_b')
      and (p_f->>'kd_b' is null or p.kd_b = p_f->>'kd_b')
      and (p_f->>'th_b' is null or p.th_b = p_f->>'th_b')
      and (p_f->>'dy_b' is null or p.dy_b = p_f->>'dy_b')
      and (p_f->>'lonjak' is null or p.lonjak = (p_f->>'lonjak')::boolean)
      and (p_f->>'temuan' is null or p.temuan = (p_f->>'temuan')::boolean)
      and (p_f->>'kw_turun' is null or (p.kw_b in ('t20', 't50', 'nol1', 'nol2')) = (p_f->>'kw_turun')::boolean)
      and (p_f->>'jn_tinggi' is null or (p.jn_b in ('500-720', 'ge720')) = (p_f->>'jn_tinggi')::boolean)
      and (p_f->>'kd_ab' is null or (p.kd_b in ('K', 'A', 'B', 'C', 'H', 'J', 'N', 'F', 'D', 'M', 'E', '1', 'I', 'L', '7', '3', 'W', 'U')) = (p_f->>'kd_ab')::boolean)
      and (p_f->>'merk_b' is null
           or (p_f->>'merk_b' = 'na' and p.merk is null)
           or (p_f->>'merk_b' = 'LAINNYA' and p.merk is not null and not (p.merk in (select jsonb_array_elements_text(coalesce(p_f->'top', '[]')))))
           or p.merk = p_f->>'merk_b'))
  select json_build_object(
    'total', (select count(*) from d),
    'temuan', (select count(*) from d where temuan),
    'rows', (select coalesce(json_agg(x), '[]') from (
        select d.idpel, dl.nama, dl.gardu, dl.kecamatan, d.tgl, d.gol, d.rupiah_ts, d.ts_wajar, d.kw_b, d.w0, d.w1, d.nol, d.jn, d.jn_b,
               d.kode, d.kd_b, d.th, d.merk, d.daya, d.tarif, d.lonjak, d.data_cek
        from d left join dil dl on dl.idpel = d.idpel
        order by d.temuan desc, d.tgl desc limit greatest(1, least(p_limit, 2000))) x)
  ) into r;
  return r;
end $fn$;

create or replace function f_calon_paska_bobot(p jsonb default '{}'::jsonb)
returns json language plpgsql stable security definer set search_path = public set statement_timeout = '60s' as $fn$
declare r json; v_cek boolean;
begin
  perform guard();
  v_cek := p ?| array['turun_min', 'nol_min', 'jn_max', 'jn_min', 'jn720', 'kd_ab', 'huruf', 'kode', 'daya_max', 'th_max'];
  with u as (
    select q.temuan, q.data_cek,
      case when q.data_cek then 0 else least(100, coalesce(b1.bobot, 0) + coalesce(b2.bobot, 0) + coalesce(b3.bobot, 0) + coalesce(b4.bobot, 0)
        + coalesce(b5.bobot, 0) + case when q.lonjak then coalesce(b6.bobot, 0) else 0 end) end skor,
      case when not v_cek then null else f_paska_lolos(p - 'belum_bulan', q.w0, q.w1, q.nol, q.jn, q.jn_b, q.kd_b, q.daya, q.th, null) end lolos
    from pola_paska q
    left join bobot_paska b1 on b1.dim = 'kw' and b1.b = q.kw_b
    left join bobot_paska b2 on b2.dim = 'jn' and b2.b = q.jn_b
    left join bobot_paska b3 on b3.dim = 'kd' and b3.b = q.kd_b
    left join bobot_paska b4 on b4.dim = 'th' and b4.b = q.th_b
    left join bobot_paska b5 on b5.dim = 'dy' and b5.b = q.dy_b
    left join bobot_paska b6 on b6.dim = 'lonjak' and b6.b = 'ya')
  select json_build_object(
    'bobot', (select coalesce(json_agg(bp order by bp.dim, bp.bobot desc), '[]') from bobot_paska bp),
    'pola_n', (select count(*) from pola_paska), 'pola_t', (select count(*) from pola_paska where temuan),
    'uji', (select coalesce(json_agg(x order by x.urut), '[]') from (
        select case when data_cek then 'Data tidak wajar (tanpa skor)' when skor >= 60 then 'Tinggi (≥60)' when skor >= 35 then 'Sedang (35–59)'
                    when skor > 0 then 'Rendah (1–34)' else 'Tanpa tanda (0)' end band,
               case when data_cek then 5 when skor >= 60 then 1 when skor >= 35 then 2 when skor > 0 then 3 else 4 end urut,
               count(*) n, count(*) filter (where temuan) t from u group by 1, 2) x),
    'uji_cek', case when v_cek then (select json_build_object('n', count(*), 't', count(*) filter (where temuan)) from u where lolos) end
  ) into r;
  return r;
end $fn$;

create or replace function f_profil_paska(p_idpel text)
returns json language plpgsql stable security definer set search_path = public as $fn$
declare r json; q text := trim(coalesce(p_idpel, ''));
begin
  perform guard();
  if q = '' then return null; end if;
  select json_build_object(
    'idpel', q,
    'dil', (select row_to_json(x) from (
        select d.idpel, d.nama, d.alamat, d.tarif, d.daya, d.layanan, d.status, d.gardu, d.kelurahan, d.kecamatan,
               d.merk, d.tahun_tera, d.tgl_nyala, round(d.lat::numeric, 6) lat, round(d.lon::numeric, 6) lon
        from dil d where d.idpel = q) x),
    'pakai', (select coalesce(json_agg(x order by x.blth), '[]') from (
        select t.tahun * 100 + g blth, t.kwh[g] kwh, t.jn[g] jn, t.daya[g] daya, kb.a[t.kd[g]] kd, t.tarif
        from pakai_paska_th t cross join generate_series(1, 12) g cross join f_paska_kode() kb
        where t.idpel = q and t.ada & (1 << (g - 1)) <> 0) x),
    'bulan', (select coalesce(json_agg(blth order by blth), '[]') from bulan_data where dataset = 'paska' and status = 'ok'),
    'ada_pra', exists (select 1 from pakai_pra_th where idpel = q),
    'periksa', (select coalesce(json_agg(x order by x.tgl), '[]') from (
        select tgl, gol, update_status, kwh_ts, rupiah_ts, ts_wajar, trim(petugas) petugas, regu, pemutusan, catatan, jenislayanan, merk_meter, tahun_meter
        from pemeriksaan where idpel = q) x),
    'calon', (select row_to_json(x) from (
        select skor, w0, w1, nol, jn, lonjak, data_cek, kode, kw_b, jn_b, kd_b, th_b, dy_b from calon_paska where idpel = q) x),
    'info', (select row_to_json(i) from calon_paska_info i limit 1)
  ) into r;
  return r;
end $fn$;

create or replace function f_calon_paska(p jsonb default '{}'::jsonb)
returns json language plpgsql stable security definer set search_path = public
set statement_timeout = '60s' set work_mem = '32MB' as $fn$
declare r json; v_cek boolean; v_dil boolean;
begin
  perform guard();
  v_cek := p ?| array['turun_min', 'nol_min', 'jn_max', 'jn_min', 'jn720', 'kd_ab', 'huruf', 'kode', 'daya_max', 'th_max', 'belum_bulan', 'pola'];
  v_dil := p ?| array['kec', 'gardu', 'q'];
  with c as materialized (
    select c.*, case when not v_cek then null
                     else f_paska_lolos(p, c.w0, c.w1, c.nol, c.jn, c.jn_b, c.kd_b, c.daya, c.th, c.periksa_tgl)
                          and (p->>'pola' is null or exists (select 1 from pola_to_anggota a where a.pola_id = (p->>'pola')::bigint and a.idpel = c.idpel)) end lolos
    from calon_paska c
    where (p->>'kategori' is null or (p->>'kategori' = 'tinggi' and c.skor >= 60) or (p->>'kategori' = 'sedang' and c.skor between 35 and 59)
           or (p->>'kategori' = 'ada' and c.skor > 0) or (p->>'kategori' = 'cek' and c.data_cek))
      and (p->>'tarif' is null or c.tarif like (p->>'tarif') || '%')
      and (not v_dil or exists (
        select 1 from dil d where d.idpel = c.idpel
          and (p->>'kec' is null or d.kecamatan = p->>'kec')
          and (p->>'gardu' is null or d.gardu ilike '%' || (p->>'gardu') || '%')
          and (p->>'q' is null or c.idpel like (p->>'q') || '%' or d.nama ilike '%' || (p->>'q') || '%'))
        or (p->>'q' is not null and p->>'kec' is null and p->>'gardu' is null and c.idpel like (p->>'q') || '%'))),
  hit as (
    select count(*) n, count(*) filter (where lolos) lolos, count(*) filter (where skor >= 60) tinggi,
           count(*) filter (where skor between 35 and 59) sedang, count(*) filter (where data_cek) dcek from c),
  hal as (
    select * from c where not coalesce((p->>'hanya_lolos')::boolean, false) or lolos
    order by lolos desc nulls last, data_cek, skor desc, idpel
    limit greatest(1, least(coalesce((p->>'limit')::int, 50), 5000)) offset greatest(0, coalesce((p->>'offset')::int, 0)))
  select json_build_object(
    'n_all', (select count(*) from calon_paska),
    'n', h.n,
    'total', case when coalesce((p->>'hanya_lolos')::boolean, false) then h.lolos else h.n end,
    'lolos', h.lolos, 'tinggi', h.tinggi, 'sedang', h.sedang, 'n_cek', h.dcek,
    'cek', v_cek,
    'info', (select row_to_json(i) from calon_paska_info i limit 1),
    'dpm', (select coalesce(json_agg(json_build_array(blth, n) order by blth), '[]') from bulan_data where dataset = 'paska' and status = 'ok'),
    'rows', (select coalesce(json_agg(x order by x.lolos desc nulls last, x.data_cek, x.skor desc, x.idpel), '[]') from (
        select s.idpel, d.nama, d.alamat, s.tarif, s.daya, d.gardu, d.kelurahan, d.kecamatan, d.merk, round(d.lat::numeric, 6) lat, round(d.lon::numeric, 6) lon,
               s.skor, s.lolos, s.w0, s.w1, s.nol, s.jn, s.lonjak, s.data_cek, s.kode, s.th,
               s.kw_b, s.jn_b, s.kd_b, s.th_b, s.dy_b, s.periksa_tgl, s.periksa_gol
        from hal s left join dil d on d.idpel = s.idpel) x)
  ) into r from hit h;
  return r;
end $fn$;

-- ---------- 2. Prabayar: Clear Tamper ----------

-- Clear Tamper dari deret 12 bulan (ctm = jumlah CT per bulan, null = bulan CT belum diunggah;
-- tok = kWh token per bulan, null = OLAP belum diunggah, 0 = tidak membeli).
-- kat: na (tidak ada data CT) · tanpa (tidak ada CT) · kurang (data token sebelum/sesudah CT kurang dari 2 bulan, atau sebelum CT tidak beli)
--      · tidakbeli (sesudah CT tidak membeli) · t50 (turun ≥50%) · t20 (turun 20–50%) · stabil (stabil / naik)
create or replace function f_ct_seri(ctm smallint[], tok int[], out ct12 int, out m int, out sebelum numeric, out sesudah numeric, out kat text)
language plpgsql immutable parallel safe as $$
declare i int; nada int; nb int := 0; na int := 0; sb numeric := 0; sa numeric := 0; nt int := coalesce(array_length(tok, 1), 0);
begin
  if ctm is null then kat := 'na'; return; end if;
  select sum(v), max(o) filter (where v > 0), count(v) into ct12, m, nada from unnest(ctm) with ordinality u(v, o);
  if nada = 0 then ct12 := null; kat := 'na'; return; end if;
  ct12 := coalesce(ct12, 0);
  if m is null then kat := 'tanpa'; return; end if;
  for i in greatest(1, m - 3) .. m - 1 loop
    if i <= nt and tok[i] is not null then nb := nb + 1; sb := sb + tok[i]; end if;
  end loop;
  for i in m + 1 .. least(nt, m + 3) loop
    if tok[i] is not null then na := na + 1; sa := sa + tok[i]; end if;
  end loop;
  if nb >= 2 then sebelum := sb / nb; end if;
  if na >= 2 then sesudah := sa / na; end if;
  kat := case when sebelum is null or sesudah is null or sebelum = 0 then 'kurang'
              when sesudah = 0 then 'tidakbeli' when sesudah <= sebelum * 0.5 then 't50' when sesudah <= sebelum * 0.8 then 't20' else 'stabil' end;
end $$;

-- Kondisi Clear Tamper pelanggan prabayar saat ini: 12 bulan berakhir di bulan terakhir data CT atau OLAP (mana yang lebih baru).
-- Hanya pelanggan yang punya CT dalam 12 bulan itu (±4 rb), jadi ringan untuk dipanggil per permintaan.
create or replace function f_ct_pra_kini()
returns table (idpel text, ct_12bln int, ct_akhir int, tok_sebelum numeric, tok_sesudah numeric, ct_turun numeric, ct_kat text)
language plpgsql stable security definer set search_path = public as $fn$
#variable_conflict use_column
declare v_c int; v_a int; v_e int; v_i int;
begin
  select max(blth) into v_c from clear_tamper;
  if v_c is null then return; end if;
  select max(blth) into v_a from bulan_data where dataset = 'pra' and status = 'ok';
  v_e := greatest(v_c, coalesce(v_a, v_c));
  v_i := (v_e / 100) * 12 + v_e % 100 - 1;
  return query
  with b as materialized (select g, ((v_i - 12 + g) / 12) * 100 + (v_i - 12 + g) % 12 + 1 mb from generate_series(1, 12) g),
  cd as (select distinct blth from clear_tamper),
  od as (select blth from bulan_data where dataset = 'pra' and status = 'ok'),
  pel as materialized (select distinct c.idpel from clear_tamper c join b on b.mb = c.blth where c.jml_ct > 0),
  -- ambil baris token per pelanggan lewat indeks (gabung langsung ke pakai_pra_th memindai seluruh tabel: ±7 dtk di prod)
  tk as materialized (select t.idpel, t.tahun, t.ada, t.kwh from pel cross join lateral (
    select * from pakai_pra_th t where t.idpel = pel.idpel and t.tahun between (select min(mb) / 100 from b) and (select max(mb) / 100 from b) offset 0) t),
  s as (
    select pel.idpel,
      array_agg(case when cd.blth is null then null else coalesce(ct.jml_ct, 0) end order by b.g)::smallint[] ctm,
      array_agg(case when od.blth is null then null when t.ada & (1 << (b.mb % 100 - 1)) <> 0 then round(coalesce(t.kwh[b.mb % 100], 0))::int else 0 end order by b.g) tok,
      array_agg(b.mb order by b.g) mbs
    from pel cross join b
    left join cd on cd.blth = b.mb left join od on od.blth = b.mb
    left join clear_tamper ct on ct.idpel = pel.idpel and ct.blth = b.mb
    left join tk t on t.idpel = pel.idpel and t.tahun = b.mb / 100
    group by pel.idpel)
  select s.idpel, f.ct12, s.mbs[f.m], f.sebelum, f.sesudah,
         case when f.sebelum > 0 and f.sesudah is not null then (f.sebelum - f.sesudah) / f.sebelum * 100 end, f.kat
  from s cross join lateral f_ct_seri(s.ctm, s.tok) f;
end $fn$;

-- RPC kartu Clear Tamper (tab Statistik tanda prabayar): bukti dari pemeriksaan + kondisi saat ini
create or replace function f_ct_pra(p_from date, p_to date, p_gol text default null) returns json
language plpgsql stable security definer set search_path = public set work_mem = '32MB' as $fn$
declare r json;
begin
  perform guard();
  with d as materialized (
    select q.temuan, f.ct12, f.kat from pola_pra q cross join lateral f_ct_seri(q.ctm, q.tok) f
    where q.tgl between p_from and p_to and (p_gol is null or not q.temuan or q.gol = p_gol)),
  k as materialized (select * from f_ct_pra_kini())
  select json_build_object(
    'base', (select json_build_array(count(*), count(*) filter (where temuan)) from d),
    'jml', (select coalesce(json_agg(json_build_array(b, n, t)), '[]') from (
        select case when ct12 is null then 'na' when ct12 = 0 then '0' when ct12 = 1 then '1' when ct12 <= 3 then '2-3' else '4+' end b,
               count(*) n, count(*) filter (where temuan) t from d group by 1) z),
    'turun', (select coalesce(json_agg(json_build_array(kat, n, t)), '[]') from (
        select kat, count(*) n, count(*) filter (where temuan) t from d where ct12 > 0 group by 1) z),
    'kini_jml', (select coalesce(json_agg(json_build_array(b, n)), '[]') from (
        select case when ct_12bln = 1 then '1' when ct_12bln <= 3 then '2-3' else '4+' end b, count(*) n from k where ct_12bln > 0 group by 1) z),
    'kini_turun', (select coalesce(json_agg(json_build_array(ct_kat, n)), '[]') from (
        select ct_kat, count(*) n from k where ct_12bln > 0 group by 1) z),
    'ct_bulan', (select json_build_array(min(blth), max(blth)) from clear_tamper),
    'olap_akhir', (select max(blth) from bulan_data where dataset = 'pra' and status = 'ok')
  ) into r;
  return r;
end $fn$;

create or replace function f_calon_pra(p jsonb default '{}'::jsonb) returns json
language plpgsql stable security definer set search_path to 'public' set statement_timeout to '60s' set work_mem to '32MB' as $function$
declare r json; v_cek boolean; v_dil boolean;
begin
  perform guard();
  v_cek := p ?| array['ct_min', 'vcc', 'turun_min', 'nol_min', 'jn_max', 'th_max', 'olap0', 'belum_bulan', 'pola', 'ct12_min', 'ct_turun'];
  v_dil := p ?| array['kec', 'gardu', 'q'];
  with kt as materialized (select * from f_ct_pra_kini()),
  c as materialized (
    select c.*, kt.ct_12bln, kt.ct_akhir, kt.tok_sebelum, kt.tok_sesudah, kt.ct_turun,
      case p->>'urut' when 'ct' then coalesce(kt.ct_12bln, 0)::numeric when 'ct_turun' then coalesce(kt.ct_turun, -1000) else 0 end urut_v,
      case when not v_cek then null else
        (p->>'ct_min' is null or coalesce(c.ct_n, 0) >= (p->>'ct_min')::int)
        and (p->>'vcc' is null or c.vcc)
        and (p->>'turun_min' is null or (c.w0 > 0 and (c.w0 - c.w1) / c.w0 * 100 >= (p->>'turun_min')::numeric))
        and (p->>'nol_min' is null or coalesce(c.nol, 0) >= (p->>'nol_min')::int or (c.olap0 and (p->>'nol_min')::int <= 3))
        and (p->>'jn_max' is null or c.jn < (p->>'jn_max')::numeric)
        and (p->>'th_max' is null or c.th <= (p->>'th_max')::int)
        and (p->>'olap0' is null or c.olap0)
        and (p->>'belum_bulan' is null or c.periksa_tgl is null or c.periksa_tgl < current_date - make_interval(months => (p->>'belum_bulan')::int))
        and (p->>'ct12_min' is null or coalesce(kt.ct_12bln, 0) >= (p->>'ct12_min')::int)
        and (p->>'ct_turun' is null or kt.ct_turun >= (p->>'ct_turun')::numeric)
        and (p->>'pola' is null or exists (select 1 from pola_to_anggota a where a.pola_id = (p->>'pola')::bigint and a.idpel = c.idpel))
      end lolos
    from calon_pra c left join kt on kt.idpel = c.idpel
    where (p->>'kategori' is null or (p->>'kategori' = 'tinggi' and c.skor >= 60) or (p->>'kategori' = 'sedang' and c.skor between 35 and 59) or (p->>'kategori' = 'ada' and c.skor > 0))
      and (not v_dil or exists (
        select 1 from dil d where d.idpel = c.idpel
          and (p->>'kec' is null or d.kecamatan = p->>'kec')
          and (p->>'gardu' is null or d.gardu ilike '%' || (p->>'gardu') || '%')
          and (p->>'q' is null or c.idpel like (p->>'q') || '%' or d.nama ilike '%' || (p->>'q') || '%')))),
  hit as (
    select count(*) n, count(*) filter (where lolos) lolos, count(*) filter (where skor >= 60) tinggi, count(*) filter (where skor between 35 and 59) sedang from c),
  hal as (
    select * from c where not coalesce((p->>'hanya_lolos')::boolean, false) or lolos
    order by lolos desc nulls last, urut_v desc, skor desc, idpel
    limit greatest(1, least(coalesce((p->>'limit')::int, 50), 5000)) offset greatest(0, coalesce((p->>'offset')::int, 0)))
  select json_build_object(
    'n_all', (select count(*) from calon_pra),
    'n', h.n,
    'total', case when coalesce((p->>'hanya_lolos')::boolean, false) then h.lolos else h.n end,
    'lolos', h.lolos, 'tinggi', h.tinggi, 'sedang', h.sedang,
    'cek', v_cek,
    'info', (select row_to_json(i) from calon_pra_info i limit 1),
    'olap', (select coalesce(json_agg(json_build_array(blth, n) order by blth), '[]') from bulan_data where dataset = 'pra' and status = 'ok'),
    'rows', (select coalesce(json_agg(x order by x.lolos desc nulls last, x.urut_v desc, x.skor desc, x.idpel), '[]') from (
        select s.idpel, d.nama, d.alamat, d.tarif, d.daya, d.gardu, d.kelurahan, d.kecamatan, d.merk, round(d.lat::numeric, 6) lat, round(d.lon::numeric, 6) lon,
               s.skor, s.lolos, s.ct_n, s.ct12, s.vcc, round(s.w0::numeric, 1) w0, round(s.w1::numeric, 1) w1, s.nol, s.olap0, round(s.jn::numeric, 1) jn, s.th,
               s.ct_b, s.tok_b, s.jn_b, s.th_b, s.periksa_tgl, s.periksa_gol,
               s.urut_v, s.ct_12bln, s.ct_akhir, round(s.tok_sebelum, 1) tok_sebelum, round(s.tok_sesudah, 1) tok_sesudah, round(s.ct_turun) ct_turun
        from hal s join dil d on d.idpel = s.idpel) x)
  ) into r from hit h;
  return r;
end $function$;

create or replace function f_calon_pra_bobot(p jsonb default '{}'::jsonb) returns json
language plpgsql stable security definer set search_path to 'public' set statement_timeout to '60s' as $function$
declare r json; v_cek boolean;
begin
  perform guard();
  v_cek := p ?| array['ct_min', 'vcc', 'turun_min', 'nol_min', 'jn_max', 'th_max', 'olap0', 'ct12_min', 'ct_turun'];
  with u as (
    select q.temuan, least(100, coalesce(b1.bobot, 0) + case when q.vcc then coalesce(b2.bobot, 0) else 0 end
      + coalesce(b3.bobot, 0) + coalesce(b4.bobot, 0) + coalesce(b5.bobot, 0)) skor,
      case when not v_cek then null else
        (p->>'ct_min' is null or coalesce(q.ct_n, 0) >= (p->>'ct_min')::int)
        and (p->>'vcc' is null or q.vcc)
        and (p->>'turun_min' is null or (q.w0 > 0 and (q.w0 - q.w1) / q.w0 * 100 >= (p->>'turun_min')::numeric))
        and (p->>'nol_min' is null or (select count(*) from unnest(q.tok[10:12]) z where z = 0) >= (p->>'nol_min')::int or (q.tok_b = 'olap0' and (p->>'nol_min')::int <= 3))
        and (p->>'jn_max' is null or q.jn < (p->>'jn_max')::numeric)
        and (p->>'th_max' is null or q.th <= (p->>'th_max')::int)
        and (p->>'olap0' is null or q.tok_b = 'olap0')
        and (p->>'ct12_min' is null or coalesce(cs.ct12, 0) >= (p->>'ct12_min')::int)
        and (p->>'ct_turun' is null or (cs.sebelum > 0 and cs.sesudah is not null and (cs.sebelum - cs.sesudah) / cs.sebelum * 100 >= (p->>'ct_turun')::numeric))
      end lolos
    from pola_pra q left join lateral (select * from f_ct_seri(q.ctm, q.tok) where p ?| array['ct12_min', 'ct_turun']) cs on true -- dihitung hanya bila ceklis CT 12 bln dipakai
    left join bobot_pra b1 on b1.dim = 'ct' and b1.b = q.ct_b
    left join bobot_pra b2 on b2.dim = 'vcc' and b2.b = 'ya'
    left join bobot_pra b3 on b3.dim = 'tok' and b3.b = q.tok_b
    left join bobot_pra b4 on b4.dim = 'jn' and b4.b = q.jn_b
    left join bobot_pra b5 on b5.dim = 'th' and b5.b = q.th_b)
  select json_build_object(
    'bobot', (select coalesce(json_agg(bp order by bp.dim, bp.bobot desc), '[]') from bobot_pra bp),
    'pola_n', (select count(*) from pola_pra), 'pola_t', (select count(*) from pola_pra where temuan),
    'uji', (select coalesce(json_agg(x order by x.urut), '[]') from (
        select case when skor >= 60 then 'Tinggi (≥60)' when skor >= 35 then 'Sedang (35–59)' when skor > 0 then 'Rendah (1–34)' else 'Tanpa skor (0)' end band,
               case when skor >= 60 then 1 when skor >= 35 then 2 when skor > 0 then 3 else 4 end urut,
               count(*) n, count(*) filter (where temuan) t from u group by 1, 2) x),
    'uji_cek', case when v_cek then (select json_build_object('n', count(*), 't', count(*) filter (where temuan)) from u where lolos) end
  ) into r;
  return r;
end $function$;


-- Profil prabayar: sama dengan v1.9, tanpa kolom DIL "keperluan" (dibuang di v1.11)
create or replace function f_profil_pra(p_idpel text) returns json
language plpgsql stable security definer set search_path to 'public' as $function$
declare r json; q text := trim(coalesce(p_idpel, ''));
begin
  perform guard();
  if q = '' then return null; end if;
  select json_build_object(
    'idpel', q,
    'dil', (select row_to_json(x) from (
        select d.idpel, d.nama, d.alamat, d.tarif, d.daya, d.layanan, d.status, d.gardu, d.kelurahan, d.kecamatan,
               d.merk, d.tahun_tera, d.tgl_nyala, round(d.lat::numeric, 6) lat, round(d.lon::numeric, 6) lon
        from dil d where d.idpel = q) x),
    'pakai', (select coalesce(json_agg(x order by x.blth), '[]') from (
        select t.tahun * 100 + g blth, t.kwh[g] kwh, t.daya[g] daya
        from pakai_pra_th t cross join generate_series(1, 12) g
        where t.idpel = q and t.ada & (1 << (g - 1)) <> 0) x),
    'ada_paska', exists (select 1 from pakai_paska_th where idpel = q),
    'bulan_pra', (select coalesce(json_agg(blth order by blth), '[]') from bulan_data where dataset = 'pra' and status = 'ok'),
    'bulan_ct', (select coalesce(json_agg(b order by b), '[]') from (select distinct blth b from clear_tamper) z),
    'ct', (select coalesce(json_agg(x order by x.blth), '[]') from (
        select blth, jml_ct, user_ct, merk, thn_meter, nomor_meter, tgl_pasang, jml_p2tl, beli_akhir
        from clear_tamper where idpel = q) x),
    'periksa', (select coalesce(json_agg(x order by x.tgl), '[]') from (
        select tgl, gol, update_status, kwh_ts, rupiah_ts, trim(petugas) petugas, regu, pemutusan, catatan, jenislayanan
        from pemeriksaan where idpel = q) x),
    'skor', (select row_to_json(x) from (select blth, jn, kwh, kd, beli, prev_k, skor0 from skor_dasar where idpel = q) x)
  ) into r;
  return r;
end $function$;


-- ---------- Pemakaian ruang database (kartu di Kelola Data) ----------
create or replace function f_ruang() returns json
language plpgsql stable security definer set search_path = public as $fn$
declare r json;
begin
  perform guard();
  with sz as (select c.relname, pg_total_relation_size(c.oid) b from pg_class c join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'public' and c.relkind = 'r')
  select json_build_object(
    'db', pg_database_size(current_database()), 'batas', 500 * 1024 * 1024,
    'grup', json_build_object(
      'pemeriksaan', (select coalesce(sum(b), 0) from sz where relname = 'pemeriksaan'),
      'dil', (select coalesce(sum(b), 0) from sz where relname in ('dil', 'dil_sel', 'dil_sel_h', 'dil_info')),
      'pra', (select coalesce(sum(b), 0) from sz where relname in ('pakai_pra_th', 'stg_pra')),
      'paska', (select coalesce(sum(b), 0) from sz where relname in ('pakai_paska_th', 'stg_paska')),
      'hitung', (select coalesce(sum(b), 0) from sz where relname in ('calon_pra', 'calon_paska', 'pola_pra', 'pola_paska', 'kondisi_pra_kubus',
                 'kondisi_paska_kubus', 'skor_dasar', 'bobot_pra', 'bobot_paska', 'calon_pra_info', 'calon_paska_info', 'pola_to', 'pola_to_anggota')),
      'ts', (select coalesce(sum(b), 0) from sz where relname = 'ts_bayar'),
      'ct', (select coalesce(sum(b), 0) from sz where relname = 'clear_tamper')),
    'tahun', json_build_object(
      'pemeriksaan', (select coalesce(json_agg(json_build_array(th, n) order by th), '[]') from (select extract(year from tgl)::int th, count(*) n from pemeriksaan where tgl is not null group by 1) z),
      'pra', (select coalesce(json_agg(json_build_array(tahun, n) order by tahun), '[]') from (select tahun, count(*) n from pakai_pra_th group by 1) z),
      'paska', (select coalesce(json_agg(json_build_array(tahun, n) order by tahun), '[]') from (select tahun, count(*) n from pakai_paska_th group by 1) z),
      'ts', (select coalesce(json_agg(json_build_array(th, n) order by th), '[]') from (select extract(year from tgl_register)::int th, count(*) n from ts_bayar where tgl_register is not null group by 1) z),
      'ct', (select coalesce(json_agg(json_build_array(th, n) order by th), '[]') from (select blth / 100 th, count(*) n from clear_tamper group by 1) z)),
    'tahun_kini', extract(year from current_date)::int
  ) into r;
  return r;
end $fn$;

-- Hapus satu tahun penuh (khusus admin; tahun berjalan tidak bisa). Tercatat di riwayat unggah.
create or replace function f_hapus_tahun(p_dataset text, p_tahun int) returns integer
language plpgsql security definer set search_path = public as $fn$
declare n int := 0; a date := make_date(p_tahun, 1, 1); z date := make_date(p_tahun + 1, 1, 1);
begin
  if not is_admin() then raise exception 'Akses ditolak: hanya admin'; end if;
  if p_tahun >= extract(year from current_date)::int then raise exception 'Tahun berjalan tidak bisa dihapus per tahun. Pakai hapus per bulan.'; end if;
  if p_dataset = 'pemeriksaan' then delete from pemeriksaan where tgl >= a and tgl < z; get diagnostics n = row_count;
  elsif p_dataset = 'pra' then delete from pakai_pra_th where tahun = p_tahun; get diagnostics n = row_count; delete from bulan_data where dataset = 'pra' and blth / 100 = p_tahun;
  elsif p_dataset = 'paska' then delete from pakai_paska_th where tahun = p_tahun; get diagnostics n = row_count; delete from bulan_data where dataset = 'paska' and blth / 100 = p_tahun;
  elsif p_dataset = 'ts' then delete from ts_bayar where tgl_register >= a and tgl_register < z; get diagnostics n = row_count;
  elsif p_dataset = 'ct' then delete from clear_tamper where blth / 100 = p_tahun; get diagnostics n = row_count;
  else raise exception 'Jenis data tidak dikenal'; end if;
  insert into upload_log (dataset, filename, periode, n_rows, info, uploaded_by)
  values (p_dataset, '(dihapus)', 'tahun ' || p_tahun, -n, '{"hapus": true, "tahun": true}', me_email());
  if p_dataset in ('pemeriksaan', 'pra', 'ct') then perform f_refresh_pola_dan_calon_internal(); end if;
  return n;
end $fn$;

-- DIL: pelanggan BONGKAR/HAPUS yang tidak pernah diperiksa tidak disimpan (dipanggil halaman setelah unggah DIL)
create or replace function f_rapikan_dil() returns integer
language plpgsql security definer set search_path = public as $fn$
declare n int;
begin
  if not can_upload() then raise exception 'Akses ditolak: hanya pengunggah'; end if;
  delete from dil d where d.status in ('BONGKAR', 'HAPUS') and not exists (select 1 from pemeriksaan p where p.idpel = d.idpel);
  get diagnostics n = row_count;
  return n;
end $fn$;

revoke all on function f_ct_seri(smallint[], int[]), f_ct_pra_kini() from public, anon, authenticated;
revoke all on function f_ct_pra(date, date, text), f_ruang(), f_hapus_tahun(text, int), f_rapikan_dil() from public, anon;
grant execute on function f_ct_pra(date, date, text), f_ruang(), f_hapus_tahun(text, int), f_rapikan_dil(),
  f_calon_pra(jsonb), f_calon_pra_bobot(jsonb), f_profil_pra(text), f_calon_paska(jsonb), f_calon_paska_bobot(jsonb),
  f_pola_paska_daftar(date, date, jsonb, int), f_profil_paska(text) to authenticated;

-- hitung ulang pascabayar dengan kode baca per kode
select f_refresh_paska_internal();
select 'v1.11 terpasang' status,
  (select json_object_agg(kd_b, n) from (select kd_b, count(*) n from calon_paska group by 1) z) kode_calon,
  (select json_agg(json_build_array(b, n, t, bobot) order by bobot desc) from bobot_paska where dim = 'kd') bobot_kode;
