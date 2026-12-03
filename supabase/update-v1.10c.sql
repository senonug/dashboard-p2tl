-- =====================================================================
-- Dashboard P2TL UP3 Lenteng Agung — update v1.10c (perbaikan v1.10b)
-- Pencarian "Jadikan contoh" terputus (statement timeout) karena beberapa pencarian berjalan
-- bersamaan. Kini paling banyak 2 pencarian contoh berjalan sekaligus; sisanya langsung ditolak
-- dengan pesan, tidak menumpuk. Hanya f_contoh_cari dan f_pola_to_simpan yang dibuat ulang.
-- Perlu v1.10b sudah terpasang. Aman dijalankan ulang.
-- =====================================================================

create or replace function f_contoh_cari(p jsonb) returns json
language plpgsql security definer set search_path = public as $fn$
begin
  perform guard();
  -- paling banyak 2 pencarian contoh berjalan bersamaan (DB kecil; pencarian menumpuk = semua kena batas 30 dtk)
  if not (pg_try_advisory_xact_lock(7101, 1) or pg_try_advisory_xact_lock(7101, 2)) then
    raise exception 'Server sedang memproses pencarian contoh lain. Coba lagi beberapa detik lagi.';
  end if;
  return f_contoh_inti(p, null);
end $fn$;

create or replace function f_pola_to_simpan(p jsonb) returns json
language plpgsql security definer set search_path = public as $fn$
declare v_id bigint; r jsonb; v_nama text := btrim(coalesce(p->>'nama', ''));
begin
  perform guard();
  if v_nama = '' then raise exception 'Beri nama pola dulu.'; end if;
  if length(v_nama) > 80 then raise exception 'Nama pola terlalu panjang (maks. 80 huruf).'; end if;
  -- paling banyak 2 pencarian contoh berjalan bersamaan (DB kecil; pencarian menumpuk = semua kena batas 30 dtk)
  if not (pg_try_advisory_xact_lock(7101, 1) or pg_try_advisory_xact_lock(7101, 2)) then
    raise exception 'Server sedang memproses pencarian contoh lain. Coba lagi beberapa detik lagi.';
  end if;
  insert into pola_to (layanan, nama, ciri, nilai, min_mirip, dibuat_oleh)
  values (p->>'layanan', v_nama, '{}', '{}', 0, me_email()) returning id into v_id;
  r := f_contoh_inti(p, v_id)::jsonb;
  update pola_to set id_p2tl = r->'contoh'->>'id_p2tl', idpel = r->'contoh'->>'idpel', tgl = (r->'contoh'->>'tgl')::date,
         gol = r->'contoh'->>'gol', ciri = array(select jsonb_array_elements_text(r->'ciri')),
         nilai = (select coalesce(jsonb_object_agg(x, r->'contoh'->'nilai'->x), '{}') from jsonb_array_elements_text(r->'ciri') x where x <> 'bentuk')
                 || case when r->'ciri' ? 'bentuk' then jsonb_build_object('bentuk', r->'contoh'->'seri') else '{}' end,
         min_mirip = (r->>'min')::int, belum = (r->>'belum')::int,
         n_anggota = (r->>'disimpan')::int, uji_n = (r->'uji'->>'n')::int, uji_t = (r->'uji'->>'t')::int
   where id = v_id;
  return json_build_object('id', v_id, 'n_anggota', (r->>'disimpan')::int);
end $fn$;

revoke all on function f_contoh_cari(jsonb), f_pola_to_simpan(jsonb) from public, anon;
grant execute on function f_contoh_cari(jsonb), f_pola_to_simpan(jsonb) to authenticated;
select 'v1.10c terpasang' status;
