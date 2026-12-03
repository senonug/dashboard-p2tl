// Tab "Statistik tanda" halaman Pascabayar (v1.10a), meniru statistik.js prabayar.
// Setiap baris punya dua bagian:
//   - Kondisi saat ini: pelanggan di DPM bulan terakhir (f_kondisi_paska) → diperiksa sesudah bulan data → temuan → belum diperiksa.
//   - Bukti: kondisi 3 bulan DPM sebelum setiap pemeriksaan dalam periode (f_pola_paska): % temuan vs % Sesuai + kelipatan.
import { esc, num, pct, rp, kpi, card, grid, table, legend, tglPendek, exportXlsx } from './ui.js';
import { DIM, JN_CEK, TURUN, CEK_DARI, KECIL, P, ambilPola, pesanGagal, periodeBar, ikatPeriode, endOf, rentangBln, blthL, geserB, KODE_URUT, kodeTeks, kodeGrup, kodeKunci } from './bersama_paska.js';

const st = { mRow: 'kw', mCol: 'jn', merkPenuh: false };
const C = { tinggi: '#E24B4A' };
const DIMS = ['kw', 'jn', 'kd', 'th', 'dy'];

export async function statistikTab(ctx, box, nav) {
  box.innerHTML = '<div class="loading"><span class="spin"></span>Menghitung statistik tanda…</div>';
  let d, k, bb;
  try { [d, k, bb] = await Promise.all([ambilPola(ctx), ctx.rpc('f_kondisi_paska', { p_gol: P.gol || null }), ctx.rpc('f_calon_paska_bobot', { p: {} }).catch(() => null)]); }
  catch (e) { box.innerHTML = pesanGagal(e); return; }
  if (!ctx.alive()) return;
  if (!d.min) { box.innerHTML = '<div class="note">Belum ada pemeriksaan pascabayar yang bisa dihubungkan dengan data DPM paskabayar.</div>'; return; }
  const c = siapkan(d, k);
  c.bobot = Object.fromEntries(((bb && bb.bobot) || []).map((x) => [`${x.dim}:${x.b}`, x]));
  box.innerHTML = periodeBar(ctx, d)
    + ringkasan(c)
    + kesimpulan(c)
    + `<div class="stleg"><span><i style="background:${C.tinggi}"></i>% dari ${num(c.T)} temuan${P.gol ? ' ' + esc(P.gol) : ''}</span><span><i style="background:#B4B2A9"></i>% dari ${num(c.S)} Sesuai</span><span>Kelipatan (×) = hit rate kelompok ÷ rata-rata · <b>Kondisi saat ini</b> dari DPM terakhir · <b>Bukti</b> dari pemeriksaan ${esc(rentangBln(P.from, P.to))}</span></div>`
    + `<div class="stgrid">${kartuKw(c)}${kartuJn(c)}${kartuKd(c)}${kartuMeter(c)}</div>`
    + '<div id="pdaftar"></div>'
    + matriks(c);
  ikatPeriode(ctx, box, () => statistikTab(ctx, box, nav));
  ikat(ctx, box, c, nav);
}

// ---------- data ----------
function siapkan(d, k) {
  const G = d.grup.map((r) => ({ kw: r[0], jn: r[1], kd: r[2], th: r[3], dy: r[4], lonjak: r[5], merk: r[6], n: r[7], t: r[8] }));
  const sum = (pred) => G.reduce((a, g) => (pred(g) ? { n: a.n + g.n, t: a.t + g.t } : a), { n: 0, t: 0 });
  const T = d.t, S = d.n - d.t, base = d.n ? d.t / d.n : 0;
  return { d, k: k && k.ada ? k : null, G, sum, T, S, base };
}
function bukti(c, pred) {
  const { n, t } = c.sum(pred);
  const s = n - t;
  return { n, t, s, pt: c.T ? t / c.T * 100 : 0, ps: c.S ? s / c.S * 100 : 0, rate: n ? t / n * 100 : null, lift: n && c.base ? (t / n) / c.base : null };
}

// ---------- ringkasan & kesimpulan ----------
function ringkasan(c) {
  return grid([
    kpi('Total pemeriksaan pascabayar', num(c.d.n), rentangBln(P.from, P.to)),
    kpi(`Temuan${P.gol ? ' ' + esc(P.gol) : ''}`, num(c.T), P.gol ? `hanya golongan ${esc(P.gol)}` : 'P1–P4, K1–K2'),
    kpi('Sesuai', num(c.S), 'pembanding untuk semua golongan'),
    kpi('Hit rate rata-rata', pct(c.base * 100, 2), `${num(c.T)} ÷ ${num(c.d.n)}`),
  ].join(''), 170);
}
function semuaTanda(c) {
  const R = [];
  for (const dk of DIMS) {
    const dm = DIM[dk];
    for (const [b, l] of dm.opts) R.push({ l: `${dm.label}: ${l}`, dim: dk, b, pred: (g) => g[dk] === b, extra: { key: dm.key, val: b, label: `${dm.label}: ${l}` }, f: { [dm.key]: b } });
  }
  R.push({ l: `Jam nyala: ${JN_CEK}`, dim: 'jn', b: 'cek', pred: (g) => g.jn === 'cek', extra: { key: 'jn_b', val: 'cek', label: JN_CEK }, f: { jn_b: 'cek' } });
  R.push({ l: 'Lonjakan baca (1 bulan)', dim: 'lonjak', b: 'ya', pred: (g) => g.lonjak, extra: { key: 'lonjak', val: true, label: 'Lonjakan baca' }, f: { lonjak: true } });
  for (const m of new Set(c.G.map((g) => g.merk))) if (m !== 'na') R.push({ l: `Meter ${m}`, dim: 'merk', b: m, pred: (g) => g.merk === m, extra: { key: 'merk', val: m, label: `Merk ${m}` }, f: { merk_b: m } });
  return R.map((r) => ({ ...r, ...bukti(c, r.pred) }));
}
function kesimpulan(c) {
  const R = semuaTanda(c);
  const kuat = R.filter((r) => r.t >= KECIL && r.lift >= 1.5).sort((a, b) => b.lift - a.lift).slice(0, 6);
  // pasangan dua tanda dari dimensi berbeda yang lebih kuat dari masing-masing tanda tunggalnya
  const dims = ['kw', 'jn', 'kd', 'dy'], pas = [];
  for (let i = 0; i < dims.length; i++) for (let j = i + 1; j < dims.length; j++) {
    for (const [a, la] of DIM[dims[i]].opts) for (const [b, lb] of DIM[dims[j]].opts) {
      const x = bukti(c, (g) => g[dims[i]] === a && g[dims[j]] === b);
      if (x.t < KECIL || x.lift < 1.5) continue;
      const la1 = R.find((r) => r.dim === dims[i] && r.b === a), lb1 = R.find((r) => r.dim === dims[j] && r.b === b);
      if (x.lift < Math.max(la1.lift || 0, lb1.lift || 0) * 1.1) continue;
      pas.push({ ...x, l: `${DIM[dims[i]].label}: ${la} + ${DIM[dims[j]].label}: ${lb}`, extra: [la1.extra, lb1.extra] });
    }
  }
  pas.sort((a, b) => b.lift - a.lift);
  const jarang = R.filter((r) => r.n >= 300 && r.lift !== null && r.lift <= 0.6).sort((a, b) => a.lift - b.lift).slice(0, 3);
  const baris = (r, pasangan) => `<button type="button" class="kcrow" data-tl='${esc(JSON.stringify({ extra: [].concat(r.extra) }))}'><b style="color:${r.lift >= 3 ? '#B42318' : '#8A5A00'}">${num(r.lift, 1)}×</b><span>${esc(r.l)} <small>· ${num(r.t)} temuan dari ${num(r.n)} pemeriksaan${pasangan ? ' · pasangan' : ''}</small></span><span class="pklink">Lihat kasus →</span></button>`;
  return card(`Kesimpulan${P.gol ? ' — temuan ' + esc(P.gol) : ''}`, `${num(c.T)} temuan dari ${num(c.d.n)} pemeriksaan pascabayar ${esc(rentangBln(P.from, P.to))} (rata-rata ${pct(c.base * 100, 2)}). Hanya tanda dengan ≥${KECIL} temuan yang disimpulkan. Klik baris untuk melihat kasusnya.`,
    (kuat.length ? `<div class="kcgrid">${kuat.map((r) => baris(r)).join('')}</div>` : `<div class="sub" style="margin:0">Belum ada tanda yang cukup kuat — temuan per kelompok masih di bawah ${KECIL} atau tidak di atas rata-rata.</div>`)
    + (pas.length ? `<div class="kgrp" style="margin-top:8px">PASANGAN TERKUAT</div><div class="kcgrid">${pas.slice(0, 2).map((r) => baris(r, true)).join('')}</div>` : '')
    + `<div class="kcfoot">${jarang.length ? `<div><b>Lebih jarang temuan:</b> ${esc(jarang.map((r) => `${r.l} (${num(r.lift, 1)}×)`).join(' · '))}</div>` : ''}
       <div><b>Pola per golongan:</b> pelanggaran tiap golongan muncul dengan tanda berbeda (mis. P1 dari jam nyala tinggi, K2 dari kWh nol/turun dan kode baca). Pilih golongan temuan di atas untuk melihat polanya masing-masing.</div></div>`, 'id="pkes"');
}

// ---------- kartu ----------
// row: { l, pred, kon: [pelanggan, diperiksa, temuan] | null, cek (ceklis Calon TO) | null, extra (saringan telusur) | null, f (daftar), sub, na, ket, baru }
function kartu(c, judul, ket, rows, { konBulan, konTot }) {
  const vis = rows.filter((r) => !r.sep && !r.more);
  const mx = Math.max(1e-9, ...vis.map((r) => { const b = r.b || (r.b = bukti(c, r.pred)); return Math.max(b.pt, b.ps); }));
  const body = rows.map((r) => {
    if (r.sep) return `<div class="stsep">${esc(r.sep)}</div>`;
    if (r.more) return `<button type="button" class="pklink" data-merk-penuh style="padding:4px 0">${esc(r.more)}</button>`;
    const b = r.b, kecil = b.t < KECIL, lemah = kecil || r.na;
    const lc = lemah ? '' : b.lift >= 3 ? 'lt' : b.lift >= 1.5 ? 'ls' : 'lr';
    const kon = r.kon ? (() => {
      const [p, dp, tm] = r.kon, bl = p - dp;
      return `<div class="stfun"><b>${num(p)}</b><i>→</i>${num(dp)}<i>→</i><span${tm ? ' style="color:#B42318"' : ''}>${num(tm)} temuan</span>${dp ? `<i>(${pct(tm / dp * 100, 1)})</i>` : ''}<span class="stbel">${num(bl)} belum</span>${r.cek ? `<button type="button" class="pklink" data-cek='${esc(JSON.stringify(r.cek))}' data-cl="${esc(r.l)}">Calon TO →</button>` : ''}</div>`;
    })() : `<div class="stfun"><i>${r.na ? 'tidak dinilai' : r.konKet || '–'}</i></div>`;
    const tip = `${r.l}: ${num(b.t)} temuan dari ${num(b.n)} pemeriksaan (hit rate ${b.rate === null ? '–' : pct(b.rate, 2)})`;
    return `<div class="strow${r.sub ? ' sub' : ''}${lemah ? ' lemah' : ''}">
      <div class="stl">${r.sub ? '↳ ' : ''}${esc(r.l)}${r.tag || ''}${r.na ? '<small>tidak dinilai</small>' : kecil ? `<small>sampel kecil (${num(b.t)} temuan)</small>` : ''}${r.ket ? `<small>${esc(r.ket)}</small>` : ''}</div>
      ${kon}
      <button type="button" class="stb" ${r.extra ? `data-tl='${esc(JSON.stringify({ extra: [r.extra] }))}'` : ''} data-pf='${esc(JSON.stringify(r.f))}' data-pl="${esc(judul.replace(/<[^>]+>/g, '') + ': ' + r.l)}" data-tip="${esc(tip)}" ${b.n ? '' : 'disabled'}>
        <span class="stbars"><i style="width:${Math.max(b.pt / mx * 100, b.t ? 2 : 0).toFixed(1)}%;background:${lemah ? '#F09595' : C.tinggi}"></i><i style="width:${Math.max(b.ps / mx * 100, b.s ? 1 : 0).toFixed(1)}%;background:#B4B2A9"></i></span>
        <span class="stcnt"><span${lemah ? '' : ' style="color:#A32D2D"'}>${num(b.t)} temuan (${pct(b.pt, 0)})</span><span>${num(b.s)} Sesuai (${pct(b.ps, 0)})</span><span>= ${num(b.n)}</span></span>
      </button>
      <span class="stlf ${lc}">${r.na || b.lift === null ? '–' : num(b.lift, 1) + '×'}</span>
    </div>`;
  }).join('');
  const tb = { t: c.T, s: c.S, n: c.d.n };
  const kt = konTot ? `${num(konTot[0])} pelanggan → ${num(konTot[1])} diperiksa → ${num(konTot[2])} temuan` : 'kondisi saat ini belum tersedia';
  return `<section class="card stcard"><div><h2>${judul}</h2><p class="sub">${ket}</p></div>
    <div class="sthead"><span>KELOMPOK</span><span>KONDISI SAAT INI · ${esc(konBulan)}<small>pelanggan → diperiksa sesudahnya → temuan · belum diperiksa</small></span><span>BUKTI · ${esc(rentangBln(P.from, P.to))}<small>kondisi 3 bulan sebelum tiap pemeriksaan</small></span><span></span></div>
    ${body}
    <div class="sttot"><span>Total</span><span>${kt}</span><span>${num(tb.t)} temuan · ${num(tb.s)} Sesuai · ${num(tb.n)}</span><span></span></div></section>`;
}
const konB = (k, key, b) => (k && k[key] ? k[key][b] || [0, 0, 0] : null);
function bulanLabel(k) { if (!k) return 'belum tersedia'; return `DPM s.d. ${blthL(k.a)}, diperiksa mulai ${blthL(geserB(k.a, 1))}`; }
function baris(c, k, dk, b, l, more = {}) {
  const dm = DIM[dk];
  return { l, pred: (g) => g[dk] === b, kon: konB(k, dk, b), cek: (CEK_DARI[dk] || {})[b] || null, extra: { key: dm.key, val: b, label: `${dm.label}: ${l}` }, f: { [dm.key]: b }, ...more };
}
function kartuKw(c) {
  const k = c.k;
  const rows = DIM.kw.opts.map(([b, l]) => baris(c, k, 'kw', b, l, b === 'dpm0' ? { kon: null, konKet: 'tidak ada di DPM', ket: 'IDPEL tidak muncul di DPM' } : {}));
  rows.push({ l: DIM.kw.na, na: true, pred: (g) => g.kw === 'na', kon: konB(k, 'kw', 'na'), f: { kw_b: 'na' } });
  return kartu(c, 'Pemakaian kWh', 'Rata-rata kWh DPM 3 bulan dibanding 3 bulan sebelumnya. "kWh nol" = DPM mencatat 0 kWh. Bulan lonjakan baca tidak ikut dirata-rata.', rows, { konBulan: bulanLabel(k), konTot: k ? k.tot : null })
    .replace('</section>', tren(c) + '</section>');
}
function kartuJn(c) {
  const k = c.k;
  const rows = DIM.jn.opts.map(([b, l]) => baris(c, k, 'jn', b, l, b === 'ge720' ? { ket: 'melebihi batas daya pada bulan-bulan biasa' } : {}));
  rows.push({ l: 'Lonjakan baca (1 bulan)', sub: true, ket: 'jam nyala ≥720 dan ≥5× bulan lain — bulan itu tidak dirata-rata', pred: (g) => g.lonjak, kon: k ? k.lonjak : null, extra: { key: 'lonjak', val: true, label: 'Lonjakan baca' }, f: { lonjak: true } });
  rows.push({ l: JN_CEK, ket: 'kemungkinan angka stand / salah baca — tidak diberi skor', pred: (g) => g.jn === 'cek', kon: konB(k, 'jn', 'cek'), extra: { key: 'jn_b', val: 'cek', label: JN_CEK }, f: { jn_b: 'cek' } });
  rows.push({ l: DIM.jn.na, na: true, pred: (g) => g.jn === 'na', kon: konB(k, 'jn', 'na'), f: { jn_b: 'na' } });
  return kartu(c, 'Jam nyala', 'Rata-rata kWh sebulan ÷ daya (kVA), 3 bulan. 720 jam = memakai daya penuh sepanjang bulan; di atasnya tidak mungkin terjadi bila pembatas daya bekerja.', rows, { konBulan: bulanLabel(k), konTot: k ? k.tot : null });
}
function kartuKd(c) {
  const k = c.k;
  // bobot skor per kode: +n bila sudah terbukti (≥10 temuan, di atas rata-rata), "pantau" bila buktinya belum cukup
  const tag = (b) => {
    if (b === 'normal') return '';
    const x = c.bobot ? c.bobot[`kd:${b}`] : null;
    const st = 'font-size:10px;padding:0 6px;margin-left:4px';
    if (x && x.bobot > 0) return ` <span class="chip crit" style="${st}" title="Bobot skor Calon TO">+${num(x.bobot)}</span>`;
    if (x && x.t >= KECIL && x.lift !== null && +x.lift <= 1) return ` <span class="chip" style="${st}" title="Hit rate tidak di atas rata-rata">0 · di bawah rata-rata</span>`;
    return ` <span class="chip" style="${st};background:#FAEEDA;color:#633806" title="Bukti belum cukup untuk bobot; bisa dipakai sebagai ceklis">pantau</span>`;
  };
  const grup = (g) => KODE_URUT.filter((b) => kodeGrup(b) === g).map((b) => {
    const r = baris(c, k, 'kd', b, kodeTeks(b), { tag: tag(b) });
    r.b = bukti(c, r.pred);
    return r;
  }).filter((r) => r.b.n > 0 || (r.kon && r.kon[0] > 0));
  const rows = [{ sep: 'Gangguan meter' }, ...grup('meter'), { sep: 'Gangguan baca' }, ...grup('baca'), { sep: 'Normal' }, ...grup('normal')];
  rows.push({ l: DIM.kd.na, na: true, pred: (g) => g.kd === 'na', kon: konB(k, 'kd', 'na'), f: { kd_b: 'na' } });
  return kartu(c, 'Kode baca DPM', 'Kode baca meter 3 bulan sebelum diperiksa. Format lama (teks, s.d. Sep 2026) dan format baru (huruf, sejak Okt 2026) digabung menurut daftar resmi. Bila ada beberapa kode, dipakai yang paling penting (gangguan meter lebih dulu). Kode tanpa pemeriksaan dan tanpa pelanggan saat ini tidak ditampilkan.', rows, { konBulan: bulanLabel(k), konTot: k ? k.tot : null })
    .replace('</section>', '<div class="note" style="margin-top:6px">Bobot diberikan otomatis bila temuan ≥10 dan hit rate di atas rata-rata (aturan yang sama dengan tanda lain). <b>Pantau</b> = buktinya belum cukup, tetap bisa dipakai sebagai ceklis di Calon TO. Ganti kWh meter (2) tidak menambah skor.</div></section>');
}
function kartuMeter(c) {
  const k = c.k;
  const rows = [{ sep: 'Tahun meter (catatan petugas saat pemeriksaan)' }, ...DIM.th.opts.map(([b, l]) => baris(c, k, 'th', b, l)),
    { l: DIM.th.na, na: true, pred: (g) => g.th === 'na', kon: konB(k, 'th', 'na'), f: { th_b: 'na' } },
    { sep: 'Daya' }, ...DIM.dy.opts.map(([b, l]) => baris(c, k, 'dy', b, l)),
    { l: DIM.dy.na, na: true, pred: (g) => g.dy === 'na', kon: konB(k, 'dy', 'na'), f: { dy_b: 'na' } },
    { sep: 'Merk meter (catatan petugas, urut menurut temuan)' }];
  const merk = [...new Set(c.G.map((g) => g.merk))].filter((m) => m !== 'na')
    .map((m) => ({ m, ...bukti(c, (g) => g.merk === m) })).sort((a, b) => b.t - a.t || b.n - a.n);
  const tampil = st.merkPenuh ? merk : merk.slice(0, 5);
  for (const x of tampil) rows.push({ l: x.m, pred: (g) => g.merk === x.m, kon: konB(k, 'merk', x.m), extra: { key: 'merk', val: x.m, label: `Merk ${x.m}` }, f: { merk_b: x.m } });
  if (merk.length > tampil.length) rows.push({ more: `+ ${merk.length - tampil.length} merk lainnya ↓` });
  rows.push({ l: 'Merk tidak tercatat', na: true, pred: (g) => g.merk === 'na', kon: konB(k, 'merk', 'na'), f: { merk_b: 'na' } });
  return kartu(c, 'Informasi meter & daya', 'Tahun dan merk meter menurut catatan petugas saat pemeriksaan (DIL terbaru sudah memuat meter pengganti hasil P2TL). Kondisi saat ini memakai DIL. Merk tidak punya ceklis di Calon TO.', rows, { konBulan: k ? `DIL / DPM ${blthL(k.a)}` : 'belum tersedia', konTot: k ? k.tot : null });
}

// Rata-rata kWh menjelang pemeriksaan — hanya titik dengan cukup kasus
function tren(c) {
  const T = c.d.tren.map((r) => ({ tem: r[0], pos: r[1], idx: +r[2], n: r[3] }));
  const a = T.filter((r) => r.tem && r.n >= KECIL).sort((x, y) => x.pos - y.pos), b = T.filter((r) => !r.tem && r.n >= 20).sort((x, y) => x.pos - y.pos);
  const head = '<div style="font-weight:700;font-size:13px">Rata-rata kWh menjelang pemeriksaan</div>';
  if (a.length < 3) {
    const mx = Math.max(0, ...T.filter((r) => r.tem).map((r) => r.n));
    return `<div class="sttren">${head}<p class="sub" style="margin:2px 0 0">Grafik tampil bila tiap titik punya ≥${KECIL} temuan berdata DPM. Saat ini paling banyak ${num(mx)} temuan per titik — <i>belum cukup data</i>.</p></div>`;
  }
  const all = [...a, ...b].map((r) => r.idx);
  const lo = Math.min(60, ...all), hi = Math.max(130, ...all);
  const Wd = 520, H = 170, L = 40, R = 10, Tp = 12, B = 24, iw = Wd - L - R, ih = H - Tp - B;
  const x = (p) => L + ((p - 1) / 11) * iw, y = (v) => Tp + (1 - (v - lo) / (hi - lo)) * ih;
  let g = `<rect x="${x(9.5)}" y="${Tp}" width="${x(12.5) - x(9.5)}" height="${ih}" fill="#FFF4D6"/><text x="${x(11)}" y="${Tp + 11}" font-size="10" text-anchor="middle" fill="#8A5A00">jendela</text>`;
  g += `<rect x="${x(6.5)}" y="${Tp}" width="${x(9.5) - x(6.5)}" height="${ih}" fill="#F0F2F5"/><text x="${x(8)}" y="${Tp + 11}" font-size="10" text-anchor="middle" fill="#5F6879">pembanding</text>`;
  for (const t of [lo, 100, hi]) g += `<line x1="${L}" x2="${Wd - R}" y1="${y(t)}" y2="${y(t)}" stroke="${t === 100 ? '#9AA3B2' : '#E4E7EC'}" ${t === 100 ? '' : 'stroke-dasharray="3 3"'}/><text x="${L - 5}" y="${y(t) + 4}" font-size="10" text-anchor="end" fill="#5F6879">${num(t)}</text>`;
  for (let p = 1; p <= 12; p++) if (p % 2 === 0 || p === 1) g += `<text x="${x(p)}" y="${H - 6}" font-size="10" text-anchor="middle" fill="#5F6879">−${13 - p} bln</text>`;
  const line = (rs, col, nm) => (rs.length ? `<polyline fill="none" stroke="${col}" stroke-width="2.2" points="${rs.map((r) => `${x(r.pos)},${y(r.idx)}`).join(' ')}"/>` + rs.map((r) => `<circle cx="${x(r.pos)}" cy="${y(r.idx)}" r="4" fill="${col}" stroke="#fff" stroke-width="1.5" data-tip="${esc(`${nm} · ${13 - r.pos} bulan sebelum pemeriksaan: indeks ${num(r.idx, 1)} (n=${num(r.n)})`)}"/>`).join('') : '');
  g += line(b, '#9AA3B2', 'Sesuai') + line(a, '#e34948', 'Temuan');
  return `<div class="sttren">${head}<p class="sub" style="margin:2px 0 4px">Indeks kWh (rata-rata bulan ke-6…4 sebelum pemeriksaan = 100). Hanya titik dengan ≥${KECIL} temuan. DPM tersedia mulai Jan 2026.</p>
    <svg viewBox="0 0 ${Wd} ${H}" width="100%" style="max-width:620px;display:block" role="img" aria-label="Indeks kWh sebelum pemeriksaan">${g}</svg>${legend([['Temuan', '#e34948'], ['Sesuai', '#9AA3B2']])}</div>`;
}

// ---------- matriks gabungan ----------
function matriks(c) {
  const R = DIM[st.mRow], K = DIM[st.mCol];
  const sel = (id, v) => `<select data-md="${id}">${DIMS.map((k) => `<option value="${k}" ${k === v ? 'selected' : ''}>${DIM[k].label}</option>`).join('')}</select>`;
  const head = `<tr><th style="text-align:left">${esc(R.label)} ↓ · ${esc(K.label)} →</th>${K.opts.map(([, l]) => `<th>${esc(l)}</th>`).join('')}</tr>`;
  const body = R.opts.map(([rk, rl]) => `<tr><th style="text-align:left">${esc(rl)}</th>${K.opts.map(([kk, kl]) => {
    if (st.mRow === st.mCol) return '<td class="mx0">–</td>';
    const b = bukti(c, (g) => g[st.mRow] === rk && g[st.mCol] === kk);
    if (!b.n) return '<td class="mx0">–</td>';
    const kecil = b.t < KECIL, lift = b.lift || 0;
    const bg = lift >= 3 ? (kecil ? '#F9CFCB' : '#e34948') : lift >= 1.5 ? (kecil ? '#FBE5B5' : '#F6C35B') : lift >= 0.8 ? '#F0F2F5' : '#FAFBFC';
    const fg = lift >= 3 && !kecil ? '#fff' : '#0E1726';
    return `<td><button type="button" class="mxc" style="background:${bg};color:${fg}" data-pf='${esc(JSON.stringify({ [R.key]: rk, [K.key]: kk }))}' data-pl="${esc(`${rl} × ${kl}`)}" data-tip="${esc(`${rl} × ${kl}: ${num(b.t)} temuan dari ${num(b.n)} pemeriksaan (${num(lift, 1)}× rata-rata)${kecil ? ' · sampel kecil' : ''}`)}"><b>${pct(b.rate, 1)}</b>${kecil ? '*' : ''}<small>${num(b.t)} temuan / ${num(b.n)}</small></button></td>`;
  }).join('')}</tr>`).join('');
  return card('Gabungan dua tanda', `Hit rate tiap pasangan kelompok (bukti, ${esc(rentangBln(P.from, P.to))}). Merah = ≥3× rata-rata, kuning = 1,5–3×. Tanda * = kurang dari ${KECIL} temuan. Klik sel untuk daftar pemeriksaannya.`,
    `<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end"><div class="fld"><label>BARIS</label>${sel('mRow', st.mRow)}</div><div class="fld"><label>KOLOM</label>${sel('mCol', st.mCol)}</div></div>
     <div class="tbox"><table class="tbl mx"><thead>${head}</thead><tbody>${body}</tbody></table></div>`);
}

// ---------- daftar pemeriksaan satu kelompok ----------
const KWL = Object.fromEntries([...DIM.kw.opts, ['na', 'Data kurang']]);
async function daftar(ctx, box, f, label, nav) {
  const el = box.querySelector('#pdaftar');
  el.innerHTML = '<div class="loading"><span class="spin"></span>Memuat daftar…</div>';
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  let r;
  try { r = await ctx.rpc('f_pola_paska_daftar', { p_from: P.from + '-01', p_to: endOf(P.to), p_f: { ...f, ...(P.gol ? { gol: P.gol } : {}) }, p_limit: 1000 }, { cache: false }); }
  catch (e) { el.innerHTML = `<div class="note warn">${esc(e.message)}</div>`; return; }
  const cols = [{ h: 'IDPEL', k: 'idpel', f: (v) => `<span class="mono">${esc(v)}</span>` }, { h: 'Nama', k: 'nama', f: (v) => esc(v || '–') },
    { h: 'Diperiksa', k: 'tgl', f: (v) => tglPendek(v) }, { h: 'Hasil', k: 'gol', f: (v) => (v === 'Sesuai' ? '<span class="chip good">Sesuai</span>' : `<span class="chip crit">${esc(v)}</span>`) },
    { h: 'Rp TS', k: 'rupiah_ts', r: 1, f: (v, x) => (v ? rp(v) + (x.ts_wajar === false ? ' <small style="color:#8A5A00">⚠</small>' : '') : '–') },
    { h: 'kWh sebelum → jendela', k: 'w1', r: 1, f: (v, x) => `${x.w0 === null ? '–' : num(x.w0)} → ${v === null ? '–' : num(v)} <small style="color:var(--muted)">${esc(KWL[x.kw_b] || '')}</small>` },
    { h: 'Jam nyala', k: 'jn', r: 1, f: (v, x) => (v === null ? '–' : num(v)) + (x.lonjak ? ' <small style="color:#8A5A00">lonjakan</small>' : '') },
    { h: 'Kode baca', k: 'kode', f: (v) => (!v ? '–' : esc(kodeTeks(kodeKunci(v)))) },
    { h: 'Meter', k: 'merk', f: (v, x) => `${esc(v || '–')}${x.th ? ` (${x.th})` : ''}` },
    { h: '', k: 'idpel', f: () => '<span class="pklink">Profil →</span>' }];
  el.innerHTML = card(`Daftar pemeriksaan: ${esc(label)}`, `${num(r.total)} pemeriksaan, ${num(r.temuan)} temuan (${pct(r.total ? r.temuan / r.total * 100 : 0, 2)}). ${r.total > r.rows.length ? `Menampilkan ${num(r.rows.length)} pertama; temuan di atas.` : 'Temuan di atas.'} Klik baris untuk membuka profil pelanggan.`,
    `<div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn sm" type="button" id="pdx">Unduh Excel</button><button class="btn sm" type="button" id="pdc">Tutup</button></div>` + table(cols, r.rows, { onRow: true, maxh: 460 }));
  el.querySelector('#pdc').onclick = () => { el.innerHTML = ''; };
  el.querySelector('#pdx').onclick = () => exportXlsx(`statistik-pascabayar-${label.replace(/[^\w]+/g, '-').slice(0, 40)}.xlsx`, [['Daftar', r.rows.map((x) => ({ IDPEL: x.idpel, Nama: x.nama, Gardu: x.gardu, Kecamatan: x.kecamatan, 'Tgl periksa': x.tgl, Hasil: x.gol, 'Rp TS': x.rupiah_ts, 'kWh pembanding': x.w0, 'kWh jendela': x.w1, 'Kelompok kWh': KWL[x.kw_b], 'Bulan kWh nol': x.nol, 'Jam nyala': x.jn, 'Lonjakan baca': x.lonjak ? 'Ya' : '', 'Data DPM tidak wajar': x.data_cek ? 'Ya' : '', 'Kode baca': x.kode, 'Merk meter': x.merk, 'Tahun meter': x.th, Tarif: x.tarif, Daya: x.daya }))]]);
  el.querySelectorAll('tr.click').forEach((tr) => { tr.onclick = () => nav.profil(r.rows[+tr.dataset.i].idpel); });
}

function ikat(ctx, box, c, nav) {
  box.querySelectorAll('[data-tl]').forEach((el) => { el.onclick = () => nav.kasus({ ...JSON.parse(el.dataset.tl), dari: 'Statistik tanda' }); });
  box.querySelectorAll('.stb:not([data-tl])[data-pf], .kcrow[data-pf], .mxc[data-pf]').forEach((el) => { el.onclick = () => daftar(ctx, box, JSON.parse(el.dataset.pf), el.dataset.pl, nav); });
  box.querySelectorAll('[data-cek]').forEach((el) => { el.onclick = () => nav.calon(JSON.parse(el.dataset.cek), el.dataset.cl); });
  box.querySelectorAll('[data-md]').forEach((s) => { s.onchange = () => { st[s.dataset.md] = s.value; statistikTab(ctx, box, nav); }; });
  const mp = box.querySelector('[data-merk-penuh]'); if (mp) mp.onclick = () => { st.merkPenuh = true; statistikTab(ctx, box, nav); };
}
