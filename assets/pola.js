// Tab "Pola temuan" halaman Prabayar: telusur balik kasus temuan (v1.9c5).
// Statistik tanda (kartu, kesimpulan, matriks) ada di statistik.js.
import { esc, num, pct, rp, card, empty, tglPendek } from './ui.js';
import { CT_ADA, TURUN, P, ambilPola, pesanGagal, periodeBar, ikatPeriode } from './bersama.js';

const st = { kDist: '', kInd: [], kExtra: [], kAll: false, kBuka: false, kPenuh: {}, dari: '' };

// Dipanggil dari tab Statistik tanda: buka kasus dengan saringan tertentu
export function setTelusur({ dist = '', ind = [], extra = [], dari = '' } = {}) {
  st.kDist = dist; st.kInd = ind; st.kExtra = extra; st.dari = dari; st.kBuka = true; st.kAll = false; st.kPenuh = {};
}

export async function polaTab(ctx, box, nav) {
  box.innerHTML = '<div class="loading"><span class="spin"></span>Memuat kasus temuan…</div>';
  let d;
  try { d = await ambilPola(ctx); } catch (e) { box.innerHTML = pesanGagal(e); return; }
  if (!ctx.alive()) return;
  if (!d.min) { box.innerHTML = '<div class="note">Belum ada pemeriksaan prabayar yang bisa dihubungkan dengan data OLAP prabayar. Pastikan OLAP prabayar dan data pemeriksaan sudah diunggah.</div>'; return; }
  box.innerHTML = periodeBar(ctx, d) + telusur(d);
  ikatPeriode(ctx, box, () => polaTab(ctx, box, nav));
  ikatTelusur(ctx, box, d, nav);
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
function lolos(k) {
  const x = olahKasus(k);
  if (st.kDist && x.dist !== st.kDist) return false;
  for (const e of st.kExtra) if (k[e.key] !== e.val) return false;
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
      <span class="kts">${esc([k.tarif, k.daya ? num(k.daya) + ' VA' : '', k.merk ? k.merk + (k.th ? ' ' + k.th : '') : ''].filter(Boolean).join(' · ') || '–')}</span>
      <span class="ktag">${labelPola(k, x)}</span>
      ${tokLine ? `<span class="ktl">${esc(tokLine)}</span>` : ''}${ct}
      ${spark(k)}
      <span class="ktf"><span${janggal ? ' style="color:#8A5A00;font-weight:700"' : ''}>${k.rupiah_ts ? 'TS ' + rp(k.rupiah_ts) : 'TS –'}${janggal ? ' ⚠ cek data' : ''}</span><span style="display:flex;gap:10px"><span class="pklink" data-contoh title="Cari pelanggan lain yang cirinya sama dengan kasus ini">Jadikan contoh</span><span class="pklink">Profil →</span></span></span></button>`;
}
const GRUP_KET = { turun: 'pembelian token turun ≥20% sebelum P2TL', nol: 'tidak membeli token ≥1 bulan sebelum P2TL', olap0: 'IDPEL tidak muncul di OLAP sama sekali', stabil: 'pelanggaran tidak terlihat dari pola pembelian token', kurang: 'OLAP bulan jendela belum diunggah' };
const URUT = ['turun', 'nol', 'olap0', 'stabil', 'kurang'];
function telusur(d) {
  const dasar = d.kasus;
  dasar.forEach(olahKasus);
  const ks = dasar.filter(lolos);
  const nDist = Object.fromEntries(DIST.map(([kk]) => [kk, dasar.filter((k) => k._x.dist === kk).length]));
  const DS = URUT.map((k) => DIST.find((r) => r[0] === k));
  const bar = dasar.length ? `<div class="kdist">${DS.filter(([kk]) => nDist[kk]).map(([kk, l, bg, fg]) => `<button type="button" data-dist="${kk}" class="${st.kDist === kk ? 'on' : ''}" style="flex:${nDist[kk]};background:${bg};color:${fg}" data-tip="${esc(`${l}: ${num(nDist[kk])} dari ${num(dasar.length)} kasus — klik untuk melihat kasusnya`)}">${esc(l)} ${num(nDist[kk])}</button>`).join('')}</div>` : '';
  const indBtn = (grp) => IND.filter((r) => r[2] === grp).map(([key, lab, , cek, pen, ket]) => {
    const den = dasar.filter((k) => pen(k, k._x)), n = den.filter((k) => cek(k, k._x)).length;
    const on = st.kInd.includes(key);
    return `<button type="button" class="kind${on ? ' on' : ''}" data-ind="${key}" ${den.length ? '' : 'disabled'}><b>${num(n)}${den.length ? ' · ' + pct(n / den.length * 100, 0) : ''}</b><span>${esc(lab)}</span><small>${den.length ? `dari ${num(den.length)} kasus${ket ? ' ' + ket : ''}` : 'belum ada data'}</small></button>`;
  }).join('');
  const jr = dasar.map((k) => k._x.jarak).filter((v) => v !== null);
  const jarak = `<div class="kind info"><b>${jr.length >= 3 ? num(avg(jr), 1) + ' bln' : '–'}</b><span>Jarak CT terakhir ke P2TL</span><small>${jr.length >= 3 ? `rata-rata dari ${num(jr.length)} kasus` : jr.length ? `terlalu sedikit kasus (${num(jr.length)})` : 'belum ada kasus ber-CT'}</small></div>`;
  const aktif = [...(st.kDist ? [DIST.find((r) => r[0] === st.kDist)[1]] : []), ...st.kInd.map((key) => IND.find((r) => r[0] === key)[1]), ...st.kExtra.map((e) => e.label)];
  const saring = aktif.length > 0, tampil = st.kBuka || saring;
  let isi;
  if (!tampil) {
    isi = `<div class="ktutup"><span>Kartu kasus disembunyikan. Klik bagian batang atau indikator untuk melihat kasusnya.</span><button class="btn sm" type="button" id="kbuka">Tampilkan semua ${num(dasar.length)} kasus ↓</button></div>`;
  } else {
    let n0 = 0;
    const grp = URUT.map((g) => {
      const a = ks.filter((k) => k._x.dist === g); if (!a.length) return '';
      const [, l, bg] = DIST.find((r) => r[0] === g);
      const lim = st.kPenuh[g] ? a.length : Math.min(a.length, 6);
      const html = a.slice(0, lim).map((k, i) => kartuKasus(k, n0 + i)).join('');
      a.forEach((k, i) => { k._i = n0 + i; }); n0 += a.length;
      return `<div class="kgh"><i style="background:${bg}"></i><b>${esc(l)} (${num(a.length)})</b><small>— ${esc(GRUP_KET[g])}</small></div><div class="kgrid">${html}</div>${a.length > lim ? `<div><button class="btn sm" type="button" data-penuh="${g}">Lihat semua ${esc(l.toLowerCase())} (${num(a.length)}) ↓</button></div>` : ''}`;
    }).join('');
    isi = `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><span class="sub" style="margin:0">${saring ? 'Kasus yang lolos saringan' : 'Semua kasus'}, dikelompokkan menurut pola token${st.dari ? ` · dibuka dari ${esc(st.dari)}` : ''}</span><button class="btn sm" type="button" id="ktutup">Sembunyikan kasus ↑</button></div>`
      + (grp || empty('Tidak ada kasus temuan yang memenuhi saringan ini.'));
  }
  return card('Telusur balik kasus temuan', 'Token dan Clear Tamper sebelum setiap temuan prabayar. Klik bagian batang atau indikator untuk menyaring kasus (bisa digabung); klik kartu untuk membuka profil, atau "Jadikan contoh" untuk mencari pelanggan lain yang cirinya sama.',
    `<div><div style="font-size:12.5px;margin-bottom:4px"><b>${num(dasar.length)} kasus temuan${P.gol ? ' ' + esc(P.gol) : ''}</b> — pola token 3 bulan sebelum pemeriksaan:</div>${bar}</div>
     <div class="kgrp">PEMBELIAN TOKEN SEBELUM P2TL</div><div class="kinds">${indBtn('tok')}</div>
     <div class="kgrp">CLEAR TAMPER SEBELUM P2TL</div><div class="kinds">${indBtn('ct')}${jarak}</div>
     ${saring ? `<div class="kaktif"><span>Menampilkan ${num(ks.length)} kasus: <b>${esc(aktif.join(' + '))}</b></span><button type="button" class="pklink" id="khapus">Hapus saringan</button></div>` : ''}
     ${isi}
     ${tampil ? '<div class="klegend"><span><i style="background:#85B7EB"></i>token sebelumnya</span><span><i style="background:#185FA5"></i>3 bulan jendela</span><span><i style="background:#B7BDC7;height:2px"></i>tidak beli</span><span>● CT (merah = VCC, kuning = petugas)</span><span style="color:#534AB7">┆ P2TL = bulan pemeriksaan</span></div>' : ''}`, 'id="ptel"');
}
function ikatTelusur(ctx, box, d, nav) {
  const el = box.querySelector('#ptel'); if (!el) return;
  const ulang = () => { el.outerHTML = telusur(d); ikatTelusur(ctx, box, d, nav); };
  el.querySelectorAll('[data-dist]').forEach((b) => { b.onclick = () => { st.kDist = st.kDist === b.dataset.dist ? '' : b.dataset.dist; st.dari = ''; st.kPenuh = {}; ulang(); }; });
  el.querySelectorAll('[data-ind]').forEach((b) => { b.onclick = () => { const k = b.dataset.ind; st.kInd = st.kInd.includes(k) ? st.kInd.filter((x) => x !== k) : [...st.kInd, k]; st.dari = ''; st.kPenuh = {}; ulang(); }; });
  const kh = el.querySelector('#khapus'); if (kh) kh.onclick = () => { st.kDist = ''; st.kInd = []; st.kExtra = []; st.dari = ''; ulang(); };
  const kb = el.querySelector('#kbuka'); if (kb) kb.onclick = () => { st.kBuka = true; ulang(); };
  const kt = el.querySelector('#ktutup'); if (kt) kt.onclick = () => { st.kBuka = false; st.kDist = ''; st.kInd = []; st.kExtra = []; st.dari = ''; st.kPenuh = {}; ulang(); };
  el.querySelectorAll('[data-penuh]').forEach((b) => { b.onclick = () => { st.kPenuh[b.dataset.penuh] = true; ulang(); }; });
  const ks = d.kasus.filter(lolos);
  el.querySelectorAll('[data-k]').forEach((tr) => { tr.onclick = (e) => { const k = ks.find((x) => x._i === +tr.dataset.k); if (!k) return; if (e.target.closest('[data-contoh]') && nav.contoh) nav.contoh({ id_p2tl: k.id_p2tl }); else nav.profil(k.idpel); }; });
}
