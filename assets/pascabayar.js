// Halaman Pascabayar: Pola & Profil (v1.10a) — kerangka tab + Profil pelanggan pascabayar
// (kWh DPM per bulan, jam nyala, kode baca, riwayat pemeriksaan). Meniru prabayar.js; data dari f_*_paska.
import { esc, num, rp, kpi, card, grid, table, empty, legend, tglPendek, blthLabel, golChip, title } from './ui.js';
import { polaTab, setTelusur } from './pola_paska.js';
import { statistikTab } from './statistik_paska.js';
import { calonTab, setCalonCek, muatCalon } from './calon_paska.js';
import { setContoh } from './contoh.js';
import { cariTab } from './cari.js';
import { P, ambilPola, kodeKunci, kodeTeks, kodeGrup, KD_AB } from './bersama_paska.js';

let tab = 'cari'; // v1.14: Cari TO jadi tab utama
let lastId = null;
let rentangBln = 12;

const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const nextB = (b) => (b % 100 === 12 ? b + 89 : b + 1);
const prevB = (b) => (b % 100 === 1 ? b - 89 : b - 1);
const addB = (b, n) => { let x = b; for (let i = 0; i < Math.abs(n); i++) x = n > 0 ? nextB(x) : prevB(x); return x; };
const blthOf = (iso) => Number(iso.slice(0, 4) + iso.slice(5, 7));
const WARNA = { kwh: '#2a78d6', nol: '#B7BDC7', jn: '#6250d6', kdMeter: '#eda100', kdBaca: '#7F77DD', lonjak: '#F6C35B', temuan: '#D92D20', sesuai: '#9AA3B2' };
// v1.11: kode baca resmi. 2 = gangguan meter (K A B C H J), 1 = gangguan baca bertanda, 0 = normal/ganti meter/kode lain, -1 = kosong
const KD_SEV = (raw) => {
  const k = kodeKunci(raw);
  if (!k) return -1;
  if (!KD_AB.has(k)) return 0;
  return kodeGrup(k) === 'meter' ? 2 : 1;
};
// v1.11a: asal data bulanan (DPM / OLAP pascabayar)
function sumberChip(d) {
  const o = d.pakai.filter((x) => x.olap).length, m = d.pakai.length - o;
  return `<span class="chip" title="Bulan = bulan pemakaian (rekening − 1). kWh & jam nyala dari OLAP bila ada; kode baca dari DPM">Bulan pemakaian · OLAP ${num(o)} bln${m ? ` · DPM saja ${num(m)} bln` : ''}</span>`;
}
const singkat = (raw) => { const k = kodeKunci(raw); return k === 'lain' ? '?' : k === 'normal' ? 'Z' : k || ''; };

// Panel tiap tab disimpan: pindah ke tab yang sudah pernah dibuka tidak menggambar ulang.
const TABS = [['cari', 'Cari TO'], ['pola', 'Pola temuan'], ['statistik', 'Statistik tanda'], ['calon', 'Skor otomatis'], ['profil', 'Profil pelanggan']];
const PN = { ctx: null, el: {}, versi: {}, gulir: {}, nav: null };

export async function pascabayar(ctx) {
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  if (qs.get('id')) { tab = 'profil'; lastId = qs.get('id'); }
  if (PN.ctx !== ctx) {
    bangun(ctx);
    setTimeout(() => { if (ctx.alive()) muatLatar(ctx); }, 300);
  }
  await tampilkan(ctx, tab);
}

function bangun(ctx) {
  PN.ctx = ctx; PN.el = {}; PN.versi = {}; PN.gulir = {};
  ctx.el.innerHTML = `<div class="seg" role="tablist" aria-label="Bagian halaman pascabayar">${TABS.map(([k, t]) => `<button type="button" role="tab" data-t="${k}">${t}</button>`).join('')}</div>
    <div id="ptab">${TABS.map(([k]) => `<div class="ppane" data-pane="${k}" hidden></div>`).join('')}</div>`;
  for (const [k] of TABS) PN.el[k] = ctx.el.querySelector(`[data-pane="${k}"]`);
  ctx.el.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => pindah(ctx, b.dataset.t, false); });
  PN.nav = {
    profil: (id) => { lastId = id; pindah(ctx, 'profil', true); },
    kasus: (f) => { setTelusur(f); PN.versi.pola = -1; pindah(ctx, 'pola', true); },
    calon: (cek, label) => { setCalonCek(cek, label); PN.versi.calon = -1; pindah(ctx, 'calon', true); },
    contoh: (ref) => { setContoh('paska', ref); PN.versi.calon = -1; pindah(ctx, 'calon', true); },
  };
}

function pindah(ctx, t, keAtas) {
  PN.gulir[tab] = window.scrollY;
  tab = t;
  try { history.replaceState(null, '', t === 'profil' && lastId ? `#/pascabayar?id=${encodeURIComponent(lastId)}` : '#/pascabayar'); } catch (e) { /* abaikan */ }
  tampilkan(ctx, t, keAtas);
}

async function tampilkan(ctx, t, keAtas = false) {
  ctx.el.querySelectorAll('[data-t]').forEach((b) => { const on = b.dataset.t === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  for (const [k] of TABS) PN.el[k].hidden = k !== t;
  const box = PN.el[t];
  const kunci = t === 'profil' ? lastId : t === 'calon' ? `c${P.gen}` : t === 'cari' ? 'cari' : `${P.v}-${P.gen}`;
  const perlu = !box.dataset.ok || PN.versi[t] !== kunci;
  window.scrollTo(0, keAtas || perlu ? 0 : PN.gulir[t] || 0);
  if (!perlu) return;
  box.dataset.ok = '1'; PN.versi[t] = kunci;
  if (t === 'cari') await cariTab(ctx, box, PN.nav.profil);
  else if (t === 'pola') await polaTab(ctx, box, PN.nav);
  else if (t === 'statistik') await statistikTab(ctx, box, PN.nav);
  else if (t === 'calon') await calonTab(ctx, box, PN.nav.profil);
  else await profil(ctx, box);
}

function muatLatar(ctx) {
  const tangkap = (p) => p && p.catch && p.catch(() => {});
  tangkap(ambilPola(ctx).then((d) => (d && d.min ? tangkap(ctx.rpc('f_kondisi_paska', { p_gol: P.gol || null })) : null)));
  tangkap(muatCalon(ctx));
}

// ---------- Profil pelanggan ----------
async function profil(ctx, box) {
  box.innerHTML = `<form class="filters" id="pcf" role="search" style="align-items:flex-end">
      <div class="fld" style="flex:1 1 280px"><label for="pcq">IDPEL ATAU NAMA / ALAMAT PELANGGAN</label><input id="pcq" value="${esc(lastId || '')}" placeholder="547100918979" autocomplete="off" style="width:100%"></div>
      <button class="btn pri" type="submit">Tampilkan profil</button></form>
    <div id="pcr" style="display:flex;flex-direction:column;gap:18px"></div>`;
  const f = box.querySelector('#pcf'), inp = box.querySelector('#pcq'), res = box.querySelector('#pcr');
  f.onsubmit = (e) => { e.preventDefault(); cari(ctx, inp.value.trim(), res); };
  if (lastId) await tampil(ctx, lastId, res);
  else res.innerHTML = '<div class="note">Ketik IDPEL lengkap untuk langsung membuka profil, atau minimal 3 huruf nama/alamat untuk mencari. Profil menampilkan kWh DPM per bulan, jam nyala, kode baca meter, dan hasil pemeriksaan P2TL pada satu grafik.</div>';
}

async function cari(ctx, q, res) {
  if (!q) { res.innerHTML = '<div class="err">Isi IDPEL atau nama pelanggan.</div>'; return; }
  if (/^\d{11,13}$/.test(q)) { await tampil(ctx, q, res); return; }
  if (q.length < 3) { res.innerHTML = '<div class="err">Ketik minimal 3 karakter.</div>'; return; }
  res.innerHTML = '<div class="loading"><span class="spin"></span>Mencari…</div>';
  const list = await ctx.rpc('f_cari', { p_q: q });
  if (!ctx.alive()) return;
  if (!list.length) { res.innerHTML = empty('Tidak ada pelanggan yang cocok. Coba IDPEL lengkap atau kata lain.'); return; }
  res.innerHTML = card(`${num(list.length)} pelanggan cocok`, 'Klik baris untuk membuka profil. Pencarian nama hanya mencakup pelanggan yang punya koordinat di DIL; pelanggan lain bisa dibuka dengan IDPEL lengkap.',
    table([{ h: 'IDPEL', k: 'idpel', f: (v) => `<span class="mono">${esc(v)}</span>` }, { h: 'Nama', k: 'nama' }, { h: 'Alamat', k: 'alamat', wrap: 1 },
      { h: 'Tarif/daya', k: 'tarif', f: (v, r) => `${esc(v || '–')} ${num(r.daya)} VA` }, { h: 'Layanan', k: 'layanan', f: (v) => esc(title(v || '–')) }], list, { onRow: true, maxh: 420 }));
  res.querySelectorAll('tr.click').forEach((tr) => { tr.onclick = () => { const r = list[+tr.dataset.i]; res.closest('#ptab').querySelector('#pcq').value = r.idpel; tampil(ctx, r.idpel, res); }; });
}

async function tampil(ctx, id, res) {
  lastId = id;
  try { history.replaceState(null, '', `#/pascabayar?id=${encodeURIComponent(id)}`); } catch (e) { /* abaikan */ }
  res.innerHTML = '<div class="loading"><span class="spin"></span>Memuat profil…</div>';
  let d;
  // v1.13a: kelompok pengecualian TO (null bila tidak dikecualikan)
  const kecP = ctx.rpc('f_kecuali_cek', { p_idpel: id }).catch(() => null);
  try { d = await ctx.rpc('f_profil_paska', { p_idpel: id }); }
  catch (e) {
    res.innerHTML = /f_profil_paska|function/i.test(e.message) ? '<div class="note warn">Fungsi profil pascabayar belum terpasang di database. Admin perlu menjalankan <b>supabase/update-v1.10a.sql</b> di Supabase SQL Editor.</div>' : `<div class="note warn">${esc(e.message)}</div>`;
    return;
  }
  if (!ctx.alive()) return;
  d.kec = await kecP;
  if (!d || (!d.dil && !d.pakai.length && !d.periksa.length)) { res.innerHTML = empty(`IDPEL ${esc(id)} tidak ditemukan di DIL, DPM paskabayar, maupun data pemeriksaan.`); return; }
  gambar(res, d);
}
function gambar(res, d) {
  res.innerHTML = render(d);
  res.querySelectorAll('[data-rb]').forEach((b) => { b.onclick = () => { rentangBln = +b.dataset.rb; gambar(res, d); }; });
  res.querySelectorAll('[data-ctgl]').forEach((b) => { b.onclick = () => PN.nav.contoh({ idpel: lastId, tgl: b.dataset.ctgl }); });
}

// Ringkasan & tanda dari data mentah
function olah(d) {
  const U = new Map(d.pakai.map((x) => [x.blth, x]));
  const B = new Set(d.bulan);
  const per = d.periksa.filter((x) => x.tgl);
  const cand = [...d.pakai.map((x) => x.blth), ...per.map((x) => blthOf(x.tgl))];
  const akhir = cand.length ? Math.max(...cand) : null;
  const akhirDpm = d.pakai.length ? Math.max(...d.pakai.map((x) => x.blth)) : null;
  const daya = (d.pakai.length ? d.pakai[d.pakai.length - 1].daya : null) || (d.dil && d.dil.daya);
  const s = { U, B, per, akhir, akhirDpm, daya, tanda: [] };
  if (akhirDpm) {
    const b3 = [0, 1, 2].map((i) => addB(akhirDpm, -i)).filter((b) => U.has(b));
    s.rata3 = b3.length ? b3.reduce((a, b) => a + (+U.get(b).kwh || 0), 0) / b3.length : null;
    s.jn3 = b3.length ? b3.reduce((a, b) => a + (+U.get(b).jn || 0), 0) / b3.length : null;
    s.nolBln = d.pakai.filter((x) => +x.kwh === 0).map((x) => x.blth);
  }
  s.akhirPeriksa = per.length ? per[per.length - 1] : null;
  const c = d.calon, t = s.tanda;
  if (c) {
    if (c.data_cek) t.push(['w', 'Data DPM tidak wajar (jam nyala > 2.160)']);
    if (c.kw_b === 'nol2') t.push(['h', 'kWh nol ≥2 bulan (3 bln terakhir)']); else if (c.kw_b === 'nol1') t.push(['h', 'kWh nol 1 bulan (3 bln terakhir)']);
    if ((c.kw_b === 't50' || c.kw_b === 't20') && c.w0 > 0) t.push([c.kw_b === 't50' ? 'h' : 'w', `kWh turun ${num((c.w0 - c.w1) / c.w0 * 100)}% dibanding 3 bulan sebelumnya`]);
    if (!c.data_cek && c.jn !== null) { if (c.jn >= 500) t.push(['h', `Jam nyala ${num(c.jn)} jam`]); else if (c.jn >= 400) t.push(['w', `Jam nyala ${num(c.jn)} jam`]); else if (c.jn < 40) t.push([c.jn < 20 ? 'h' : 'w', `Jam nyala ${num(c.jn)} jam`]); }
    if (c.lonjak) t.push(['w', 'Lonjakan baca dalam 3 bulan terakhir']);
  }
  if (akhirDpm) for (const b of [0, 1, 2].map((i) => addB(akhirDpm, -i))) {
    const k = U.get(b) && U.get(b).kd, sv = KD_SEV(k);
    if (sv >= 1) t.push([sv === 2 ? 'h' : 'w', `Kode baca ${kodeTeks(kodeKunci(k))} (${BLN[(b % 100) - 1]})`]);
  }
  const th = d.dil && d.dil.tahun_tera;
  if (th && th <= 2012) t.push(['w', `Meter tahun ${th}`]);
  return s;
}

function render(d) {
  const s = olah(d), dl = d.dil || {}, c = d.calon;
  const lok = dl.lat && dl.lon ? ` · <a href="https://www.google.com/maps?q=${dl.lat},${dl.lon}" target="_blank" rel="noopener">buka lokasi di Google Maps</a>` : '';
  const skor = c ? (c.data_cek ? '<span class="chip warn">Skor: cek data DPM</span>' : `<span class="chip ${c.skor >= 60 ? 'crit' : c.skor >= 35 ? 'warn' : ''}">Skor ${num(c.skor)}</span>`) : '';
  const head = `<section class="card" style="gap:12px"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start">
      <div><h2 style="font-size:17px"><span class="mono">${esc(d.idpel)}</span>${dl.nama ? ` · ${esc(dl.nama)}` : ''}</h2>
        <p class="sub">${esc(dl.alamat || 'Alamat tidak tersedia')}</p>
        <p class="sub">${esc(dl.tarif || '–')} ${num(dl.daya)} VA · Gardu ${esc(dl.gardu || '–')} · ${esc(title(dl.kelurahan || '–'))}, ${esc(title(dl.kecamatan || '–'))} · Meter ${esc(dl.merk || '–')}${dl.tahun_tera ? ` (${dl.tahun_tera})` : ''}${lok}</p></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">${dl.layanan ? `<span class="chip">${esc(title(dl.layanan))}</span>` : '<span class="chip warn">Tidak ada di DIL</span>'}
        ${dl.status ? `<span class="chip">${esc(dl.status)}</span>` : ''}${d.kec ? `<span class="chip warn" title="Pelanggan ini ada di daftar pengecualian TO (Kelola Data): tidak muncul di Calon TO / Peta Kerja dan pemeriksaannya tidak dipakai menghitung pola.">Dikecualikan dari TO · ${esc(d.kec)}</span>` : ''}${sumberChip(d)}${skor}</div></div>
    ${s.tanda.length ? `<div><div class="lbl" style="font-size:11px;font-weight:700;color:var(--muted);margin-bottom:6px">TANDA YANG MUNCUL (3 BULAN DPM TERAKHIR)</div><div style="display:flex;gap:6px;flex-wrap:wrap">${s.tanda.map(([k, t]) => `<span class="chip ${k === 'h' ? 'crit' : k === 'b' ? 'baru' : 'warn'}">${esc(t)}</span>`).join('')}</div></div>` : (s.akhirDpm ? '<div class="sub">Tidak ada tanda menonjol dalam 3 bulan DPM terakhir.</div>' : '')}
  </section>`;
  const notPaska = dl.layanan === 'PRABAYAR' || d.ada_pra ? `<div class="note warn">Pelanggan ini ${dl.layanan === 'PRABAYAR' ? 'menurut DIL adalah <b>prabayar</b>' : 'juga tercatat di OLAP prabayar'}. Lihat juga <a href="#/prabayar?id=${encodeURIComponent(d.idpel)}">profil prabayar</a>.</div>` : '';
  const ap = s.akhirPeriksa;
  const kp = grid([
    kpi('Rata-rata kWh 3 bulan', s.rata3 != null ? `${num(s.rata3)} kWh` : '–', s.akhirDpm ? `${d.pakai.some((x) => x.olap) ? 'DPM/OLAP' : 'DPM'} s.d. ${blthLabel(s.akhirDpm)}` : 'DPM belum ada'),
    kpi('Jam nyala 3 bulan', s.jn3 != null ? `${num(s.jn3)} jam` : '–', s.daya ? `kWh ÷ daya ${num(s.daya / 1000, 1)} kVA · 720 jam = daya penuh` : ''),
    kpi('Bulan kWh nol (DPM)', s.akhirDpm ? num(s.nolBln.length) : '–', s.nolBln && s.nolBln.length ? s.nolBln.slice(-4).map((b) => BLN[(b % 100) - 1]).join(', ') : 'Dari bulan DPM yang sudah diunggah'),
    kpi('Pemeriksaan terakhir', ap ? tglPendek(ap.tgl) : 'Belum pernah', ap ? (ap.gol === 'Sesuai' ? 'Hasil: Sesuai' : `Hasil: temuan ${esc(ap.gol)}`) : `${num(d.periksa.length)} pemeriksaan tercatat`),
  ].join(''), 190);
  const kdRows = d.pakai.filter((x) => { const k = kodeKunci(x.kd); return k && k !== 'normal'; }).slice().reverse();
  const nOlap = d.pakai.filter((x) => x.olap).length;
  const kdTbl = card('Kode baca tidak normal', `Bulan dengan kode baca selain NORMAL / Z dari DPM paskabayar.${nOlap ? ` ${num(nOlap)} bulan dari OLAP pascabayar tidak punya kode baca.` : ''}`,
    kdRows.length ? table([{ h: 'Bulan', k: 'blth', f: (v) => blthLabel(v) }, { h: 'Kode baca', k: 'kd', f: (v) => { const kk = kodeKunci(v); if (!kk) return esc(v || ''); const sv = KD_SEV(v); return `<span class="chip${sv === 2 ? ' crit' : sv === 1 ? ' warn' : ''}">${esc(kodeTeks(kk))}</span>${String(v).trim().length > 1 && kk !== 'normal' ? ` <span class="sub" style="margin:0">(${esc(v)})</span>` : ''}`; } },
      { h: 'kWh', k: 'kwh', r: 1, f: num }, { h: 'Jam nyala', k: 'jn', r: 1, f: num }], kdRows, { maxh: 280 }) : empty('Semua bulan DPM tercatat NORMAL.'));
  const pRows = d.periksa.slice().reverse();
  const pTbl = card('Riwayat pemeriksaan P2TL', '', pRows.length ? table([{ h: 'Tanggal', k: 'tgl', f: (v) => tglPendek(v) },
    { h: 'Hasil', k: 'gol', f: (v) => (v === 'Sesuai' ? '<span class="chip good">Sesuai</span>' : golChip(v)) },
    { h: 'kWh TS', k: 'kwh_ts', r: 1, f: (v) => (v ? num(v) : '–') }, { h: 'Rp TS', k: 'rupiah_ts', r: 1, f: (v, r) => (v ? rp(v) + (r.ts_wajar === false ? ' <small style="color:#8A5A00">⚠ cek data</small>' : '') : '–') },
    { h: 'Meter saat diperiksa', k: 'merk_meter', f: (v, r) => `${esc(v || '–')}${r.tahun_meter ? ` (${r.tahun_meter})` : ''}` },
    { h: 'Petugas', k: 'petugas', f: (v, r) => `${esc(v || '–')}${r.regu ? ` <small style="color:var(--muted)">regu ${r.regu}</small>` : ''}` },
    { h: 'Catatan', k: 'catatan', wrap: 1, f: (v) => esc(v || '') },
    { h: '', k: 'gol', f: (v, r) => (v && v !== 'Sesuai' && r.tgl ? `<button class="btn sm" type="button" data-ctgl="${esc(r.tgl)}" title="Cari pelanggan lain yang cirinya sama dengan kasus ini">Jadikan contoh</button>` : '') }], pRows, { maxh: 320 }) : empty('Pelanggan ini belum pernah diperiksa.'));
  return head + notPaska + kp + card('kWh, jam nyala, kode baca, dan pemeriksaan per bulan',
    'Batang biru = kWh DPM sebulan; biru bergaris = kWh dari OLAP pascabayar (pelanggan/bulan yang tidak ada di DPM, tanpa kode baca). Batang abu tipis = DPM mencatat 0 kWh. Batang kuning = lonjakan baca (jauh di atas bulan lain). Kotak bergaris = DPM bulan itu belum diunggah atau pelanggan tidak ada di file. Garis ungu = jam nyala (skala kanan). Kotak di bawah grafik = kode baca tidak normal (kuning = gangguan meter: K, A, B, C, H, J; ungu = gangguan baca: N, F, D, M, E, dll.). Titik abu = normal, ganti kWh meter, atau kode lain. Garis tegak = tanggal pemeriksaan P2TL.',
    `<div style="display:flex;justify-content:flex-end"><div class="seg">${[[12, '12 bulan'], [24, '24 bulan'], [0, 'Semua']].map(([v, t]) => `<button type="button" data-rb="${v}" class="${rentangBln === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>`
    + chart(d, s) + legend([['kWh DPM', WARNA.kwh], ...(nOlap ? [['kWh dari OLAP (tanpa kode baca)', '#85B7EB']] : []), ['kWh nol', WARNA.nol], ['Lonjakan baca', WARNA.lonjak], ['Jam nyala', WARNA.jn], ['Kode gangguan meter', WARNA.kdMeter], ['Kode gangguan baca', WARNA.kdBaca], ['Pemeriksaan: temuan', WARNA.temuan], ['Pemeriksaan: Sesuai', WARNA.sesuai]]))
    + kdTbl + pTbl;
}

function chart(d, s) {
  if (!s.akhir) return empty('Belum ada data bulanan (DPM paskabayar atau pemeriksaan) untuk digambar.');
  const semua = [...d.pakai.map((x) => x.blth), ...s.per.map((x) => blthOf(x.tgl))];
  const awal = rentangBln ? addB(s.akhir, -(rentangBln - 1)) : Math.min(s.akhir, ...semua);
  const bl = []; for (let b = awal; b <= s.akhir; b = nextB(b)) bl.push(b);
  const n = bl.length, cw = Math.max(26, Math.min(60, 760 / n));
  const L = 52, R = 52, T = 34, ih = 170, W = L + R + n * cw;
  const kdY = T + ih + 20, labY = kdY + 28, H = labY + 16;
  // skala kWh tanpa lonjakan baca (bulan yang ≥5× median bulan lain dan ≥720 jam nyala)
  const ks = d.pakai.map((x) => +x.kwh || 0).filter((v) => v > 0).sort((a, b) => a - b);
  const med = ks.length ? ks[Math.floor(ks.length / 2)] : 0;
  const lonjak = (x) => x && (+x.jn || 0) >= 720 && (+x.kwh || 0) >= 5 * Math.max(med, 1);
  const vals = bl.map((b) => s.U.get(b)).filter((x) => x && !lonjak(x)).map((x) => +x.kwh || 0);
  const mx = Math.max(10, ...vals) * 1.12;
  const jvals = bl.map((b) => s.U.get(b)).filter((x) => x && !lonjak(x)).map((x) => +x.jn || 0);
  const mj = Math.max(800, ...jvals) * 1.05;
  const y = (v) => T + ih - (Math.min(v, mx) / mx) * ih, yj = (v) => T + ih - (Math.min(v, mj) / mj) * ih;
  const xi = (i) => L + i * cw;
  let g = '';
  for (const t of [0, mx / 2.24, mx / 1.12]) g += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="#E4E7EC" ${t ? 'stroke-dasharray="3 3"' : ''}/><text x="${L - 6}" y="${y(t) + 4}" font-size="10.5" text-anchor="end" fill="#5F6879">${num(t)}</text>`;
  for (const t of [0, 400, 720]) g += `<text x="${W - R + 6}" y="${yj(t) + 4}" font-size="10.5" fill="${WARNA.jn}">${t}</text>`;
  g += `<line x1="${L}" x2="${W - R}" y1="${yj(720)}" y2="${yj(720)}" stroke="${WARNA.jn}" stroke-dasharray="4 3" opacity=".55"/><text x="${L + 4}" y="${yj(720) - 4}" font-size="10" fill="${WARNA.jn}">720 jam = daya penuh sebulan</text>`;
  g += `<text x="${L - 6}" y="${T - 14}" font-size="10.5" text-anchor="end" fill="#5F6879">kWh</text><text x="${W - R + 6}" y="${T - 14}" font-size="10.5" fill="${WARNA.jn}">jam nyala</text>`;
  const pts = [];
  bl.forEach((b, i) => {
    const x = xi(i), bw = cw * 0.6, bx = x + (cw - bw) / 2, u = s.U.get(b);
    if (!u) g += `<rect x="${bx}" y="${T + ih - 30}" width="${bw}" height="30" fill="url(#hatchp)" stroke="#D5D9E0" stroke-dasharray="2 2" data-tip="${esc(`${blthLabel(b)}: ${s.B.has(b) ? 'pelanggan tidak ada di DPM / OLAP pascabayar bulan ini' : 'DPM / OLAP pascabayar bulan ini belum diunggah'}`)}"/>`;
    else {
      const v = +u.kwh || 0, tip = esc(`${blthLabel(b)}${u.olap ? ' (OLAP pascabayar)' : ''}: ${num(v)} kWh · jam nyala ${num(u.jn)} jam${u.daya ? ` · daya ${num(u.daya)} VA` : ''}${u.kd ? ` · kode baca ${u.kd}` : ''}`);
      if (lonjak(u)) g += `<rect x="${bx}" y="${T}" width="${bw}" height="${ih}" rx="3" fill="${WARNA.lonjak}" data-tip="${esc(`${blthLabel(b)}: lonjakan baca ${num(v)} kWh (jam nyala ${num(u.jn)}) — kemungkinan salah baca atau ganti meter`)}"/><text x="${x + cw / 2}" y="${T + 12}" font-size="10" text-anchor="middle" fill="#412402">!</text>`;
      else if (v === 0) g += `<rect x="${bx}" y="${T + ih - 4}" width="${bw}" height="4" fill="${WARNA.nol}" data-tip="${tip}"/>`;
      else g += `<rect x="${bx}" y="${y(v)}" width="${bw}" height="${T + ih - y(v)}" rx="3" fill="${u.olap ? 'url(#olapp)' : WARNA.kwh}" data-tip="${tip}"/>`;
      if (!lonjak(u)) pts.push([x + cw / 2, yj(+u.jn || 0), b, u]);
      const sv = KD_SEV(u.kd);
      if (sv >= 1) g += `<rect x="${x + cw / 2 - 9}" y="${kdY - 8}" width="18" height="16" rx="3" fill="${sv === 2 ? WARNA.kdMeter : WARNA.kdBaca}" data-tip="${esc(`${blthLabel(b)}: kode baca ${kodeTeks(kodeKunci(u.kd))}`)}"/><text x="${x + cw / 2}" y="${kdY + 4}" font-size="9.5" font-weight="700" text-anchor="middle" fill="#fff">${esc(singkat(u.kd))}</text>`;
      else if (sv === 0) g += `<circle cx="${x + cw / 2}" cy="${kdY}" r="2.5" fill="#D5D9E0" data-tip="${esc(`${blthLabel(b)}: kode baca ${kodeTeks(kodeKunci(u.kd))}`)}"/>`;
    }
    const tahunan = b % 100 === 1 || i === 0;
    const lab = tahunan ? `${BLN[(b % 100) - 1]} ${String(Math.floor(b / 100)).slice(2)}` : BLN[(b % 100) - 1];
    if (n <= 26 || i % 2 === 0 || b % 100 === 1) g += `<text x="${x + cw / 2}" y="${labY}" font-size="10.5" text-anchor="middle" fill="${b % 100 === 1 ? '#0E1726' : '#5F6879'}" font-weight="${b % 100 === 1 ? 700 : 400}">${lab}</text>`;
  });
  if (pts.length > 1) g += `<polyline fill="none" stroke="${WARNA.jn}" stroke-width="2" points="${pts.map((p) => `${p[0]},${p[1]}`).join(' ')}"/>`;
  g += pts.map(([px, py, b, u]) => `<circle cx="${px}" cy="${py}" r="3" fill="${WARNA.jn}" stroke="#fff" stroke-width="1.2" data-tip="${esc(`${blthLabel(b)}: jam nyala ${num(u.jn)} jam`)}"/>`).join('');
  g += `<text x="${L - 6}" y="${kdY + 4}" font-size="10.5" text-anchor="end" fill="#5F6879">Kode</text>`;
  let xLalu = -99, naik = 0;
  for (const p of s.per) {
    const b = blthOf(p.tgl), i = bl.indexOf(b);
    if (i < 0) continue;
    const day = +p.tgl.slice(8, 10), x = xi(i) + (cw * (day - 0.5)) / 31;
    const tem = p.gol !== 'Sesuai', col = tem ? WARNA.temuan : WARNA.sesuai;
    const tip = esc(`${tglPendek(p.tgl)}: pemeriksaan P2TL — ${tem ? `temuan ${p.gol}${p.rupiah_ts ? `, TS ${rp(p.rupiah_ts)}` : ''}` : 'Sesuai'}${p.petugas ? ` · ${p.petugas}` : ''}`);
    g += `<line x1="${x}" x2="${x}" y1="${T - 4}" y2="${T + ih}" stroke="${col}" stroke-width="${tem ? 2 : 1.5}" stroke-dasharray="4 3"/>`;
    g += `<rect x="${x - 4}" y="${T - 4}" width="8" height="${ih + 4}" fill="transparent" data-tip="${tip}"/>`;
    naik = x - xLalu < 14 ? naik + 1 : 0; xLalu = x;
    g += `<text x="${x}" y="${T - 8 - naik * 11}" font-size="10.5" text-anchor="middle" fill="${col}" font-weight="700" data-tip="${tip}">${tem ? esc(p.gol) : '✓'}</text>`;
  }
  return `<div style="overflow-x:auto"><svg viewBox="0 0 ${W} ${H}" width="100%" style="min-width:${Math.min(W, 560)}px;max-height:360px" role="img" aria-label="Grafik kWh DPM per bulan dengan jam nyala, kode baca, dan tanggal pemeriksaan">
    <defs><pattern id="hatchp" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#E4E7EC" stroke-width="2"/></pattern>
      <pattern id="olapp" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#85B7EB"/><line x1="0" y1="0" x2="0" y2="6" stroke="${WARNA.kwh}" stroke-width="2.5"/></pattern></defs>${g}</svg></div>`;
}
