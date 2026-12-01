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

const st = { from: null, to: null, data: null, mRow: 'ct', mCol: 'tok', kGol: '', kPola: '', kAll: false };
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
const POLA = [['', 'Semua pola'], ['ctj', 'Ada CT di jendela'], ['ct12', 'Ada CT dalam 12 bulan'], ['turun', 'Token turun / tidak beli'], ['ctturun', 'CT lalu token turun']];
function lolos(k) {
  const ct12 = (k.ctm || []).some((v) => v > 0);
  if (st.kGol && k.gol !== st.kGol) return false;
  if (st.kPola === 'ctj') return CT_ADA.has(k.ct_b);
  if (st.kPola === 'ct12') return ct12;
  if (st.kPola === 'turun') return TURUN.has(k.tok_b);
  if (st.kPola === 'ctturun') return CT_ADA.has(k.ct_b) && TURUN.has(k.tok_b);
  return true;
}
function spark(k) {
  const tok = k.tok || [], ctm = k.ctm || [], vc = k.vccm || [];
  const mx = Math.max(1, ...tok.filter((v) => v !== null));
  const cw = 15, h = 30;
  let g = '';
  tok.forEach((v, i) => {
    const x = i * cw + 2;
    if (v === null) g += `<rect x="${x}" y="${h - 6}" width="${cw - 4}" height="6" fill="#F0F2F5"/>`;
    else if (v === 0) g += `<rect x="${x}" y="${h - 2}" width="${cw - 4}" height="2" fill="#B7BDC7"/>`;
    else g += `<rect x="${x}" y="${h - (v / mx) * (h - 2)}" width="${cw - 4}" height="${(v / mx) * (h - 2)}" fill="${i >= 9 ? '#2a78d6' : '#86b6ef'}" rx="1.5"/>`;
    const n = ctm[i] || 0;
    for (let j = 0; j < Math.min(n, 3); j++) g += `<circle cx="${x + (cw - 4) / 2}" cy="${h + 5 + j * 5}" r="2.2" fill="${vc[i] ? '#e34948' : '#eda100'}"/>`;
  });
  const tip = tok.map((v, i) => `${12 - i} bln sblm: ${v === null ? 'OLAP belum ada' : v === 0 ? 'tidak beli' : num(v) + ' kWh'}${ctm[i] ? `, CT ${ctm[i]}×${vc[i] ? ' (VCC)' : ''}` : ''}`).join('\n');
  if (k.tok_b === 'olap0' && !tok.some((v) => v > 0)) g += `<text x="${(12 * cw) / 2}" y="${h / 2 + 2}" font-size="10" text-anchor="middle" fill="#B42318">tidak pernah ada di OLAP</text>`;
  return `<svg width="100%" height="${h + 16}" viewBox="0 0 ${12 * cw + 2} ${h + 16}" preserveAspectRatio="none" data-tip="${esc(tip)}" role="img" aria-label="Token dan CT 12 bulan sebelum pemeriksaan">${g}</svg>`;
}
function telusur(d) {
  const gol = [...new Set(d.kasus.map((k) => k.gol))].sort();
  const ks = d.kasus.filter(lolos);
  const adaCt = ks.filter((k) => (k.ctm || []).some((v) => v !== null));
  const ct12 = adaCt.filter((k) => k.ctm.some((v) => v > 0));
  const adaTok = ks.filter((k) => k.tok_b !== 'na');
  const turun = adaTok.filter((k) => TURUN.has(k.tok_b));
  const jarak = ct12.map((k) => { let i = 11; while (i >= 0 && !(k.ctm[i] > 0)) i--; return 12 - i; });
  const rata = jarak.length ? jarak.reduce((a, b) => a + b, 0) / jarak.length : null;
  const tampil = st.kAll ? ks : ks.slice(0, 12);
  const chips = [`${num(ks.length)} kasus temuan`, adaCt.length ? `${pct(ct12.length / adaCt.length * 100, 0)} ada CT dalam 12 bulan sebelumnya (dari ${num(adaCt.length)} kasus yang punya data CT)` : 'Data CT belum mencakup kasus ini',
    adaTok.length ? `${pct(turun.length / adaTok.length * 100, 0)} token turun ≥20% atau tidak beli (dari ${num(adaTok.length)} kasus yang punya data token)` : '',
    rata !== null ? `CT terakhir rata-rata ${num(rata, 1)} bulan sebelum pemeriksaan` : ''].filter(Boolean);
  const tiles = tampil.map((k, i) => `<button type="button" class="ktile" data-k="${i}" title="Buka profil ${esc(k.idpel)}">
      <span class="kth"><span class="mono">${esc(k.idpel)}</span><span class="chip crit">${esc(k.gol)}</span></span>
      <span class="kts">${tglPendek(k.tgl)}${k.nama ? ' · ' + esc(k.nama) : ''}</span>
      ${spark(k)}
      <span class="ktf"><span>${k.rupiah_ts ? rp(k.rupiah_ts) : 'TS –'}</span><span class="pklink">Profil →</span></span></button>`).join('');
  return card('Telusur balik kasus temuan', 'Token (batang) dan Clear Tamper (titik merah = VCC, kuning = petugas) 12 bulan sebelum setiap temuan, kasus terbaru lebih dulu. Batang biru tua = 3 bulan jendela; kotak abu = OLAP belum ada; garis abu = tidak beli. Klik kartu untuk membuka profil.',
    `<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end">
       <div class="fld"><label for="kgol">GOLONGAN</label><select id="kgol"><option value="">Semua golongan</option>${gol.map((g) => `<option ${st.kGol === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></div>
       <div class="fld"><label for="kpol">POLA</label><select id="kpol">${POLA.map(([k, l]) => `<option value="${k}" ${st.kPola === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
       <div style="display:flex;gap:6px;flex-wrap:wrap;flex:1 1 320px;padding-bottom:4px">${chips.map((c) => `<span class="chip" style="white-space:normal">${esc(c)}</span>`).join('')}</div></div>
     ${ks.length ? `<div class="kgrid">${tiles}</div>
       ${ks.length > tampil.length ? `<div><button class="btn sm" type="button" id="kall">Tampilkan semua ${num(ks.length)} kasus</button></div>` : ''}` : empty('Tidak ada kasus temuan dengan pola ini pada periode terpilih.')}`, 'id="ptel"');
}
function ikatTelusur(ctx, box, d, bukaProfil) {
  const el = box.querySelector('#ptel'); if (!el) return;
  const ulang = () => { el.outerHTML = telusur(d); ikatTelusur(ctx, box, d, bukaProfil); };
  el.querySelector('#kgol').onchange = (e) => { st.kGol = e.target.value; st.kAll = false; ulang(); };
  el.querySelector('#kpol').onchange = (e) => { st.kPola = e.target.value; st.kAll = false; ulang(); };
  const ka = el.querySelector('#kall'); if (ka) ka.onclick = () => { st.kAll = true; ulang(); };
  const ks = d.kasus.filter(lolos);
  el.querySelectorAll('[data-k]').forEach((tr) => { tr.onclick = () => bukaProfil(ks[+tr.dataset.k].idpel); });
}
