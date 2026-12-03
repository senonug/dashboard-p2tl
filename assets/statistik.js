// Tab "Statistik tanda" halaman Prabayar (v1.9c5).
// Setiap baris punya dua bagian:
//   - Kondisi saat ini: seluruh prabayar aktif menurut data terakhir (f_kondisi_pra) → diperiksa sesudah
//     bulan data itu → temuan → belum diperiksa (tautan ke Calon TO).
//   - Bukti: kondisi 3 bulan sebelum setiap pemeriksaan dalam periode (f_pola_pra): % temuan vs % Sesuai + kelipatan.
import { esc, num, pct, rp, kpi, card, grid, table, legend, tglPendek, blthLabel, exportXlsx } from './ui.js';
import { DIM, CT_ADA, TURUN, KECIL, P, ambilPola, pesanGagal, periodeBar, ikatPeriode, endOf, rentangBln } from './bersama.js';

const st = { mRow: 'tok', mCol: 'jn', merkPenuh: false };
const C = { tinggi: '#E24B4A', sedang: '#EF9F27' };

export async function statistikTab(ctx, box, nav) {
  box.innerHTML = '<div class="loading"><span class="spin"></span>Menghitung statistik tanda…</div>';
  let d, k, ct;
  try {
    const pd = ambilPola(ctx);
    // kartu Clear Tamper 12 bulan memakai periode yang sama (P diisi ambilPola saat pertama dibuka)
    const pc = pd.then(() => (P.from ? ctx.rpc('f_ct_pra', { p_from: P.from + '-01', p_to: endOf(P.to), p_gol: P.gol || null }) : null)).catch(() => null);
    [d, k, ct] = await Promise.all([pd, ctx.rpc('f_kondisi_pra', { p_gol: P.gol || null }), pc]);
  }
  catch (e) { box.innerHTML = pesanGagal(e); return; }
  if (!ctx.alive()) return;
  if (!d.min) { box.innerHTML = '<div class="note">Belum ada pemeriksaan prabayar yang bisa dihubungkan dengan data OLAP prabayar.</div>'; return; }
  const c = siapkan(d, k);
  box.innerHTML = periodeBar(ctx, d)
    + ringkasan(c)
    + kesimpulan(c)
    + `<div class="stleg"><span><i style="background:${C.tinggi}"></i>% dari ${num(c.T)} temuan${P.gol ? ' ' + esc(P.gol) : ''}</span><span><i style="background:#B4B2A9"></i>% dari ${num(c.S)} Sesuai</span><span>Kelipatan (×) = hit rate kelompok ÷ rata-rata · <b>Kondisi saat ini</b> dari data terakhir · <b>Bukti</b> dari pemeriksaan ${esc(rentangBln(P.from, P.to))}</span></div>`
    + `<div class="stgrid">${kartuCt(c)}${kartuTok(c)}${kartuJn(c)}${kartuMeter(c)}</div>`
    + kartuCt12(ct)
    + '<div id="pdaftar"></div>'
    + matriks(c);
  ikatPeriode(ctx, box, () => statistikTab(ctx, box, nav));
  ikat(ctx, box, c, nav);
}

// ---------- data ----------
function siapkan(d, k) {
  const G = d.grup.map((r) => ({ ct: r[0], vcc: r[1], tok: r[2], jn: r[3], th: r[4], merk: r[5], n: r[6], t: r[7] }));
  const sum = (pred) => G.reduce((a, g) => (pred(g) ? { n: a.n + g.n, t: a.t + g.t } : a), { n: 0, t: 0 });
  const T = d.t, S = d.n - d.t, base = d.n ? d.t / d.n : 0;
  return { d, k: k && k.ada ? k : null, G, sum, T, S, base };
}
const bulanBerikut = (b) => (b % 100 === 12 ? b + 89 : b + 1);
function bukti(c, pred) {
  const { n, t } = c.sum(pred);
  const s = n - t;
  return { n, t, s, pt: c.T ? t / c.T * 100 : 0, ps: c.S ? s / c.S * 100 : 0, rate: n ? t / n * 100 : null, lift: n && c.base ? (t / n) / c.base : null };
}

// ---------- ringkasan & kesimpulan ----------
function ringkasan(c) {
  return grid([
    kpi('Total pemeriksaan prabayar', num(c.d.n), rentangBln(P.from, P.to)),
    kpi(`Temuan${P.gol ? ' ' + esc(P.gol) : ''}`, num(c.T), P.gol ? `hanya golongan ${esc(P.gol)}` : 'P1–P4, K1–K2'),
    kpi('Sesuai', num(c.S), 'pembanding untuk semua golongan'),
    kpi('Hit rate rata-rata', pct(c.base * 100, 2), `${num(c.T)} ÷ ${num(c.d.n)}`),
  ].join(''), 170);
}
// Semua baris tanda (dipakai kesimpulan): [label, pred, telusur, daftar, dim]
function semuaTanda(c) {
  const R = [];
  for (const [dk, dm] of Object.entries(DIM)) for (const [b, l] of dm.opts) R.push({ l: dk === 'ct' ? l : `${dm.label}: ${l}`, short: l, dim: dk, b, pred: (g) => g[dk] === b, extra: { key: dm.key, val: b, label: `${dm.label}: ${l}` }, f: { [dm.key]: b } });
  R.push({ l: 'CT lewat VCC', dim: 'vcc', b: 'ya', pred: (g) => g.vcc, extra: { key: 'vcc', val: true, label: 'CT lewat VCC' }, f: { vcc: true } });
  for (const m of new Set(c.G.map((g) => g.merk))) if (m !== 'na') R.push({ l: `Meter ${m}`, dim: 'merk', b: m, pred: (g) => g.merk === m, extra: { key: 'merk', val: m, label: `Merk ${m}` }, f: { merk_b: m } });
  return R.map((r) => ({ ...r, ...bukti(c, r.pred) }));
}
function kesimpulan(c) {
  const R = semuaTanda(c);
  const kuat = R.filter((r) => r.t >= KECIL && r.lift >= 1.5).sort((a, b) => b.lift - a.lift).slice(0, 6);
  // pasangan dua tanda dari dimensi berbeda yang lebih kuat dari masing-masing tanda tunggalnya
  const dims = ['ct', 'tok', 'jn', 'th'], pas = [];
  for (let i = 0; i < dims.length; i++) for (let j = i + 1; j < dims.length; j++) {
    for (const [a, la] of DIM[dims[i]].opts) for (const [b, lb] of DIM[dims[j]].opts) {
      const x = bukti(c, (g) => g[dims[i]] === a && g[dims[j]] === b);
      if (x.t < KECIL || x.lift < 1.5) continue;
      const la1 = R.find((r) => r.dim === dims[i] && r.b === a), lb1 = R.find((r) => r.dim === dims[j] && r.b === b);
      if (x.lift < Math.max(la1.lift || 0, lb1.lift || 0) * 1.1) continue;
      pas.push({ ...x, l: `${la} + ${lb}`, f: { [DIM[dims[i]].key]: a, [DIM[dims[j]].key]: b }, extra: [la1.extra, lb1.extra] });
    }
  }
  pas.sort((a, b) => b.lift - a.lift);
  const ctAll = bukti(c, (g) => CT_ADA.has(g.ct));
  const belum = [];
  if (ctAll.n >= 50 && (ctAll.lift === null || ctAll.lift < 1.2 || ctAll.t < KECIL)) belum.push(`Clear Tamper (CT ≥1 kali): ${num(ctAll.t)} temuan dari ${num(ctAll.n)} pemeriksaan ber-CT`);
  const jarang = R.filter((r) => r.n >= 1000 && r.lift !== null && r.lift <= 0.5).sort((a, b) => a.lift - b.lift).slice(0, 3);
  const baris = (r, pasangan) => `<button type="button" class="kcrow" data-tl='${esc(JSON.stringify({ extra: [].concat(r.extra) }))}'><b style="color:${r.lift >= 3 ? '#B42318' : '#8A5A00'}">${num(r.lift, 1)}×</b><span>${esc(r.l)} <small>· ${num(r.t)} temuan dari ${num(r.n)} pemeriksaan${pasangan ? ' · pasangan' : ''}</small></span><span class="pklink">Lihat kasus →</span></button>`;
  return card(`Kesimpulan${P.gol ? ' — temuan ' + esc(P.gol) : ''}`, `${num(c.T)} temuan dari ${num(c.d.n)} pemeriksaan prabayar ${esc(rentangBln(P.from, P.to))} (rata-rata ${pct(c.base * 100, 2)}). Hanya tanda dengan ≥${KECIL} temuan yang disimpulkan. Klik baris untuk melihat kasusnya.`,
    (kuat.length ? `<div class="kcgrid">${kuat.map((r) => baris(r)).join('')}</div>` : `<div class="sub" style="margin:0">Belum ada tanda yang cukup kuat — temuan per kelompok masih di bawah ${KECIL} atau tidak di atas rata-rata.</div>`)
    + (pas.length ? `<div class="kgrp" style="margin-top:8px">PASANGAN TERKUAT</div><div class="kcgrid">${pas.slice(0, 2).map((r) => baris(r, true)).join('')}</div>` : '')
    + (belum.length || jarang.length ? `<div class="kcfoot">${belum.length ? `<div><b>Belum terbukti:</b> ${esc(belum.join(' · '))}</div>` : ''}${jarang.length ? `<div><b>Lebih jarang temuan:</b> ${esc(jarang.map((r) => `${r.l} (${num(r.lift, 1)}×)`).join(' · '))}</div>` : ''}</div>` : ''), 'id="pkes"');
}

// ---------- kartu ----------
// row: { l, pred, kon: [pelanggan, diperiksa, temuan] | null, cek (ceklis Calon TO) | null, extra (saringan telusur) | null, f (daftar), sub, na }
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
    })() : `<div class="stfun"><i>${r.na ? 'tidak dinilai' : '–'}</i></div>`;
    const tip = `${r.l}: ${num(b.t)} temuan dari ${num(b.n)} pemeriksaan (hit rate ${b.rate === null ? '–' : pct(b.rate, 2)})`;
    return `<div class="strow${r.sub ? ' sub' : ''}${lemah ? ' lemah' : ''}">
      <div class="stl">${r.sub ? '↳ ' : ''}${esc(r.l)}${r.na ? '<small>tidak dinilai</small>' : kecil ? `<small>sampel kecil (${num(b.t)} temuan)</small>` : ''}${r.sub ? '<small>bagian dari baris CT di atas</small>' : ''}</div>
      ${kon}
      <button type="button" class="stb" ${r.extra || r.ind ? `data-tl='${esc(JSON.stringify(r.extra ? { extra: [r.extra] } : { ind: r.ind }))}'` : ''} data-pf='${esc(JSON.stringify(r.f))}' data-pl="${esc(judul + ': ' + r.l)}" data-tip="${esc(tip)}" ${b.n ? '' : 'disabled'}>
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
const konB = (k, key, src) => (k && k[key] ? (src ? k[key][src] : k[key]) : null);
function bulanLabel(k, c) { if (!k) return 'belum tersedia'; const a = c ? k.c : k.a; if (!a) return 'belum ada data'; return `data s.d. ${blthLabel(a)}, diperiksa mulai ${blthLabel(bulanBerikut(a))}`; }
function kartuCt(c) {
  const k = c.k, cek = { '1': { ct_min: 1 }, '2-3': { ct_min: 2 }, '4+': { ct_min: 4 } };
  const rows = DIM.ct.opts.map(([b, l]) => ({ l, pred: (g) => g.ct === b, kon: konB(k, 'ct', b) || (k ? [0, 0, 0] : null), cek: cek[b] || null, extra: { key: 'ct_b', val: b, label: l }, f: { ct_b: b } }));
  rows.push({ l: 'CT lewat VCC', sub: true, pred: (g) => g.vcc, kon: k ? k.vcc : null, cek: { vcc: true }, extra: { key: 'vcc', val: true, label: 'CT lewat VCC' }, f: { vcc: true } });
  rows.push({ l: 'CT lalu token turun / tidak beli', sub: true, pred: (g) => CT_ADA.has(g.ct) && TURUN.has(g.tok), kon: k ? k.cttok : null, cek: { ct_min: 1, turun_min: 20 }, extra: null, ind: ['ct3', 'tt'], f: { ct_ada: true, tok_turun: true } });
  rows.push({ l: DIM.ct.na, na: true, pred: (g) => g.ct === 'na', kon: konB(k, 'ct', 'na'), f: { ct_b: 'na' } });
  return kartu(c, 'Clear Tamper', 'Jumlah CT dalam 3 bulan. VCC = diminta lewat command center tanpa petugas.', rows, { konBulan: bulanLabel(k, true), konTot: k ? k.tot_c : null });
}
// v1.11: tanda pantauan Clear Tamper 12 bulan & pembelian token setelah CT terakhir (f_ct_pra). Belum menambah skor.
const CT12 = [['1', 'CT 1 kali', { ct12_min: 1 }], ['2-3', 'CT 2–3 kali', { ct12_min: 2 }], ['4+', 'CT ≥4 kali', { ct12_min: 4 }], ['0', 'Tidak ada CT', null], ['na', 'Data CT kurang', null]];
const CTT = [['tidakbeli', 'Tidak beli token lagi', { ct12_min: 1, ct_turun: 100 }], ['t50', 'Turun ≥50%', { ct12_min: 1, ct_turun: 50 }], ['t20', 'Turun 20–50%', { ct12_min: 1, ct_turun: 20 }],
  ['stabil', 'Stabil / naik', null], ['kurang', 'Data token kurang (< 2 bulan sebelum/sesudah)', null]];
function kartuCt12(ct) {
  if (!ct || !ct.base) return '';
  const [N, T] = ct.base, base = N ? T / N : 0;
  const m = (arr) => Object.fromEntries((arr || []).map((x) => [x[0], x.slice(1)]));
  const J = m(ct.jml), U = m(ct.turun), KJ = m(ct.kini_jml), KU = m(ct.kini_turun);
  const baris = (def, B, K) => def.map(([b, l, cek]) => {
    const [n, t] = B[b] || [0, 0], kini = K[b] ? K[b][0] : null;
    const rate = n ? t / n : null, lift = rate !== null && base ? rate / base : null;
    const tak = b === 'na' || b === 'kurang';
    const syarat = !tak && t >= KECIL && lift > 1;
    const badge = tak ? '<span class="chip">tidak dinilai</span>' : syarat ? '<span class="chip good" title="≥10 temuan dan di atas rata-rata. Bobot skor akan diaktifkan di versi berikutnya setelah disetujui.">memenuhi syarat</span>'
      : '<span class="chip" title="Belum ≥10 temuan atau tidak di atas rata-rata">pantau</span>';
    const kon = kini === null ? '<span class="sub" style="margin:0">–</span>'
      : `<b class="mono">${num(kini)}</b> pelanggan${cek ? ` <button type="button" class="pklink" data-cek='${esc(JSON.stringify(cek))}' data-cl="${esc(l)}">Calon TO →</button>` : ''}`;
    return `<tr${tak ? ' style="color:var(--muted)"' : ''}><td>${esc(l)}</td><td>${kon}</td><td class="mono" style="text-align:right">${num(t)} / ${num(n)}</td><td class="mono" style="text-align:right">${rate === null ? '–' : pct(rate * 100, 2)}</td>
      <td class="mono" style="text-align:right;font-weight:700;color:${!tak && lift >= 1.5 && t >= KECIL ? '#A32D2D' : 'inherit'}">${lift === null || tak ? '–' : num(lift, 1) + '×'}</td><td>${badge}</td></tr>`;
  }).join('');
  const head = (j) => `<tr><th>${j}</th><th>Kondisi saat ini</th><th style="text-align:right">Temuan / diperiksa</th><th style="text-align:right">Hit rate</th><th style="text-align:right">×</th><th></th></tr>`;
  const cb = ct.ct_bulan || [];
  const per = cb[0] ? `Data CT ${blthLabel(cb[0])} – ${blthLabel(cb[1])}` : 'Belum ada data CT';
  return card('Clear Tamper 12 bulan · tanda pantauan', `Jumlah CT 12 bulan sebelum pemeriksaan, dan pembelian token rata-rata 3 bulan sesudah CT terakhir dibanding 3 bulan sebelumnya. Bukti dari pemeriksaan prabayar ${esc(rentangBln(P.from, P.to))} (rata-rata ${pct(base * 100, 2)}, ${num(T)} temuan dari ${num(N)}). ${esc(per)}${ct.olap_akhir ? `, OLAP s.d. ${blthLabel(ct.olap_akhir)}` : ''}. <b>Belum menambah skor Calon TO</b>: baris berlabel "memenuhi syarat" akan diusulkan menjadi bobot di versi berikutnya.`,
    `<div class="tbox"><table class="tbl"><thead>${head('JUMLAH CT 12 BULAN')}</thead><tbody>${baris(CT12, J, KJ)}</tbody></table></div>
     <div class="tbox"><table class="tbl"><thead>${head('PEMBELIAN SETELAH CT TERAKHIR')}</thead><tbody>${baris(CTT, U, KU)}</tbody></table></div>
     <p class="sub" style="margin:0">Kondisi saat ini: pelanggan prabayar dengan CT dalam 12 bulan terakhir data. Pemeriksaan yang data CT-nya belum tersedia (sebelum bulan pertama data CT) masuk "Data CT kurang". Bila data CT 2025 sudah diunggah, bukti ikut bertambah.</p>`, 'id="pct12"');
}
function kartuTok(c) {
  const k = c.k, cek = { t20: { turun_min: 20 }, t50: { turun_min: 50 }, nol1: { nol_min: 1 }, nol2: { nol_min: 2 }, olap0: { olap0: true } };
  const rows = DIM.tok.opts.map(([b, l]) => ({ l, pred: (g) => g.tok === b, kon: konB(k, 'tok', b) || (k ? [0, 0, 0] : null), cek: cek[b] || null, extra: { key: 'tok_b', val: b, label: l }, f: { tok_b: b } }));
  rows.push({ l: DIM.tok.na, na: true, pred: (g) => g.tok === 'na', kon: konB(k, 'tok', 'na'), f: { tok_b: 'na' } });
  return kartu(c, 'Pembelian pulsa', 'Rata-rata token 3 bulan dibanding 3 bulan sebelumnya. "Tidak pernah ada di OLAP" = IDPEL tidak muncul di satu pun bulan OLAP.', rows, { konBulan: bulanLabel(k, false), konTot: k ? k.tot_a : null }).replace('</section>', tren(c) + '</section>');
}
function kartuJn(c) {
  const k = c.k, cek = { lt20: { jn_max: 20 }, '20-40': { jn_max: 40 } };
  const rows = DIM.jn.opts.map(([b, l]) => ({ l, pred: (g) => g.jn === b, kon: konB(k, 'jn', b) || (k ? [0, 0, 0] : null), cek: cek[b] || null, extra: { key: 'jn_b', val: b, label: `Jam nyala ${l}` }, f: { jn_b: b } }));
  rows.push({ l: DIM.jn.na, na: true, pred: (g) => g.jn === 'na', kon: konB(k, 'jn', 'na'), f: { jn_b: 'na' } });
  return kartu(c, 'Jam nyala', 'Rata-rata kWh token sebulan ÷ daya (kVA), 3 bulan.', rows, { konBulan: bulanLabel(k, false), konTot: k ? k.tot_a : null });
}
function kartuMeter(c) {
  const k = c.k;
  const rows = [{ sep: 'Tahun meter' }, ...DIM.th.opts.map(([b, l]) => ({ l, pred: (g) => g.th === b, kon: konB(k, 'th', b) || (k ? [0, 0, 0] : null), cek: b === 'le2012' ? { th_max: 2012 } : null, extra: { key: 'th_b', val: b, label: `Meter ${l}` }, f: { th_b: b } })),
    { l: DIM.th.na, na: true, pred: (g) => g.th === 'na', kon: konB(k, 'th', 'na'), f: { th_b: 'na' } }, { sep: 'Merk meter (urut menurut temuan)' }];
  const merk = [...new Set(c.G.map((g) => g.merk))].filter((m) => m !== 'na')
    .map((m) => ({ m, ...bukti(c, (g) => g.merk === m) })).sort((a, b) => b.t - a.t || b.n - a.n);
  const tampil = st.merkPenuh ? merk : merk.slice(0, 5);
  for (const x of tampil) rows.push({ l: x.m, pred: (g) => g.merk === x.m, kon: konB(k, 'merk', x.m) || (k ? [0, 0, 0] : null), cek: null, extra: { key: 'merk', val: x.m, label: `Merk ${x.m}` }, f: { merk_b: x.m } });
  if (merk.length > tampil.length) rows.push({ more: `+ ${merk.length - tampil.length} merk lainnya ↓` });
  rows.push({ l: 'Merk tidak tercatat', na: true, pred: (g) => g.merk === 'na', kon: konB(k, 'merk', 'na'), f: { merk_b: 'na' } });
  return kartu(c, 'Informasi meter', 'Tahun tera dan merk meter menurut DIL. Merk tidak punya ceklis di Calon TO.', rows, { konBulan: bulanLabel(k, false), konTot: k ? k.tot_a : null });
}

// Rata-rata token menjelang pemeriksaan — hanya titik dengan cukup kasus
function tren(c) {
  const T = c.d.tren.map((r) => ({ tem: r[0], pos: r[1], idx: +r[2], n: r[3] }));
  const a = T.filter((r) => r.tem && r.n >= KECIL).sort((x, y) => x.pos - y.pos), b = T.filter((r) => !r.tem && r.n >= 20).sort((x, y) => x.pos - y.pos);
  const head = '<div style="font-weight:700;font-size:13px">Rata-rata token menjelang pemeriksaan</div>';
  if (a.length < 3) {
    const mx = Math.max(0, ...T.filter((r) => r.tem).map((r) => r.n));
    return `<div class="sttren">${head}<p class="sub" style="margin:2px 0 0">Grafik tampil bila tiap titik punya ≥${KECIL} temuan berdata token. Saat ini paling banyak ${num(mx)} temuan per titik — <i>belum cukup data</i>.</p></div>`;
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
  return `<div class="sttren">${head}<p class="sub" style="margin:2px 0 4px">Indeks token (rata-rata bulan ke-6…4 sebelum pemeriksaan = 100). Hanya titik dengan ≥${KECIL} temuan.</p>
    <svg viewBox="0 0 ${Wd} ${H}" width="100%" style="max-width:620px;display:block" role="img" aria-label="Indeks token sebelum pemeriksaan">${g}</svg>${legend([['Temuan', '#e34948'], ['Sesuai', '#9AA3B2']])}</div>`;
}

// ---------- matriks gabungan ----------
function matriks(c) {
  const R = DIM[st.mRow], K = DIM[st.mCol];
  const sel = (id, v) => `<select data-md="${id}">${Object.entries(DIM).map(([k, x]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${x.label}</option>`).join('')}</select>`;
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
const TOKL = Object.fromEntries([...DIM.tok.opts, ['na', 'Data kurang']]);
async function daftar(ctx, box, f, label, nav) {
  const el = box.querySelector('#pdaftar');
  el.innerHTML = '<div class="loading"><span class="spin"></span>Memuat daftar…</div>';
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  let r;
  try { r = await ctx.rpc('f_pola_pra_daftar', { p_from: P.from + '-01', p_to: endOf(P.to), p_f: { ...f, ...(P.gol ? { gol: P.gol } : {}) }, p_limit: 1000 }, { cache: false }); }
  catch (e) { el.innerHTML = `<div class="note warn">${esc(e.message)}</div>`; return; }
  const cols = [{ h: 'IDPEL', k: 'idpel', f: (v) => `<span class="mono">${esc(v)}</span>` }, { h: 'Nama', k: 'nama', f: (v) => esc(v || '–') },
    { h: 'Diperiksa', k: 'tgl', f: (v) => tglPendek(v) }, { h: 'Hasil', k: 'gol', f: (v) => (v === 'Sesuai' ? '<span class="chip good">Sesuai</span>' : `<span class="chip crit">${esc(v)}</span>`) },
    { h: 'Rp TS', k: 'rupiah_ts', r: 1, f: (v) => (v ? rp(v) : '–') }, { h: 'CT', k: 'ct_n', r: 1, f: (v, x) => (v === null ? '–' : `${num(v)}${x.vcc ? ' <small style="color:#b42318">VCC</small>' : ''}`) },
    { h: 'Token sebelum → jendela', k: 'w1', r: 1, f: (v, x) => `${x.w0 === null ? '–' : num(x.w0)} → ${v === null ? '–' : num(v)} kWh <small style="color:var(--muted)">${esc(TOKL[x.tok_b] || '')}</small>` },
    { h: 'Jam nyala', k: 'jn', r: 1, f: (v) => (v === null ? '–' : num(v)) }, { h: 'Meter', k: 'merk', f: (v, x) => `${esc(v || '–')}${x.th ? ` (${x.th})` : ''}` },
    { h: '', k: 'idpel', f: () => '<span class="pklink">Profil →</span>' }];
  el.innerHTML = card(`Daftar pemeriksaan: ${esc(label)}`, `${num(r.total)} pemeriksaan, ${num(r.temuan)} temuan (${pct(r.total ? r.temuan / r.total * 100 : 0, 2)}). ${r.total > r.rows.length ? `Menampilkan ${num(r.rows.length)} pertama; temuan di atas.` : 'Temuan di atas.'} Klik baris untuk membuka profil pelanggan.`,
    `<div style="display:flex;gap:8px;justify-content:flex-end"><button class="btn sm" type="button" id="pdx">Unduh Excel</button><button class="btn sm" type="button" id="pdc">Tutup</button></div>` + table(cols, r.rows, { onRow: true, maxh: 460 }));
  el.querySelector('#pdc').onclick = () => { el.innerHTML = ''; };
  el.querySelector('#pdx').onclick = () => exportXlsx(`statistik-prabayar-${label.replace(/[^\w]+/g, '-').slice(0, 40)}.xlsx`, [['Daftar', r.rows.map((x) => ({ IDPEL: x.idpel, Nama: x.nama, Gardu: x.gardu, Kecamatan: x.kecamatan, 'Tgl periksa': x.tgl, Hasil: x.gol, 'Rp TS': x.rupiah_ts, 'CT 3 bln': x.ct_n, VCC: x.vcc ? 'Ya' : '', 'Token pembanding (kWh)': x.w0, 'Token jendela (kWh)': x.w1, 'Kelompok token': TOKL[x.tok_b], 'Jam nyala': x.jn, 'Merk meter': x.merk, 'Tahun meter': x.th, Daya: x.daya }))]]);
  el.querySelectorAll('tr.click').forEach((tr) => { tr.onclick = () => nav.profil(r.rows[+tr.dataset.i].idpel); });
}

function ikat(ctx, box, c, nav) {
  // bagian bukti / kesimpulan: ke kasus temuan bila ada saringan telusur, selain itu daftar pemeriksaan
  box.querySelectorAll('[data-tl]').forEach((el) => { el.onclick = () => nav.kasus({ ...JSON.parse(el.dataset.tl), dari: 'Statistik tanda' }); });
  box.querySelectorAll('.stb:not([data-tl])[data-pf], .kcrow[data-pf], .mxc[data-pf]').forEach((el) => { el.onclick = () => daftar(ctx, box, JSON.parse(el.dataset.pf), el.dataset.pl, nav); });
  box.querySelectorAll('[data-cek]').forEach((el) => { el.onclick = () => nav.calon(JSON.parse(el.dataset.cek), el.dataset.cl); });
  box.querySelectorAll('[data-md]').forEach((s) => { s.onchange = () => { st[s.dataset.md] = s.value; statistikTab(ctx, box, nav); }; });
  const mp = box.querySelector('[data-merk-penuh]'); if (mp) mp.onclick = () => { st.merkPenuh = true; statistikTab(ctx, box, nav); };
}
