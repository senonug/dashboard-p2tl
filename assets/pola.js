// Tab "Pola temuan" halaman Prabayar (v1.9b).
// Data dari f_pola_pra (tabel pola_pra yang dihitung ulang otomatis setelah unggah).
import { esc, num, pct, rp, kpi, card, grid, table, empty, legend, tglPendek, blthLabel, exportXlsx } from './ui.js';

const DIM = {
  ct: { label: 'Clear Tamper', i: 0, key: 'ct_b', opts: [['0', 'Tidak ada CT'], ['1', 'CT 1 kali'], ['2-3', 'CT 2–3 kali'], ['4+', 'CT ≥4 kali']], na: 'Data CT belum ada' },
  tok: { label: 'Pembelian pulsa', i: 2, key: 'tok_b', opts: [['stabil', 'Stabil / naik'], ['t20', 'Turun 20–50%'], ['t50', 'Turun ≥50%'], ['nol1', 'Tidak beli 1 bulan'], ['nol2', 'Tidak beli ≥2 bulan'], ['olap0', 'Tidak pernah ada di OLAP']], na: 'Data token kurang' },
  jn: { label: 'Jam nyala', i: 3, key: 'jn_b', opts: [['lt20', '< 20 jam'], ['20-40', '20–40 jam'], ['40-80', '40–80 jam'], ['gt80', '> 80 jam']], na: 'Tidak bisa dihitung' },
  th: { label: 'Tahun meter', i: 4, key: 'th_b', opts: [['le2012', '≤ 2012'], ['2013-2018', '2013–2018'], ['ge2019', '≥ 2019']], na: 'Tidak tercatat di DIL' },
};
const CT_ADA = new Set(['1', '2-3', '4+']);
const TURUN = new Set(['t20', 't50', 'nol1', 'nol2']);
const KECIL = 10; // temuan < 10 = sampel kecil
const W = { tinggi: '#e34948', sedang: '#eda100', rendah: '#B7BDC7', kecil: '#D5D9E0', base: '#0E1726' };

const st = { from: null, to: null, data: null, mRow: 'ct', mCol: 'tok', kGol: '', kDist: '', kInd: [], kAll: false };
const ym = (iso) => iso.slice(0, 7);
const endOf = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };

export async function polaTab(ctx, box, bukaProfil) {
  box.innerHTML = '<div class="loading"><span class="spin"></span>Menghitung pola…</div>';
  const from = st.from ? st.from + '-01' : '2000-01-01', to = st.to ? endOf(st.to) : '2100-12-31';
  let d;
  try { d = await ctx.rpc('f_pola_pra', { p_from: from, p_to: to }); }
  catch (e) {
    box.innerHTML = /f_pola_pra/.test(e.message) ? '<div class="note warn">Fungsi Pola temuan belum terpasang di database. Admin perlu menjalankan <b>supabase/update-v1.9b.sql</b> di Supabase SQL Editor.</div>' : `<div class="note warn">${esc(e.message)}</div>`;
    return;
  }
  if (!ctx.alive()) return;
  st.data = d;
  if (!d.min) { box.innerHTML = card('Pola temuan prabayar', '', `<div class="note">Belum ada pemeriksaan prabayar yang bisa dihubungkan dengan data OLAP prabayar. Pastikan OLAP prabayar dan data pemeriksaan sudah diunggah, lalu klik hitung ulang.</div>${tombolHitung(ctx)}`); ikatHitung(ctx, box, bukaProfil); return; }
  if (!st.from) { st.from = ym(d.min); st.to = ym(d.max); }
  const base = d.n ? d.t / d.n * 100 : 0;
  const G = d.grup.map((r) => ({ ct: r[0], vcc: r[1], tok: r[2], jn: r[3], th: r[4], merk: r[5], n: r[6], t: r[7] }));
  const sum = (pred) => G.reduce((a, g) => (pred(g) ? { n: a.n + g.n, t: a.t + g.t } : a), { n: 0, t: 0 });
  const ctx2 = { d, G, sum, base };

  const kontrol = `<form class="filters" id="pof" style="align-items:flex-end">
      <div class="fld"><label for="pod">PEMERIKSAAN DARI BULAN</label><input type="month" id="pod" value="${st.from}" min="${ym(d.min)}" max="${ym(d.max)}"></div>
      <div class="fld"><label for="pos">SAMPAI BULAN</label><input type="month" id="pos" value="${st.to}" min="${ym(d.min)}" max="${ym(d.max)}"></div>
      <button class="btn pri" type="submit">Terapkan</button><div class="spacer"></div>
      <div class="sub" style="margin:0;max-width:360px">Dihitung otomatis setelah unggah. Terakhir ${d.dibuat ? tglPendek(d.dibuat) + ' ' + new Date(d.dibuat).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '–'}.</div>${tombolHitung(ctx)}</form>`;
  const kp = grid([
    kpi('Pemeriksaan prabayar', num(d.n), `${rentangBln(st.from, st.to)}`),
    kpi('Temuan', num(d.t), 'P1–P4, K1–K2'),
    kpi('Hit rate rata-rata', pct(base, 2), 'Garis pembanding di setiap kartu'),
    kpi('Kelengkapan data', `${pct(d.n ? d.cak_tok / d.n * 100 : 0, 0)} token`, `${pct(d.n ? d.cak_ct / d.n * 100 : 0, 0)} punya data CT pada jendela`),
  ].join(''), 190);
  const catatan = `<div class="note"><b>Kartu di bawah</b> merangkum semua pemeriksaan pada periode terpilih. Setiap pemeriksaan dilihat dari kondisinya <b>3 bulan sebelum bulan pemeriksaan</b>. Bulan pemeriksaan sendiri tidak dihitung, karena CT bisa terbit akibat tindakan petugas P2TL di bulan itu. Penurunan token = rata-rata 3 bulan itu dibanding 3 bulan sebelumnya. Bar menunjukkan hit rate tiap kelompok; garis tegak = hit rate rata-rata. Kelompok dengan kurang dari ${KECIL} temuan diberi arsir (sampel kecil, jangan dijadikan pegangan). Klik baris untuk melihat daftar pelanggannya.</div>`;

  box.innerHTML = kontrol + kp
    + telusur(d)
    + catatan
    + legend([['≥3× rata-rata', W.tinggi], ['1,5–3× rata-rata', W.sedang], ['di bawah 1,5×', W.rendah], [`sampel kecil (<${KECIL} temuan)`, W.kecil], ['garis tegak = hit rate rata-rata', W.base]])
    + `<div class="grid" style="--min:420px">${kartuCt(ctx2)}${kartuTok(ctx2)}${kartuJn(ctx2)}${kartuMeter(ctx2)}</div>`
    + `<div id="pdaftar"></div>`
    + matriks(ctx2);

  const f = box.querySelector('#pof');
  f.onsubmit = (e) => { e.preventDefault(); let a = f.querySelector('#pod').value, z = f.querySelector('#pos').value; if (!a || !z) return; if (a > z) [a, z] = [z, a]; st.from = a; st.to = z; polaTab(ctx, box, bukaProfil); };
  ikatHitung(ctx, box, bukaProfil);
  box.querySelectorAll('[data-pf]').forEach((el) => { el.onclick = () => daftar(ctx, box, JSON.parse(el.dataset.pf), el.dataset.pl, bukaProfil); });
  box.querySelectorAll('[data-md]').forEach((s) => { s.onchange = () => { st[s.dataset.md] = s.value; polaTab(ctx, box, bukaProfil); }; });
  ikatTelusur(ctx, box, d, bukaProfil);
}

function rentangBln(a, z) { const f = (m) => blthLabel(Number(m.replace('-', ''))); return a === z ? f(a) : `${f(a)} – ${f(z)}`; }
function tombolHitung(ctx) { return ['uploader', 'admin'].includes(ctx.me?.role) ? '<button class="btn" type="button" id="pohit">Hitung ulang</button>' : ''; }
function ikatHitung(ctx, box, bukaProfil) {
  const b = box.querySelector('#pohit'); if (!b) return;
  b.onclick = async () => { b.disabled = true; b.textContent = 'Menghitung… (±20 detik)'; try { await ctx.rpc('f_hitung_pola_pra', {}, { cache: false }); await ctx.refresh(); polaTab(ctx, box, bukaProfil); } catch (e) { b.textContent = 'Gagal: ' + e.message; } };
}

// ---------- kartu ----------
function baris(c, label, pred, f, { muted = false } = {}) {
  const { n, t } = c.sum(pred);
  return { label, n, t, f, muted };
}
function kartu(c, judul, rows, note = '') {
  const mx = Math.max(c.base * 3.2, ...rows.filter((r) => r.n && !r.muted).map((r) => (r.t / r.n) * 100)) || 1;
  const html = rows.map((r) => {
    if (r.sep) return `<div class="posep">${esc(r.sep)}</div>`;
    const rate = r.n ? (r.t / r.n) * 100 : null, lift = rate !== null && c.base ? rate / c.base : null;
    const kecil = r.t < KECIL;
    const col = r.muted ? W.rendah : kecil ? W.kecil : lift >= 3 ? W.tinggi : lift >= 1.5 ? W.sedang : W.rendah;
    const tip = `${r.label}: ${num(r.t)} temuan dari ${num(r.n)} pemeriksaan` + (rate !== null ? ` · hit rate ${pct(rate, 2)}${lift !== null ? ` (${num(lift, 1)}× rata-rata)` : ''}` : '') + (kecil && !r.muted && r.n ? ' · sampel kecil' : '');
    const w = rate !== null ? Math.max((rate / mx) * 100, rate ? 1 : 0) : 0;
    return `<button type="button" class="porow${r.muted ? ' mut' : ''}" data-pf='${esc(JSON.stringify(r.f))}' data-pl="${esc(judul + ': ' + r.label)}" data-tip="${esc(tip)}" ${r.n ? '' : 'disabled'}>
      <span class="pol">${esc(r.label)}</span>
      <span class="pot"><i style="width:${w.toFixed(1)}%;background:${col}${kecil && !r.muted ? ';background-image:repeating-linear-gradient(45deg,transparent 0 3px,rgba(0,0,0,.13) 3px 5px)' : ''}"></i><b style="left:${((c.base / mx) * 100).toFixed(1)}%"></b></span>
      <span class="pov"><b>${rate === null ? '–' : pct(rate, 2)}</b> <small>${num(r.t)}/${num(r.n)}</small></span></button>`;
  }).join('');
  return `<section class="card" style="gap:10px"><div><h2>${judul}</h2>${note ? `<p class="sub">${note}</p>` : ''}</div><div class="pobars">${html}</div></section>`;
}
function kartuCt(c) {
  const rows = DIM.ct.opts.map(([k, l]) => baris(c, l, (g) => g.ct === k, { ct_b: k }));
  rows.push(baris(c, 'CT lewat VCC', (g) => g.vcc, { vcc: true }));
  rows.push(baris(c, 'CT lalu token turun / tidak beli', (g) => CT_ADA.has(g.ct) && TURUN.has(g.tok), { ct_ada: true, tok_turun: true }));
  rows.push(baris(c, DIM.ct.na, (g) => g.ct === 'na', { ct_b: 'na' }, { muted: true }));
  return kartu(c, 'Clear Tamper', rows, 'Jumlah CT dalam 3 bulan sebelum pemeriksaan. VCC = diminta lewat command center tanpa petugas.');
}
function kartuTok(c) {
  const rows = DIM.tok.opts.map(([k, l]) => baris(c, l, (g) => g.tok === k, { tok_b: k }));
  rows.push(baris(c, DIM.tok.na, (g) => g.tok === 'na', { tok_b: 'na' }, { muted: true }));
  return kartu(c, 'Pembelian pulsa', rows, 'Rata-rata token 3 bulan sebelum pemeriksaan dibanding 3 bulan sebelumnya. "Tidak pernah ada di OLAP" = IDPEL tidak muncul di satu pun bulan OLAP yang sudah diunggah.') .replace('</section>', tren(c.d) + '</section>');
}
function kartuJn(c) {
  const rows = DIM.jn.opts.map(([k, l]) => baris(c, l, (g) => g.jn === k, { jn_b: k }));
  rows.push(baris(c, DIM.jn.na, (g) => g.jn === 'na', { jn_b: 'na' }, { muted: true }));
  return kartu(c, 'Jam nyala', rows, 'Rata-rata kWh token sebulan ÷ daya (kVA), 3 bulan sebelum pemeriksaan.');
}
function kartuMeter(c) {
  const rows = [{ sep: 'Tahun meter' }, ...DIM.th.opts.map(([k, l]) => baris(c, l, (g) => g.th === k, { th_b: k })),
    baris(c, DIM.th.na, (g) => g.th === 'na', { th_b: 'na' }, { muted: true }), { sep: 'Merk meter (8 terbanyak)' }];
  for (const m of c.d.top) rows.push(baris(c, m, (g) => g.merk === m, { merk_b: m }));
  rows.push(baris(c, 'Merk lainnya', (g) => g.merk === 'LAINNYA', { merk_b: 'LAINNYA', top: c.d.top }));
  rows.push(baris(c, 'Merk tidak tercatat', (g) => g.merk === 'na', { merk_b: 'na' }, { muted: true }));
  return kartu(c, 'Informasi meter', rows, 'Tahun tera dan merk meter menurut DIL.');
}

// Grafik rata-rata token sebelum pemeriksaan (indeks: pembanding bulan ke-6…4 = 100)
function tren(d) {
  const T = d.tren.map((r) => ({ tem: r[0], pos: r[1], idx: +r[2], n: r[3] }));
  const s = (tem) => T.filter((r) => r.tem === tem && r.n >= (tem ? 3 : 20)).sort((a, b) => a.pos - b.pos);
  const a = s(true), b = s(false);
  if (!a.length && !b.length) return '<div class="sub">Grafik tren token muncul setelah ada pemeriksaan dengan data token minimal 6 bulan sebelumnya.</div>';
  const all = [...a, ...b].map((r) => r.idx);
  let lo = Math.min(60, ...all), hi = Math.max(130, ...all);
  const Wd = 520, H = 190, L = 40, R = 10, Tp = 14, B = 26, iw = Wd - L - R, ih = H - Tp - B;
  const x = (p) => L + ((p - 1) / 11) * iw, y = (v) => Tp + (1 - (v - lo) / (hi - lo)) * ih;
  let g = `<rect x="${x(9.5)}" y="${Tp}" width="${x(12.5) - x(9.5)}" height="${ih}" fill="#FFF4D6"/><text x="${x(11)}" y="${Tp + 12}" font-size="10" text-anchor="middle" fill="#8A5A00">jendela</text>`;
  g += `<rect x="${x(6.5)}" y="${Tp}" width="${x(9.5) - x(6.5)}" height="${ih}" fill="#F0F2F5"/><text x="${x(8)}" y="${Tp + 12}" font-size="10" text-anchor="middle" fill="#5F6879">pembanding</text>`;
  for (const t of [lo, 100, hi]) g += `<line x1="${L}" x2="${Wd - R}" y1="${y(t)}" y2="${y(t)}" stroke="${t === 100 ? '#9AA3B2' : '#E4E7EC'}" ${t === 100 ? '' : 'stroke-dasharray="3 3"'}/><text x="${L - 5}" y="${y(t) + 4}" font-size="10" text-anchor="end" fill="#5F6879">${num(t)}</text>`;
  for (let p = 1; p <= 12; p++) if (p % 2 === 0 || p === 1) g += `<text x="${x(p)}" y="${H - 8}" font-size="10" text-anchor="middle" fill="#5F6879">−${13 - p}</text>`;
  const line = (rs, c, nm) => (rs.length ? `<polyline fill="none" stroke="${c}" stroke-width="2.2" points="${rs.map((r) => `${x(r.pos)},${y(r.idx)}`).join(' ')}"/>` + rs.map((r) => `<circle cx="${x(r.pos)}" cy="${y(r.idx)}" r="4" fill="${c}" stroke="#fff" stroke-width="1.5" data-tip="${esc(`${nm} · ${13 - r.pos} bulan sebelum pemeriksaan: indeks ${num(r.idx, 1)} (n=${num(r.n)})`)}"/>`).join('') : '');
  g += line(b, '#9AA3B2', 'Sesuai') + line(a, '#e34948', 'Temuan');
  return `<div style="border-top:1px solid var(--line2);padding-top:10px"><div style="font-weight:700;font-size:13px">Rata-rata token menjelang pemeriksaan</div>
    <p class="sub" style="margin:2px 0 4px">Indeks token per bulan (rata-rata bulan ke-6 s.d. ke-4 sebelum pemeriksaan = 100). Garis merah turun tajam = pelanggan temuan rata-rata mengurangi pembelian token menjelang pemeriksaan.</p>
    <svg viewBox="0 0 ${Wd} ${H}" width="100%" role="img" aria-label="Indeks token sebelum pemeriksaan, temuan dibanding Sesuai">${g}</svg>${legend([['Temuan', '#e34948'], ['Sesuai', '#9AA3B2']])}</div>`;
}

// ---------- matriks gabungan ----------
function matriks(c) {
  const R = DIM[st.mRow], K = DIM[st.mCol];
  const sel = (id, v) => `<select data-md="${id}">${Object.entries(DIM).map(([k, x]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${x.label}</option>`).join('')}</select>`;
  let head = `<tr><th style="text-align:left">${esc(R.label)} ↓ · ${esc(K.label)} →</th>${K.opts.map(([, l]) => `<th>${esc(l)}</th>`).join('')}</tr>`;
  const body = R.opts.map(([rk, rl]) => `<tr><th style="text-align:left">${esc(rl)}</th>${K.opts.map(([kk, kl]) => {
    if (st.mRow === st.mCol) return '<td class="mx0">–</td>';
    const { n, t } = c.sum((g) => g[st.mRow] === rk && g[st.mCol] === kk);
    if (!n) return '<td class="mx0">–</td>';
    const rate = (t / n) * 100, lift = c.base ? rate / c.base : 0, kecil = t < KECIL;
    const bg = lift >= 3 ? (kecil ? '#F9CFCB' : '#e34948') : lift >= 1.5 ? (kecil ? '#FBE5B5' : '#F6C35B') : lift >= 0.8 ? '#F0F2F5' : '#FAFBFC';
    const fg = lift >= 3 && !kecil ? '#fff' : '#0E1726';
    const f = { [R.key]: rk, [K.key]: kk };
    return `<td><button type="button" class="mxc" style="background:${bg};color:${fg}" data-pf='${esc(JSON.stringify(f))}' data-pl="${esc(`${rl} × ${kl}`)}" data-tip="${esc(`${rl} × ${kl}: ${num(t)} temuan dari ${num(n)} pemeriksaan (${num(lift, 1)}× rata-rata)${kecil ? ' · sampel kecil' : ''}`)}"><b>${pct(rate, 1)}</b>${kecil ? '*' : ''}<small>${num(t)}/${num(n)}</small></button></td>`;
  }).join('')}</tr>`).join('');
  return card('Gabungan dua tanda', `Hit rate untuk setiap pasangan kelompok. Warna merah = ≥3× rata-rata, kuning = 1,5–3×. Tanda * = kurang dari ${KECIL} temuan. Kelompok "data belum ada" tidak ditampilkan di sini.`,
    `<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end"><div class="fld"><label>BARIS</label>${sel('mRow', st.mRow)}</div><div class="fld"><label>KOLOM</label>${sel('mCol', st.mCol)}</div></div>
     <div class="tbox"><table class="tbl mx"><thead>${head}</thead><tbody>${body}</tbody></table></div>`);
}

// ---------- daftar pelanggan satu kelompok ----------
const TOKL = Object.fromEntries([...DIM.tok.opts, ['na', 'Data kurang']]);
async function daftar(ctx, box, f, label, bukaProfil) {
  const el = box.querySelector('#pdaftar');
  el.innerHTML = '<div class="loading"><span class="spin"></span>Memuat daftar…</div>';
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const from = st.from + '-01', to = endOf(st.to);
  let r;
  try { r = await ctx.rpc('f_pola_pra_daftar', { p_from: from, p_to: to, p_f: f, p_limit: 1000 }, { cache: false }); }
  catch (e) { el.innerHTML = `<div class="note warn">${esc(e.message)}</div>`; return; }
  const cols = [{ h: 'IDPEL', k: 'idpel', f: (v) => `<span class="mono">${esc(v)}</span>` }, { h: 'Nama', k: 'nama', f: (v) => esc(v || '–') },
    { h: 'Diperiksa', k: 'tgl', f: (v) => tglPendek(v) }, { h: 'Hasil', k: 'gol', f: (v) => (v === 'Sesuai' ? '<span class="chip good">Sesuai</span>' : `<span class="chip crit">${esc(v)}</span>`) },
    { h: 'Rp TS', k: 'rupiah_ts', r: 1, f: (v) => (v ? rp(v) : '–') }, { h: 'CT', k: 'ct_n', r: 1, f: (v, x) => (v === null ? '–' : `${num(v)}${x.vcc ? ' <small style="color:#b42318">VCC</small>' : ''}`) },
    { h: 'Token sebelum → jendela', k: 'w1', r: 1, f: (v, x) => `${x.w0 === null ? '–' : num(x.w0)} → ${v === null ? '–' : num(v)} kWh <small style="color:var(--muted)">${esc(TOKL[x.tok_b] || '')}</small>` },
    { h: 'Jam nyala', k: 'jn', r: 1, f: (v) => (v === null ? '–' : num(v)) }, { h: 'Meter', k: 'merk', f: (v, x) => `${esc(v || '–')}${x.th ? ` (${x.th})` : ''}` },
    { h: '', k: 'idpel', f: () => '<span class="pklink">Profil →</span>' }];
  el.innerHTML = card(`Daftar: ${esc(label)}`, `${num(r.total)} pemeriksaan, ${num(r.temuan)} temuan (${pct(r.total ? r.temuan / r.total * 100 : 0, 2)}). ${r.total > r.rows.length ? `Menampilkan ${num(r.rows.length)} pertama; temuan di atas.` : 'Temuan di atas.'} Klik baris untuk membuka profil pelanggan.`,
    `<div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn sm" type="button" id="pdx">Unduh Excel</button><button class="btn sm" type="button" id="pdc">Tutup</button></div>` + table(cols, r.rows, { onRow: true, maxh: 460 }));
  el.querySelector('#pdc').onclick = () => { el.innerHTML = ''; };
  el.querySelector('#pdx').onclick = () => exportXlsx(`pola-prabayar-${label.replace(/[^\w]+/g, '-').slice(0, 40)}.xlsx`, [['Daftar', r.rows.map((x) => ({ IDPEL: x.idpel, Nama: x.nama, Gardu: x.gardu, Kecamatan: x.kecamatan, 'Tgl periksa': x.tgl, Hasil: x.gol, 'Rp TS': x.rupiah_ts, 'CT 3 bln': x.ct_n, VCC: x.vcc ? 'Ya' : '', 'Token pembanding (kWh)': x.w0, 'Token jendela (kWh)': x.w1, 'Kelompok token': TOKL[x.tok_b], 'Jam nyala': x.jn, 'Merk meter': x.merk, 'Tahun meter': x.th, Daya: x.daya }))]]);
  el.querySelectorAll('tr.click').forEach((tr) => { tr.onclick = () => bukaProfil(r.rows[+tr.dataset.i].idpel); });
}

// ---------- telusur balik ----------
// ---------- telusur balik ----------
const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
// Ciri turunan satu kasus (dihitung sekali per kasus)
function olahKasus(k) {
  if (k._x) return k._x;
  const tok = k.tok || [], ctm = k.ctm || [], vc = k.vccm || [];
  const ubah = k.w0 > 0 && k.w1 !== null ? (k.w1 - k.w0) / k.w0 * 100 : null;
  const dist = k.tok_b === 'olap0' ? 'olap0' : TURUN_BELI.has(k.tok_b) ? 'nol' : (k.tok_b === 't20' || k.tok_b === 't50') ? 'turun' : k.tok_b === 'stabil' ? 'stabil' : 'kurang';
  const ctIdx = ctm.map((v, i) => (v > 0 ? i : -1)).filter((i) => i >= 0);
  let setelahCt = null;
  if (ctIdx.length) {
    const f = ctIdx[0];
    const seb = [], ses = [];
    for (let i = Math.max(0, f - 3); i < f; i++) if (tok[i] !== null && tok[i] !== undefined) seb.push(+tok[i]);
    for (let i = f; i <= Math.min(11, f + 2); i++) if (tok[i] !== null && tok[i] !== undefined) ses.push(+tok[i]);
    const a = avg(seb), z = avg(ses);
    if (a && z !== null) setelahCt = { a, z, pct: (z - a) / a * 100, bulan: f };
  }
  const x = {
    dist, ubah, setelahCt,
    berToken: !['na', 'olap0'].includes(k.tok_b),
    berCt: ctm.some((v) => v !== null && v !== undefined),
    ct12: ctIdx.length > 0, ctN: ctIdx.reduce((a, i) => a + ctm[i], 0),
    vcc12: ctIdx.some((i) => vc[i]),
    jarak: ctIdx.length ? 12 - ctIdx[ctIdx.length - 1] : null,
  };
  k._x = x;
  return x;
}
const TURUN_BELI = new Set(['nol1', 'nol2']);
const DIST = [['stabil', 'Stabil/naik', '#B4B2A9', '#2C2C2A'], ['turun', 'Turun', '#E24B4A', '#fff'], ['nol', 'Tidak beli', '#EF9F27', '#412402'], ['olap0', 'Tidak di OLAP', '#7F77DD', '#fff'], ['kurang', 'Data kurang', '#E4E7EC', '#5F5E5A']];
// [kunci, label, kelompok, syarat, penyebut, keterangan penyebut]
const IND = [
  ['tt', 'Turun ≥20% atau tidak beli', 'tok', (k, x) => TURUN.has(k.tok_b), (k, x) => x.berToken, 'berdata token'],
  ['t50', 'Turun ≥50%', 'tok', (k) => k.tok_b === 't50', (k, x) => x.berToken, 'berdata token'],
  ['nol', 'Tidak beli ≥1 bulan', 'tok', (k) => TURUN_BELI.has(k.tok_b), (k, x) => x.berToken, 'berdata token'],
  ['olap0', 'Tidak pernah ada di OLAP', 'tok', (k) => k.tok_b === 'olap0', () => true, ''],
  ['jn40', 'Jam nyala < 40 jam', 'tok', (k) => k.jn !== null && k.jn < 40, (k) => k.jn !== null, 'berdata jam nyala'],
  ['ct12', 'Ada CT dalam 12 bulan', 'ct', (k, x) => x.ct12, (k, x) => x.berCt, 'berdata CT'],
  ['ct3', 'Ada CT dalam 3 bulan', 'ct', (k) => CT_ADA.has(k.ct_b), (k) => k.ct_b !== 'na', 'berdata CT'],
  ['vcc', 'CT lewat VCC', 'ct', (k, x) => x.vcc12, (k, x) => x.berCt, 'berdata CT'],
  ['ctt', 'Token turun ≥20% setelah CT', 'ct', (k, x) => x.setelahCt && x.setelahCt.pct <= -20, (k, x) => !!x.setelahCt, 'ber-CT dan berdata token'],
];
function lolosDasar(k) { return !st.kGol || k.gol === st.kGol; }
function lolos(k) {
  if (!lolosDasar(k)) return false;
  const x = olahKasus(k);
  if (st.kDist && x.dist !== st.kDist) return false;
  for (const key of st.kInd) { const ind = IND.find((i) => i[0] === key); if (ind && !ind[3](k, x)) return false; }
  return true;
}
function blthKe(tgl, mundur) { let y = +tgl.slice(0, 4), m = +tgl.slice(5, 7) - mundur; while (m < 1) { m += 12; y--; } return { y, m }; }
function labelBln(tgl, mundur) { const { y, m } = blthKe(tgl, mundur); return `${BLN[m - 1]}${m === 1 ? ' ' + String(y).slice(2) : ''}`; }
function spark(k) {
  const tok = k.tok || [], ctm = k.ctm || [], vc = k.vccm || [];
  let i0 = tok.findIndex((v) => v !== null && v !== undefined); if (i0 < 0) i0 = 9;
  const idx = []; for (let i = i0; i < 12; i++) idx.push(i);
  const ada = idx.filter((i) => tok[i] !== null && tok[i] !== undefined).length;
  const mx = Math.max(1, ...idx.map((i) => +tok[i] || 0));
  const cw = 15, h = 30, W = 12 * cw + 34;
  const x0 = (12 - idx.length) * cw; // rata kanan: bulan terakhir selalu tepat sebelum garis P2TL
  let g = '';
  idx.forEach((i, j) => {
    const x = x0 + j * cw + 2, v = tok[i];
    if (v === null || v === undefined) g += `<rect x="${x}" y="${h - 3}" width="${cw - 4}" height="3" fill="#F0F2F5"/>`;
    else if (+v === 0) g += `<rect x="${x}" y="${h - 2}" width="${cw - 4}" height="2" fill="#B7BDC7"/>`;
    else g += `<rect x="${x}" y="${h - (v / mx) * (h - 2)}" width="${cw - 4}" height="${(v / mx) * (h - 2)}" fill="${i >= 9 ? '#185FA5' : '#85B7EB'}" rx="1.5"/>`;
    const n = ctm[i] || 0;
    for (let q = 0; q < Math.min(n, 3); q++) g += `<circle cx="${x + (cw - 4) / 2 + (q - (Math.min(n, 3) - 1) / 2) * 4}" cy="${h + 5}" r="2" fill="${vc[i] ? '#e34948' : '#eda100'}"/>`;
  });
  const xp = 12 * cw + 4;
  g += `<line x1="${xp}" y1="0" x2="${xp}" y2="${h}" stroke="#7F77DD" stroke-dasharray="2 2"/><text x="${xp + 3}" y="9" font-size="8.5" fill="#534AB7">P2TL</text>`;
  g += `<text x="${x0 + 2}" y="${h + 16}" font-size="9" fill="#888780">${labelBln(k.tgl, 12 - idx[0])}</text><text x="${12 * cw}" y="${h + 16}" font-size="9" fill="#888780" text-anchor="end">${labelBln(k.tgl, 1)}</text>`;
  if (k.tok_b === 'olap0' && !tok.some((v) => v > 0)) g += `<text x="${x0 + (12 * cw - x0) / 2}" y="${h / 2 + 2}" font-size="9.5" text-anchor="middle" fill="#534AB7">tidak pernah ada di OLAP</text>`;
  else if (ada < 3) g += `<text x="${Math.max(4, x0 - 4)}" y="${h / 2 + 2}" font-size="9" text-anchor="${x0 > 60 ? 'end' : 'start'}" fill="#888780">data token baru ${ada} bulan</text>`;
  const tip = idx.map((i) => `${labelBln(k.tgl, 12 - i)}: ${tok[i] === null || tok[i] === undefined ? 'OLAP belum ada' : +tok[i] === 0 ? 'tidak beli' : num(tok[i]) + ' kWh'}${ctm[i] ? `, CT ${ctm[i]}×${vc[i] ? ' (VCC)' : ''}` : ''}`).join('\n');
  return `<svg width="100%" height="${h + 20}" viewBox="0 0 ${W} ${h + 20}" data-tip="${esc(tip)}" role="img" aria-label="Token dan CT sebelum pemeriksaan">${g}</svg>`;
}
function labelPola(k, x) {
  const L = [];
  if (k.tok_b === 'olap0') L.push(['olap', 'Tidak pernah ada di OLAP']);
  else if (k.tok_b === 'nol2') L.push(['crit', 'Tidak beli ≥2 bln']);
  else if (k.tok_b === 'nol1') L.push(['crit', 'Tidak beli 1 bln']);
  else if (k.tok_b === 't50' || k.tok_b === 't20') L.push(['crit', `Turun ${num(Math.abs(x.ubah ?? 0))}%`]);
  else if (k.tok_b === 'stabil') L.push(x.ubah !== null && x.ubah >= 20 ? ['good', `Naik ${num(x.ubah)}%`] : ['', 'Stabil']);
  else L.push(['', 'Data token kurang']);
  if (x.ct12) L.push([x.vcc12 ? 'crit' : 'warn', `CT ${num(x.ctN)}×${x.vcc12 ? ' VCC' : ''}`]);
  if (k.jn !== null && k.jn < 40 && k.tok_b !== 'olap0') L.push(['warn', `Jam nyala ${num(k.jn)}`]);
  return L.map(([c, t]) => `<span class="chip ${c}">${esc(t)}</span>`).join('');
}
function kartuKasus(k, i) {
  const x = olahKasus(k);
  const janggal = (+k.rupiah_ts || 0) >= 1e9;
  const kosong = [9, 10, 11].filter((i) => (k.tok || [])[i] === null || (k.tok || [])[i] === undefined).map((i) => labelBln(k.tgl, 12 - i));
  const tokLine = k.tok_b === 'olap0' ? '0 kWh tercatat di OLAP' : k.tok_b === 'na' ? (kosong.length ? `OLAP ${kosong.join(', ')} belum diunggah` : '') : k.w0 !== null && k.w1 !== null
    ? `3 bln: ${num(k.w0)} → ${num(k.w1)} kWh${x.ubah !== null ? ` (${x.ubah >= 0 ? '+' : '−'}${num(Math.abs(x.ubah))}%)` : ''}` : '';
  const ct = x.setelahCt ? `<span class="ktl" style="color:${x.setelahCt.pct <= -20 ? '#B42318' : 'var(--muted)'}">Setelah CT ${labelBln(k.tgl, 12 - x.setelahCt.bulan)}: ${num(x.setelahCt.a)} → ${num(x.setelahCt.z)} kWh (${x.setelahCt.pct >= 0 ? '+' : '−'}${num(Math.abs(x.setelahCt.pct))}%)</span>` : '';
  return `<button type="button" class="ktile${janggal ? ' kwarn' : ''}" data-k="${i}" title="Buka profil ${esc(k.idpel)}">
      <span class="kth"><span class="mono">${esc(k.idpel)}</span><span class="chip crit">${esc(k.gol)}</span></span>
      <span class="kts">${tglPendek(k.tgl)}${k.nama ? ' · ' + esc(k.nama) : ''}</span>
      <span class="ktag">${labelPola(k, x)}</span>
      ${tokLine ? `<span class="ktl">${esc(tokLine)}</span>` : ''}${ct}
      ${spark(k)}
      <span class="ktf"><span${janggal ? ' style="color:#8A5A00;font-weight:700"' : ''}>${k.rupiah_ts ? 'TS ' + rp(k.rupiah_ts) : 'TS –'}${janggal ? ' ⚠ cek data' : ''}</span><span class="pklink">Profil →</span></span></button>`;
}
function telusur(d) {
  const gol = [...new Set(d.kasus.map((k) => k.gol))].sort();
  const dasar = d.kasus.filter(lolosDasar);
  dasar.forEach(olahKasus);
  const ks = d.kasus.filter(lolos);
  const nDist = Object.fromEntries(DIST.map(([kk]) => [kk, dasar.filter((k) => k._x.dist === kk).length]));
  const bar = dasar.length ? `<div class="kdist">${DIST.filter(([kk]) => nDist[kk]).map(([kk, l, bg, fg]) => `<button type="button" data-dist="${kk}" class="${st.kDist === kk ? 'on' : ''}" style="flex:${nDist[kk]};background:${bg};color:${fg}" data-tip="${esc(`${l}: ${num(nDist[kk])} dari ${num(dasar.length)} kasus — klik untuk menyaring`)}">${esc(l)} ${num(nDist[kk])}</button>`).join('')}</div>` : '';
  const indBtn = (grp) => IND.filter((r) => r[2] === grp).map(([key, lab, , cek, pen, ket]) => {
    const den = dasar.filter((k) => pen(k, k._x)), n = den.filter((k) => cek(k, k._x)).length;
    const on = st.kInd.includes(key);
    return `<button type="button" class="kind${on ? ' on' : ''}" data-ind="${key}" ${den.length ? '' : 'disabled'}><b>${num(n)}${den.length ? ' · ' + pct(n / den.length * 100, 0) : ''}</b><span>${esc(lab)}</span><small>${den.length ? `dari ${num(den.length)} kasus${ket ? ' ' + ket : ''}` : 'belum ada data'}</small></button>`;
  }).join('');
  const jr = dasar.map((k) => k._x.jarak).filter((v) => v !== null);
  const jarak = `<div class="kind info"><b>${jr.length >= 3 ? num(avg(jr), 1) + ' bln' : '–'}</b><span>Jarak CT terakhir ke P2TL</span><small>${jr.length >= 3 ? `rata-rata dari ${num(jr.length)} kasus` : jr.length ? `terlalu sedikit kasus (${num(jr.length)})` : 'belum ada kasus ber-CT'}</small></div>`;
  const aktif = [...(st.kDist ? [DIST.find((r) => r[0] === st.kDist)[1]] : []), ...st.kInd.map((key) => IND.find((r) => r[0] === key)[1])];
  const tampil = st.kAll ? ks : ks.slice(0, 12);
  return card('Telusur balik kasus temuan', 'Token dan Clear Tamper sebelum setiap temuan prabayar, kasus terbaru lebih dulu. Klik bagian batang atau indikator untuk menyaring kartu (bisa digabung); klik kartu untuk membuka profil.',
    `<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">
       <div class="fld"><label for="kgol">GOLONGAN</label><select id="kgol"><option value="">Semua golongan</option>${gol.map((g) => `<option ${st.kGol === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></div>
       <div style="flex:1 1 320px;min-width:0"><div style="font-size:12.5px;margin-bottom:4px"><b>${num(dasar.length)} kasus temuan${st.kGol ? ' ' + esc(st.kGol) : ''}</b> — pola token 3 bulan sebelum pemeriksaan:</div>${bar}</div></div>
     <div class="kgrp">PEMBELIAN TOKEN SEBELUM P2TL</div><div class="kinds">${indBtn('tok')}</div>
     <div class="kgrp">CLEAR TAMPER SEBELUM P2TL</div><div class="kinds">${indBtn('ct')}${jarak}</div>
     ${aktif.length ? `<div class="kaktif"><span>Menampilkan ${num(ks.length)} kasus: <b>${esc(aktif.join(' + '))}</b></span><button type="button" class="pklink" id="khapus">Hapus saringan</button></div>` : ''}
     ${ks.length ? `<div class="kgrid">${tampil.map(kartuKasus).join('')}</div>
       ${ks.length > tampil.length ? `<div><button class="btn sm" type="button" id="kall">Tampilkan semua ${num(ks.length)} kasus</button></div>` : ''}` : empty('Tidak ada kasus temuan yang memenuhi saringan ini.')}
     <div class="klegend"><span><i style="background:#85B7EB"></i>token sebelumnya</span><span><i style="background:#185FA5"></i>3 bulan jendela</span><span><i style="background:#B7BDC7;height:2px"></i>tidak beli</span><span>● CT (merah = VCC, kuning = petugas)</span><span style="color:#534AB7">┆ P2TL = bulan pemeriksaan</span></div>`, 'id="ptel"');
}
function ikatTelusur(ctx, box, d, bukaProfil) {
  const el = box.querySelector('#ptel'); if (!el) return;
  const ulang = () => { st.kAll = false; el.outerHTML = telusur(d); ikatTelusur(ctx, box, d, bukaProfil); };
  el.querySelector('#kgol').onchange = (e) => { st.kGol = e.target.value; ulang(); };
  el.querySelectorAll('[data-dist]').forEach((b) => { b.onclick = () => { st.kDist = st.kDist === b.dataset.dist ? '' : b.dataset.dist; ulang(); }; });
  el.querySelectorAll('[data-ind]').forEach((b) => { b.onclick = () => { const k = b.dataset.ind; st.kInd = st.kInd.includes(k) ? st.kInd.filter((x) => x !== k) : [...st.kInd, k]; ulang(); }; });
  const kh = el.querySelector('#khapus'); if (kh) kh.onclick = () => { st.kDist = ''; st.kInd = []; ulang(); };
  const ka = el.querySelector('#kall'); if (ka) ka.onclick = () => { st.kAll = true; el.outerHTML = telusur(d); ikatTelusur(ctx, box, d, bukaProfil); };
  const ks = d.kasus.filter(lolos);
  el.querySelectorAll('[data-k]').forEach((tr) => { tr.onclick = () => bukaProfil(ks[+tr.dataset.k].idpel); });
}
