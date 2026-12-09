// Halaman Prabayar: kerangka tab + Profil pelanggan prabayar (token per bulan, Clear Tamper, riwayat pemeriksaan).
// Pola temuan di pola.js (v1.9b), Calon TO prabayar di calon.js (v1.9c).
import { esc, num, rp, kpi, card, grid, table, empty, legend, tglPendek, blthLabel, golChip, title } from './ui.js';
import { polaTab, setTelusur } from './pola.js';
import { statistikTab } from './statistik.js';
import { calonTab, setCalonCek, muatCalon } from './calon.js';
import { setContoh } from './contoh.js';
import { P, ambilPola } from './bersama.js';

let tab = 'profil';
let lastId = null;
let rentangBln = 24;

const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const nextB = (b) => (b % 100 === 12 ? b + 89 : b + 1);
const prevB = (b) => (b % 100 === 1 ? b - 89 : b - 1);
const addB = (b, n) => { let x = b; for (let i = 0; i < Math.abs(n); i++) x = n > 0 ? nextB(x) : prevB(x); return x; };
const blthOf = (iso) => Number(iso.slice(0, 4) + iso.slice(5, 7));
const isVcc = (u) => String(u || '').trim().toUpperCase() === 'VCC';
const WARNA = { kwh: '#2a78d6', tidak: '#B7BDC7', vcc: '#e34948', ptg: '#eda100', temuan: '#6250d6', sesuai: '#9AA3B2', ctSeb: '#344054', ctTurun: '#D92D20' };

// Panel tiap tab disimpan: pindah ke tab yang sudah pernah dibuka tidak menggambar ulang (v1.9c6).
const TABS = [['pola', 'Pola temuan'], ['statistik', 'Statistik tanda'], ['calon', 'Calon TO prabayar'], ['profil', 'Profil pelanggan']];
const PN = { ctx: null, el: {}, versi: {}, gulir: {}, profilId: undefined, nav: null };

export async function prabayar(ctx) {
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  if (qs.get('id')) { tab = 'profil'; lastId = qs.get('id'); }
  if (PN.ctx !== ctx) {
    bangun(ctx);
    // muat data tab lain di latar belakang agar tab berikutnya sudah siap
    setTimeout(() => { if (ctx.alive()) muatLatar(ctx); }, 300);
  }
  await tampilkan(ctx, tab);
}

function bangun(ctx) {
  PN.ctx = ctx; PN.el = {}; PN.versi = {}; PN.gulir = {}; PN.profilId = undefined;
  ctx.el.innerHTML = `<div class="seg" role="tablist" aria-label="Bagian halaman prabayar">${TABS.map(([k, t]) => `<button type="button" role="tab" data-t="${k}">${t}</button>`).join('')}</div>
    <div id="ptab">${TABS.map(([k]) => `<div class="ppane" data-pane="${k}" hidden></div>`).join('')}</div>`;
  for (const [k] of TABS) PN.el[k] = ctx.el.querySelector(`[data-pane="${k}"]`);
  ctx.el.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => pindah(ctx, b.dataset.t, false); });
  PN.nav = {
    profil: (id) => { lastId = id; pindah(ctx, 'profil', true); },
    kasus: (f) => { setTelusur(f); PN.versi.pola = -1; pindah(ctx, 'pola', true); },
    calon: (cek, label) => { setCalonCek(cek, label); PN.versi.calon = -1; pindah(ctx, 'calon', true); },
    contoh: (ref) => { setContoh('pra', ref); PN.versi.calon = -1; pindah(ctx, 'calon', true); },
  };
}

function pindah(ctx, t, keAtas) {
  PN.gulir[tab] = window.scrollY;
  tab = t;
  try { history.replaceState(null, '', t === 'profil' && lastId ? `#/prabayar?id=${encodeURIComponent(lastId)}` : '#/prabayar'); } catch (e) { /* abaikan */ }
  tampilkan(ctx, t, keAtas);
}

async function tampilkan(ctx, t, keAtas = false) {
  ctx.el.querySelectorAll('[data-t]').forEach((b) => { const on = b.dataset.t === t; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  for (const [k] of TABS) PN.el[k].hidden = k !== t;
  const box = PN.el[t];
  const kunci = t === 'profil' ? lastId : t === 'calon' ? `c${P.gen}` : `${P.v}-${P.gen}`;
  const perlu = !box.dataset.ok || PN.versi[t] !== kunci;
  // kembalikan posisi gulir tab ini (tab baru / dibuka dari tautan mulai dari atas)
  window.scrollTo(0, keAtas || perlu ? 0 : PN.gulir[t] || 0);
  if (!perlu) return;
  box.dataset.ok = '1'; PN.versi[t] = kunci;
  if (t === 'pola') await polaTab(ctx, box, PN.nav);
  else if (t === 'statistik') await statistikTab(ctx, box, PN.nav);
  else if (t === 'calon') await calonTab(ctx, box, PN.nav.profil);
  else await profil(ctx, box);
}

function muatLatar(ctx) {
  const tangkap = (p) => p && p.catch && p.catch(() => {});
  tangkap(ambilPola(ctx).then((d) => (d && d.min ? tangkap(ctx.rpc('f_kondisi_pra', { p_gol: P.gol || null })) : null)));
  tangkap(muatCalon(ctx));
}

// ---------- Profil pelanggan ----------
async function profil(ctx, box) {
  box.innerHTML = `<form class="filters" id="pcf" role="search" style="align-items:flex-end">
      <div class="fld" style="flex:1 1 280px"><label for="pcq">IDPEL ATAU NAMA / ALAMAT PELANGGAN</label><input id="pcq" value="${esc(lastId || '')}" placeholder="547400998397" autocomplete="off" style="width:100%"></div>
      <button class="btn pri" type="submit">Tampilkan profil</button></form>
    <div id="pcr" style="display:flex;flex-direction:column;gap:18px"></div>`;
  const f = box.querySelector('#pcf'), inp = box.querySelector('#pcq'), res = box.querySelector('#pcr');
  f.onsubmit = (e) => { e.preventDefault(); cari(ctx, inp.value.trim(), res); };
  if (lastId) await tampil(ctx, lastId, res);
  else res.innerHTML = `<div class="note">Ketik IDPEL lengkap untuk langsung membuka profil, atau minimal 3 huruf nama/alamat untuk mencari. Profil menampilkan pembelian token per bulan, setiap permintaan Clear Tamper, dan hasil pemeriksaan P2TL pada satu grafik.</div>`;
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
  try { history.replaceState(null, '', `#/prabayar?id=${encodeURIComponent(id)}`); } catch (e) { /* abaikan */ }
  res.innerHTML = '<div class="loading"><span class="spin"></span>Memuat profil…</div>';
  let d;
  // v1.13a: kelompok pengecualian TO (null bila tidak dikecualikan)
  const kecP = ctx.rpc('f_kecuali_cek', { p_idpel: id }).catch(() => null);
  try { d = await ctx.rpc('f_profil_pra', { p_idpel: id }); }
  catch (e) {
    res.innerHTML = /f_profil_pra/.test(e.message) ? '<div class="note warn">Fungsi profil belum terpasang di database. Admin perlu menjalankan <b>supabase/update-v1.9a.sql</b> di Supabase SQL Editor.</div>' : `<div class="note warn">${esc(e.message)}</div>`;
    return;
  }
  if (!ctx.alive()) return;
  d.kec = await kecP;
  if (!d || (!d.dil && !d.pakai.length && !d.ct.length && !d.periksa.length)) { res.innerHTML = empty(`IDPEL ${esc(id)} tidak ditemukan di DIL, OLAP prabayar, Clear Tamper, maupun data pemeriksaan.`); return; }
  gambar(res, d);
}
function gambar(res, d) {
  res.innerHTML = render(d);
  res.querySelectorAll('[data-rb]').forEach((b) => { b.onclick = () => { rentangBln = +b.dataset.rb; gambar(res, d); }; });
  res.querySelectorAll('[data-ctgl]').forEach((b) => { b.onclick = () => PN.nav.contoh({ idpel: lastId, tgl: b.dataset.ctgl }); });
}

// Hitung ringkasan & tanda dari data mentah
function olah(d) {
  const U = new Map(d.pakai.map((x) => [x.blth, x]));
  // pelanggan paskabayar tanpa riwayat OLAP prabayar: bulan OLAP tidak dihitung sebagai "tidak beli"
  const paskaSaja = !!(d.dil && d.dil.layanan === 'PASKABAYAR' && !d.pakai.length);
  const P = new Set(paskaSaja ? [] : d.bulan_pra);
  const CT = new Map(d.ct.map((x) => [x.blth, x]));
  const per = d.periksa.filter((x) => x.tgl);
  const cand = [...d.bulan_pra, ...d.bulan_ct, ...per.map((x) => blthOf(x.tgl))];
  const akhir = cand.length ? Math.max(...cand) : null;
  const daya = (d.dil && d.dil.daya) || (d.pakai.length ? d.pakai[d.pakai.length - 1].daya : null);
  // nilai token sebulan: kWh bila beli, 0 bila OLAP bulan itu ada tetapi pelanggan tidak beli, null bila OLAP belum diunggah
  const tok = (b) => (U.has(b) ? +U.get(b).kwh || 0 : P.has(b) ? 0 : null);
  const s = { U, P, CT, per, akhir, daya, tok, paskaSaja, tanda: [] };
  if (!akhir) return s;
  const b12 = []; for (let i = 0; i < 12; i++) b12.push(addB(akhir, -i));
  const ct12 = b12.filter((b) => CT.has(b)).map((b) => CT.get(b));
  s.ct12 = ct12.reduce((a, x) => a + (+x.jml_ct || 0), 0);
  s.ctBulan12 = ct12.length;
  s.vcc12 = ct12.filter((x) => isVcc(x.user_ct)).length;
  const praAda = paskaSaja ? [] : d.bulan_pra.filter((b) => b <= akhir).slice(-3);
  s.rata3 = praAda.length ? praAda.reduce((a, b) => a + tok(b), 0) / praAda.length : null;
  s.jn3 = s.rata3 !== null && daya ? s.rata3 / (daya / 1000) : null;
  s.tidak12 = b12.filter((b) => P.has(b) && !U.has(b)).length;
  s.akhirPeriksa = per.length ? per[per.length - 1] : null;
  // tanda (informasi, belum skor)
  const t = s.tanda;
  const maxCt = ct12.reduce((a, x) => Math.max(a, +x.jml_ct || 0), 0);
  if (maxCt >= 3) t.push(['h', `CT ${maxCt} kali dalam sebulan`]);
  if (s.ctBulan12 >= 2) t.push(['h', `CT di ${s.ctBulan12} bulan berbeda`]);
  if (s.vcc12) t.push(['w', `CT lewat VCC (${s.vcc12} bulan)`]);
  const ctB = b12.filter((b) => CT.has(b)).sort((a, b) => a - b);
  if (ctB.length) {
    const f0 = ctB[0];
    const seb = [1, 2, 3].map((i) => tok(addB(f0, -i))).filter((v) => v !== null);
    const ses = [0, 1, 2].map((i) => tok(addB(f0, i))).filter((v) => v !== null);
    const a = seb.length ? seb.reduce((x, y) => x + y, 0) / seb.length : null;
    const z = ses.length ? ses.reduce((x, y) => x + y, 0) / ses.length : null;
    if (a && z !== null) { s.turunCt = (z - a) / a * 100; if (s.turunCt <= -50) t.push(['h', `Token turun ${num(-s.turunCt)}% sejak CT ${blthLabel(f0)}`]); else if (s.turunCt <= -20) t.push(['w', `Token turun ${num(-s.turunCt)}% sejak CT ${blthLabel(f0)}`]); }
  }
  // v1.11: rata-rata token 3 bulan sebelum vs 3 bulan sesudah CT TERAKHIR (sama dengan kartu Clear Tamper 12 bulan; minimal 2 bulan berdata)
  if (ctB.length) {
    const m = ctB[ctB.length - 1];
    const ambil = (arr) => arr.filter((b) => b <= akhir).map((b) => [b, tok(b)]).filter(([, v]) => v !== null);
    const seb = ambil([3, 2, 1].map((i) => addB(m, -i))), ses = ambil([1, 2, 3].map((i) => addB(m, i)));
    const rata = (a) => a.reduce((x, [, v]) => x + v, 0) / a.length;
    s.ctAkhir = { m, seb: seb.length >= 2 ? { a: seb[0][0], z: seb[seb.length - 1][0], v: rata(seb) } : null, ses: ses.length >= 2 ? { a: ses[0][0], z: ses[ses.length - 1][0], v: rata(ses) } : null };
    const { seb: A, ses: Z } = s.ctAkhir;
    if (A && Z && A.v > 0) s.ctAkhir.turun = (A.v - Z.v) / A.v * 100;
  }
  if (s.tidak12 >= 2) t.push(['h', `Tidak beli token ${s.tidak12} bulan`]); else if (s.tidak12 === 1) t.push(['w', 'Tidak beli token 1 bulan']);
  if (s.jn3 !== null && s.jn3 < 40) t.push([s.jn3 < 20 ? 'h' : 'w', `Jam nyala ${num(s.jn3)} jam`]);
  const th = (d.dil && d.dil.tahun_tera) || (d.ct.length ? d.ct[d.ct.length - 1].thn_meter : null);
  if (th && th <= 2012) t.push(['w', `Meter tahun ${th}`]);
  return s;
}

function render(d) {
  const s = olah(d), dl = d.dil || {};
  const pra = !dl.layanan || dl.layanan === 'PRABAYAR';
  const lok = dl.lat && dl.lon ? ` · <a href="https://www.google.com/maps?q=${dl.lat},${dl.lon}" target="_blank" rel="noopener">buka lokasi di Google Maps</a>` : '';
  const head = `<section class="card" style="gap:12px"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start">
      <div><h2 style="font-size:17px"><span class="mono">${esc(d.idpel)}</span>${dl.nama ? ` · ${esc(dl.nama)}` : ''}</h2>
        <p class="sub">${esc(dl.alamat || 'Alamat tidak tersedia')}</p>
        <p class="sub">${esc(dl.tarif || '–')} ${num(dl.daya)} VA · Gardu ${esc(dl.gardu || '–')} · ${esc(title(dl.kelurahan || '–'))}, ${esc(title(dl.kecamatan || '–'))} · Meter ${esc(dl.merk || '–')}${dl.tahun_tera ? ` (${dl.tahun_tera})` : ''}${lok}</p></div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">${dl.layanan ? `<span class="chip ${pra ? 'info' : ''}">${esc(title(dl.layanan))}</span>` : '<span class="chip warn">Tidak ada di DIL</span>'}
        ${dl.status ? `<span class="chip">${esc(dl.status)}</span>` : ''}${d.kec ? `<span class="chip warn" title="Pelanggan ini ada di daftar pengecualian TO (Kelola Data): tidak muncul di Calon TO / Peta Kerja dan pemeriksaannya tidak dipakai menghitung pola.">Dikecualikan dari TO · ${esc(d.kec)}</span>` : ''}${d.skor && d.skor.skor !== null && d.skor.skor !== undefined ? `<span class="chip ${d.skor.skor >= 60 ? 'crit' : d.skor.skor >= 35 ? 'warn' : ''}" title="Skor Calon TO prabayar (Tinggi ≥60, Sedang 35–59). Rinciannya di tab Calon TO prabayar.">Calon TO · skor ${num(d.skor.skor)} · ${d.skor.skor >= 60 ? 'Tinggi' : d.skor.skor >= 35 ? 'Sedang' : 'Rendah'}</span>` : ''}</div></div>
    ${s.tanda.length ? `<div><div class="lbl" style="font-size:11px;font-weight:700;color:var(--muted);margin-bottom:6px">TANDA YANG MUNCUL (12 BULAN TERAKHIR DATA)</div><div style="display:flex;gap:6px;flex-wrap:wrap">${s.tanda.map(([c, t]) => `<span class="chip ${c === 'h' ? 'crit' : 'warn'}">${esc(t)}</span>`).join('')}</div></div>` : (s.akhir ? '<div class="sub">Tidak ada tanda menonjol dalam 12 bulan terakhir data.</div>' : '')}
  </section>`;
  const notPra = !pra ? `<div class="note warn">Menurut DIL, pelanggan ini <b>paskabayar</b>. Grafik token hanya terisi bila pelanggan pernah tercatat di OLAP prabayar. Pemakaian paskabayar bisa dilihat di menu Pascabayar.</div>` : '';
  const ap = s.akhirPeriksa;
  const kp = grid([
    kpi('CT 12 bulan terakhir', s.akhir ? `${num(s.ct12)} kali` : '–', s.akhir ? `${num(s.ctBulan12)} bulan berbeda${s.vcc12 ? ` · ${num(s.vcc12)} bulan lewat VCC` : ''}` : 'Belum ada data CT'),
    kpi('Rata-rata token 3 bulan', s.rata3 !== null ? `${num(s.rata3)} kWh` : '–', s.jn3 !== null ? `Jam nyala ±${num(s.jn3)} jam` : 'OLAP prabayar belum ada'),
    kpi('Bulan tidak beli (12 bln)', s.akhir && !s.paskaSaja ? num(s.tidak12) : '–', 'Dari bulan OLAP yang sudah diunggah'),
    kpi('Pemeriksaan terakhir', ap ? tglPendek(ap.tgl) : 'Belum pernah', ap ? (ap.gol === 'Sesuai' ? 'Hasil: Sesuai' : `Hasil: temuan ${esc(ap.gol)}`) : `${num(d.periksa.length)} pemeriksaan tercatat`),
  ].join(''), 190);
  const ctRows = d.ct.slice().reverse();
  const ctTbl = card('Riwayat Clear Tamper', 'Satu baris per bulan dari file DLPD Clear Tamper. VCC = CT diminta pelanggan lewat command center tanpa petugas di lokasi.',
    ctRows.length ? table([{ h: 'Bulan', k: 'blth', f: (v) => blthLabel(v) }, { h: 'Jumlah CT', k: 'jml_ct', r: 1, f: num },
      { h: 'Diminta lewat', k: 'user_ct', f: (v) => (isVcc(v) ? '<span class="chip crit">VCC (command center)</span>' : `Petugas <span class="mono">${esc(v || '–')}</span>`) },
      { h: 'Meter', k: 'merk', f: (v, r) => `${esc(v || '–')}${r.thn_meter ? ` (${r.thn_meter})` : ''}` }, { h: 'Beli token terakhir', k: 'beli_akhir', f: (v) => (v ? tglPendek(v) : '–') },
      { h: 'Riwayat P2TL', k: 'jml_p2tl', r: 1, f: (v) => num(v) }], ctRows, { maxh: 320 })
      : empty(d.bulan_ct.length ? `Tidak ada CT untuk pelanggan ini pada ${num(d.bulan_ct.length)} bulan data Clear Tamper yang sudah diunggah (${blthLabel(d.bulan_ct[0])} – ${blthLabel(d.bulan_ct[d.bulan_ct.length - 1])}).` : 'Data Clear Tamper belum diunggah.'));
  const pRows = d.periksa.slice().reverse();
  const pTbl = card('Riwayat pemeriksaan P2TL', '', pRows.length ? table([{ h: 'Tanggal', k: 'tgl', f: (v) => tglPendek(v) },
    { h: 'Hasil', k: 'gol', f: (v) => (v === 'Sesuai' ? '<span class="chip good">Sesuai</span>' : golChip(v)) },
    { h: 'kWh TS', k: 'kwh_ts', r: 1, f: (v) => (v ? num(v) : '–') }, { h: 'Rp TS', k: 'rupiah_ts', r: 1, f: (v) => (v ? rp(v) : '–') },
    { h: 'Tindakan', k: 'pemutusan', f: (v) => esc(v || '–') }, { h: 'Petugas', k: 'petugas', f: (v, r) => `${esc(v || '–')}${r.regu ? ` <small style="color:var(--muted)">regu ${r.regu}</small>` : ''}` },
    { h: 'Catatan', k: 'catatan', wrap: 1, f: (v) => esc(v || '') },
    { h: '', k: 'gol', f: (v, r) => (v && v !== 'Sesuai' && r.tgl ? `<button class="btn sm" type="button" data-ctgl="${esc(r.tgl)}" title="Cari pelanggan lain yang cirinya sama dengan kasus ini">Jadikan contoh</button>` : '') }], pRows, { maxh: 320 }) : empty('Pelanggan ini belum pernah diperiksa.'));
  return head + notPra + kp + card('Token, Clear Tamper, dan pemeriksaan per bulan',
    `Batang biru = kWh token yang dibeli sebulan. Batang abu tipis = bulan data OLAP ada tetapi pelanggan tidak membeli. Kotak bergaris = OLAP bulan itu belum diunggah. Titik di bawah grafik = permintaan CT (satu titik satu kali). Garis mendatar putus-putus = rata-rata token 3 bulan sebelum dan sesudah CT terakhir (merah bila turun ≥20%). Garis tegak = tanggal pemeriksaan P2TL.`,
    `<div style="display:flex;justify-content:flex-end"><div class="seg">${[[12, '12 bulan'], [24, '24 bulan'], [0, 'Semua']].map(([v, t]) => `<button type="button" data-rb="${v}" class="${rentangBln === v ? 'on' : ''}">${t}</button>`).join('')}</div></div>`
    + chart(d, s) + legend([['kWh token', WARNA.kwh], ['Tidak beli', WARNA.tidak], ['CT lewat VCC', WARNA.vcc], ['CT oleh petugas', WARNA.ptg], ['Rata-rata token sebelum/sesudah CT terakhir', WARNA.ctSeb], ['Pemeriksaan: temuan', WARNA.temuan], ['Pemeriksaan: Sesuai', WARNA.sesuai]]))
    + ctTbl + pTbl;
}

function chart(d, s) {
  if (s.paskaSaja && !d.ct.length) return empty('Pelanggan paskabayar ini tidak punya riwayat token prabayar maupun Clear Tamper.');
  if (!s.akhir) return empty('Belum ada data bulanan (OLAP prabayar, Clear Tamper, atau pemeriksaan) untuk digambar.');
  const semua = [...d.pakai.map((x) => x.blth), ...d.bulan_ct.filter((b) => s.CT.has(b)), ...s.per.map((x) => blthOf(x.tgl)), ...d.bulan_pra];
  const awal = rentangBln ? addB(s.akhir, -(rentangBln - 1)) : Math.min(s.akhir, ...semua);
  const bl = []; for (let b = awal; b <= s.akhir; b = nextB(b)) bl.push(b);
  const n = bl.length, cw = Math.max(26, Math.min(56, 760 / n));
  const L = 48, R = 12, T = 34, ih = 170, W = L + R + n * cw;
  const ctY = T + ih + 18, labY = ctY + 34, H = labY + 26;
  const vals = bl.map((b) => s.tok(b)).filter((v) => v !== null);
  const mx = Math.max(10, ...vals) * 1.12;
  const y = (v) => T + ih - (v / mx) * ih;
  const xi = (i) => L + i * cw;
  let g = '';
  for (const t of [0, mx / 2.24, mx / 1.12]) g += `<line x1="${L}" x2="${W - R}" y1="${y(t)}" y2="${y(t)}" stroke="#E4E7EC" ${t ? 'stroke-dasharray="3 3"' : ''}/><text x="${L - 6}" y="${y(t) + 4}" font-size="10.5" text-anchor="end" fill="#5F6879">${num(t)}</text>`;
  g += `<text x="${L - 6}" y="${T - 12}" font-size="10.5" text-anchor="end" fill="#5F6879">kWh</text>`;
  bl.forEach((b, i) => {
    const x = xi(i), bw = cw * 0.62, bx = x + (cw - bw) / 2;
    const v = s.tok(b), u = s.U.get(b);
    const jn = v && s.daya ? ` · jam nyala ±${num(v / (s.daya / 1000))} jam` : '';
    if (v === null) g += `<rect x="${bx}" y="${T + ih - 30}" width="${bw}" height="30" fill="url(#hatch)" stroke="#D5D9E0" stroke-dasharray="2 2" data-tip="${esc(`${blthLabel(b)}: OLAP prabayar bulan ini belum diunggah`)}"/>`;
    else if (v === 0) g += `<rect x="${bx}" y="${T + ih - 4}" width="${bw}" height="4" fill="${WARNA.tidak}" data-tip="${esc(`${blthLabel(b)}: tidak membeli token`)}"/>`;
    else g += `<rect x="${bx}" y="${y(v)}" width="${bw}" height="${T + ih - y(v)}" rx="3" fill="${WARNA.kwh}" data-tip="${esc(`${blthLabel(b)}: ${num(v)} kWh token${u && u.daya ? ` · daya ${num(u.daya)} VA` : ''}${jn}`)}"/>`;
    const c = s.CT.get(b);
    if (c) {
      const k = +c.jml_ct || 1, col = isVcc(c.user_ct) ? WARNA.vcc : WARNA.ptg, per = Math.max(2, Math.floor((cw - 4) / 8));
      const seb = [1, 2, 3].map((q) => s.tok(addB(b, -q))).filter((v) => v !== null);
      const ses = [0, 1, 2].map((q) => s.tok(addB(b, q))).filter((v) => v !== null);
      const ra = seb.length ? seb.reduce((x, y) => x + y, 0) / seb.length : null, rz = ses.length ? ses.reduce((x, y) => x + y, 0) / ses.length : null;
      const ubahCt = ra && rz !== null ? ` · token 3 bln sebelum → sesudah: ${num(ra)} → ${num(rz)} kWh (${rz >= ra ? '+' : '−'}${num(Math.abs((rz - ra) / ra * 100))}%)` : ' · data token sebelum/sesudah belum lengkap';
      const tip = esc(`${blthLabel(b)}: ${k} kali CT ${isVcc(c.user_ct) ? 'lewat VCC (command center)' : `oleh petugas ${c.user_ct || ''}`}${ubahCt}`);
      const tampil = Math.min(k, per * 2);
      for (let j = 0; j < tampil; j++) g += `<circle cx="${x + cw / 2 - ((Math.min(k, per) - 1) * 8) / 2 + (j % per) * 8}" cy="${ctY + Math.floor(j / per) * 9}" r="3.4" fill="${col}" data-tip="${tip}"/>`;
      if (k > tampil) g += `<text x="${x + cw / 2}" y="${ctY + 24}" font-size="10" text-anchor="middle" fill="${col}" data-tip="${tip}">${k}×</text>`;
    }
    const tahunan = b % 100 === 1 || (i === 0 && b % 100 !== 12);
    const lab = tahunan ? `${BLN[(b % 100) - 1]} ${String(Math.floor(b / 100)).slice(2)}` : BLN[(b % 100) - 1];
    if (n <= 26 || i % 2 === 0 || b % 100 === 1) g += `<text x="${x + cw / 2}" y="${labY}" font-size="10.5" text-anchor="middle" fill="${b % 100 === 1 ? '#0E1726' : '#5F6879'}" font-weight="${b % 100 === 1 ? 700 : 400}">${lab}</text>`;
  });
  g += `<text x="${L - 6}" y="${ctY + 4}" font-size="10.5" text-anchor="end" fill="#5F6879">CT</text>`;
  // v1.11: garis putus-putus rata-rata token 3 bulan sebelum dan sesudah CT terakhir
  const ca = s.ctAkhir;
  if (ca && ca.seb && ca.ses) {
    const garis = (seg, col, lab) => {
      const i0 = bl.indexOf(seg.a), i1 = bl.indexOf(seg.z);
      if (i0 < 0 || i1 < 0) return '';
      const x0 = xi(i0) + 3, x1 = xi(i1) + cw - 3, yy = y(seg.v);
      const tip = esc(`${lab}: rata-rata ${num(seg.v)} kWh/bulan (${blthLabel(seg.a)} – ${blthLabel(seg.z)})`);
      return `<line x1="${x0}" x2="${x1}" y1="${yy}" y2="${yy}" stroke="${col}" stroke-width="2.2" stroke-dasharray="6 4"/><rect x="${x0}" y="${yy - 5}" width="${x1 - x0}" height="10" fill="transparent" data-tip="${tip}"/>`
        + `<text x="${x1}" y="${yy - 5}" font-size="10" font-weight="700" text-anchor="end" fill="${col}">${num(seg.v)}</text>`;
    };
    const t = ca.turun ?? 0;
    g += garis(ca.seb, WARNA.ctSeb, `Sebelum CT ${blthLabel(ca.m)}`)
      + garis(ca.ses, t >= 20 ? WARNA.ctTurun : WARNA.ctSeb, `Sesudah CT ${blthLabel(ca.m)}${ca.turun !== undefined ? ` (${t > 0 ? 'turun' : 'naik'} ${num(Math.abs(t))}%)` : ''}`);
  }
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
  return `<div style="overflow-x:auto"><svg viewBox="0 0 ${W} ${H}" width="100%" style="min-width:${Math.min(W, 560)}px;max-height:340px" role="img" aria-label="Grafik token per bulan dengan titik Clear Tamper dan tanggal pemeriksaan">
    <defs><pattern id="hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="6" stroke="#E4E7EC" stroke-width="2"/></pattern></defs>${g}</svg></div>`;
}
