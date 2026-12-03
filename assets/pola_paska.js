// Tab "Pola temuan" halaman Pascabayar: telusur balik kasus temuan (v1.10a), meniru pola.js prabayar.
import { esc, num, pct, rp, card, empty, tglPendek } from './ui.js';
import { TURUN, NOL, TINGGI, KD_AB, P, ambilPola, pesanGagal, periodeBar, ikatPeriode, kodeTeks, kodeGrup } from './bersama_paska.js';

const st = { kDist: '', kInd: [], kExtra: [], kBuka: false, kPenuh: {}, dari: '' };

// Dipanggil dari tab Statistik tanda: buka kasus dengan saringan tertentu
export function setTelusur({ dist = '', ind = [], extra = [], dari = '' } = {}) {
  st.kDist = dist; st.kInd = ind; st.kExtra = extra; st.dari = dari; st.kBuka = true; st.kPenuh = {};
}

export async function polaTab(ctx, box, nav) {
  box.innerHTML = '<div class="loading"><span class="spin"></span>Memuat kasus temuan…</div>';
  let d;
  try { d = await ambilPola(ctx); } catch (e) { box.innerHTML = pesanGagal(e); return; }
  if (!ctx.alive()) return;
  if (!d.min) { box.innerHTML = '<div class="note">Belum ada pemeriksaan pascabayar yang bisa dihubungkan dengan data DPM paskabayar. Pastikan DPM paskabayar dan data pemeriksaan sudah diunggah.</div>'; return; }
  box.innerHTML = periodeBar(ctx, d) + telusur(d);
  ikatPeriode(ctx, box, () => polaTab(ctx, box, nav));
  ikatTelusur(ctx, box, d, nav);
}

const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const ada = (v) => v !== null && v !== undefined;
function olahKasus(k) {
  if (k._x) return k._x;
  const ubah = k.w0 > 0 && ada(k.w1) ? (k.w1 - k.w0) / k.w0 * 100 : null;
  const dist = k.kw_b === 'dpm0' ? 'dpm0' : k.data_cek ? 'cek' : NOL.has(k.kw_b) ? 'nol' : (k.kw_b === 't20' || k.kw_b === 't50') ? 'turun'
    : TINGGI.has(k.jn_b) ? 'tinggi' : (k.kw_b === 'stabil' || k.kw_b === 'naik') ? 'stabil' : 'kurang';
  k._x = { dist, ubah, berKwh: !['na', 'dpm0'].includes(k.kw_b), berJn: ada(k.jn), berKd: k.kd_b !== 'na' };
  return k._x;
}
const DIST = [['turun', 'Turun', '#E24B4A', '#fff'], ['nol', 'kWh nol', '#EF9F27', '#412402'], ['tinggi', 'Jam nyala ≥500', '#6250d6', '#fff'],
  ['dpm0', 'Tidak di DPM', '#7F77DD', '#fff'], ['stabil', 'Stabil/naik', '#B4B2A9', '#2C2C2A'], ['cek', 'Data tidak wajar', '#F6C35B', '#412402'], ['kurang', 'Data kurang', '#E4E7EC', '#5F5E5A']];
const GRUP_KET = { turun: 'kWh turun ≥20% sebelum P2TL', nol: 'DPM mencatat 0 kWh ≥1 bulan sebelum P2TL', tinggi: 'pemakaian mendekati/melebihi batas daya', dpm0: 'IDPEL tidak muncul di DPM',
  stabil: 'pelanggaran tidak terlihat dari pemakaian kWh', cek: 'jam nyala DPM > 2.160 jam (kemungkinan angka stand)', kurang: 'DPM bulan jendela belum lengkap' };
// [kunci, label, kelompok, syarat, penyebut, keterangan penyebut]
const IND = [
  ['tt', 'Turun ≥20% atau kWh nol', 'kwh', (k) => TURUN.has(k.kw_b), (k, x) => x.berKwh, 'berdata kWh'],
  ['t50', 'Turun ≥50%', 'kwh', (k) => k.kw_b === 't50', (k, x) => x.berKwh, 'berdata kWh'],
  ['nol', 'kWh nol ≥1 bulan', 'kwh', (k) => NOL.has(k.kw_b), (k, x) => x.berKwh, 'berdata kWh'],
  ['jn40', 'Jam nyala < 40 jam', 'jn', (k) => ada(k.jn) && k.jn < 40 && !k.data_cek, (k, x) => x.berJn, 'berdata jam nyala'],
  ['jn500', 'Jam nyala ≥ 500 jam', 'jn', (k) => TINGGI.has(k.jn_b), (k, x) => x.berJn, 'berdata jam nyala'],
  ['lonjak', 'Lonjakan baca', 'jn', (k) => !!k.lonjak, (k, x) => x.berJn, 'berdata jam nyala'],
  ['kdab', 'Kode baca tidak normal', 'jn', (k) => KD_AB.has(k.kd_b), (k, x) => x.berKd, 'berkode baca'],
  ['kdmeter', 'Kode gangguan meter (K, A, B, C, H, J)', 'jn', (k) => KD_AB.has(k.kd_b) && kodeGrup(k.kd_b) === 'meter', (k, x) => x.berKd, 'berkode baca'],
];
function lolos(k) {
  const x = olahKasus(k);
  if (st.kDist && x.dist !== st.kDist) return false;
  for (const e of st.kExtra) if ((e.key === 'lonjak' ? !!k.lonjak : k[e.key]) !== e.val) return false;
  for (const key of st.kInd) { const ind = IND.find((i) => i[0] === key); if (ind && !ind[3](k, x)) return false; }
  return true;
}
function labelBln(tgl, mundur) { let y = +tgl.slice(0, 4), m = +tgl.slice(5, 7) - mundur; while (m < 1) { m += 12; y--; } return `${BLN[m - 1]}${m === 1 ? ' ' + String(y).slice(2) : ''}`; }
function spark(k) {
  const kw = k.kwh || [], jn = k.jnm || [];
  let i0 = kw.findIndex(ada); if (i0 < 0) i0 = 9;
  const idx = []; for (let i = i0; i < 12; i++) idx.push(i);
  const n = idx.filter((i) => ada(kw[i])).length;
  // bulan lonjakan (jam nyala ≥5× rata-rata bulan lain) tidak menentukan skala
  const jv = idx.map((i) => +jn[i]).filter((v) => Number.isFinite(v));
  const biasa = idx.filter((i) => { const j = +jn[i]; if (!Number.isFinite(j) || j < 720) return true; const lain = jv.filter((v) => v !== j); const r = lain.length ? lain.reduce((a, b) => a + b, 0) / lain.length : j; return j < 5 * Math.max(r, 1); });
  const k720 = k.daya ? k.daya * 0.72 : 0;
  const mx = Math.max(1, ...biasa.map((i) => +kw[i] || 0), TINGGI.has(k.jn_b) ? k720 * 1.08 : 0);
  const cw = 15, h = 30, W = 12 * cw + 34, x0 = (12 - idx.length) * cw;
  let g = '';
  idx.forEach((i, j) => {
    const x = x0 + j * cw + 2, v = kw[i];
    if (!ada(v)) g += `<rect x="${x}" y="${h - 3}" width="${cw - 4}" height="3" fill="#F0F2F5"/>`;
    else if (+v === 0) g += `<rect x="${x}" y="${h - 2}" width="${cw - 4}" height="2" fill="#B7BDC7"/>`;
    else if (+v > mx) g += `<rect x="${x}" y="0" width="${cw - 4}" height="${h}" fill="#F6C35B" rx="1.5"/><text x="${x + (cw - 4) / 2}" y="7" font-size="8" text-anchor="middle" fill="#412402">!</text>`;
    else g += `<rect x="${x}" y="${h - (v / mx) * (h - 2)}" width="${cw - 4}" height="${(v / mx) * (h - 2)}" fill="${i >= 9 ? '#185FA5' : '#85B7EB'}" rx="1.5"/>`;
  });
  if (k720 && k720 < mx) { const y7 = h - (k720 / mx) * (h - 2); g += `<line x1="${x0}" x2="${12 * cw}" y1="${y7}" y2="${y7}" stroke="#6250d6" stroke-dasharray="2 2"><title>720 jam nyala = daya penuh sebulan</title></line>`; }
  const xp = 12 * cw + 4;
  g += `<line x1="${xp}" y1="0" x2="${xp}" y2="${h}" stroke="#7F77DD" stroke-dasharray="2 2"/><text x="${xp + 3}" y="9" font-size="8.5" fill="#534AB7">P2TL</text>`;
  g += `<text x="${x0 + 2}" y="${h + 14}" font-size="9" fill="#888780">${labelBln(k.tgl, 12 - idx[0])}</text><text x="${12 * cw}" y="${h + 14}" font-size="9" fill="#888780" text-anchor="end">${labelBln(k.tgl, 1)}</text>`;
  if (k.kw_b === 'dpm0') g += `<text x="${x0 + (12 * cw - x0) / 2}" y="${h / 2 + 2}" font-size="9.5" text-anchor="middle" fill="#534AB7">tidak ada di DPM</text>`;
  else if (n < 3) g += `<text x="${Math.max(4, x0 - 4)}" y="${h / 2 + 2}" font-size="9" text-anchor="${x0 > 60 ? 'end' : 'start'}" fill="#888780">data DPM baru ${n} bulan</text>`;
  const kd = k.kdm || [];
  const tip = idx.map((i) => `${labelBln(k.tgl, 12 - i)}: ${!ada(kw[i]) ? 'DPM belum ada' : num(kw[i]) + ' kWh' + (ada(jn[i]) ? ` · ${num(jn[i])} jam nyala` : '')}${kd[i] && !['NORMAL', 'Z'].includes(kd[i]) ? ' · ' + kd[i] : ''}`).join('\n');
  return `<svg width="100%" height="${h + 18}" viewBox="0 0 ${W} ${h + 18}" data-tip="${esc(tip)}" role="img" aria-label="kWh DPM sebelum pemeriksaan">${g}</svg>`;
}
function labelPola(k, x) {
  const L = [];
  if (k.kw_b === 'dpm0') L.push(['olap', 'Tidak ada di DPM']);
  else if (k.kw_b === 'nol2') L.push(['crit', 'kWh nol ≥2 bln']);
  else if (k.kw_b === 'nol1') L.push(['crit', 'kWh nol 1 bln']);
  else if (k.kw_b === 't50' || k.kw_b === 't20') L.push(['crit', `Turun ${num(Math.abs(x.ubah ?? 0))}%`]);
  else if (k.kw_b === 'naik') L.push(['good', `Naik ${num(x.ubah ?? 0)}%`]);
  else if (k.kw_b === 'stabil') L.push(['', 'Stabil']);
  else L.push(['', 'Data kWh kurang']);
  if (k.data_cek) L.push(['warn', 'Data DPM tidak wajar']);
  else if (TINGGI.has(k.jn_b)) L.push(['crit', `Jam nyala ${num(k.jn)}`]);
  else if (ada(k.jn) && k.jn < 40 && k.kw_b !== 'dpm0') L.push(['warn', `Jam nyala ${num(k.jn)}`]);
  if (k.lonjak) L.push(['warn', 'Lonjakan baca']);
  if (KD_AB.has(k.kd_b)) L.push([kodeGrup(k.kd_b) === 'meter' ? 'crit' : 'warn', kodeTeks(k.kd_b)]);
  else if (k.kd_b === '2') L.push(['', kodeTeks('2')]);
  return L.map(([c, t]) => `<span class="chip ${c}">${esc(t)}</span>`).join('');
}
function kartuKasus(k, i) {
  const x = olahKasus(k);
  const janggal = k.ts_wajar === false || (+k.rupiah_ts || 0) >= 1e9;
  const kwLine = k.kw_b === 'dpm0' ? 'tidak ada di DPM' : ada(k.w0) && ada(k.w1)
    ? `3 bln: ${num(k.w0)} → ${num(k.w1)} kWh${x.ubah !== null ? ` (${x.ubah >= 0 ? '+' : '−'}${num(Math.abs(x.ubah))}%)` : ''}` : ada(k.w1) ? `3 bln terakhir: ${num(k.w1)} kWh` : '';
  return `<button type="button" class="ktile${janggal ? ' kwarn' : ''}" data-k="${i}" title="Buka profil ${esc(k.idpel)}">
      <span class="kth"><span class="mono">${esc(k.idpel)}</span><span class="chip crit">${esc(k.gol)}</span></span>
      <span class="kts">${tglPendek(k.tgl)}${k.nama ? ' · ' + esc(k.nama) : ''}</span>
      <span class="kts">${esc([k.tarif, k.daya ? num(k.daya) + ' VA' : '', k.merk ? k.merk + (k.th ? ' ' + k.th : '') : k.th ? 'meter ' + k.th : ''].filter(Boolean).join(' · ') || '–')}</span>
      <span class="ktag">${labelPola(k, x)}</span>
      ${kwLine ? `<span class="ktl">${esc(kwLine)}</span>` : ''}
      ${spark(k)}
      <span class="ktf"><span${janggal ? ' style="color:#8A5A00;font-weight:700"' : ''}>${k.rupiah_ts ? 'TS ' + rp(k.rupiah_ts) : 'TS –'}${janggal ? ' ⚠ cek data' : ''}</span><span style="display:flex;gap:10px"><span class="pklink" data-contoh title="Cari pelanggan lain yang cirinya sama dengan kasus ini">Jadikan contoh</span><span class="pklink">Profil →</span></span></span></button>`;
}
const URUT = ['turun', 'nol', 'tinggi', 'dpm0', 'stabil', 'cek', 'kurang'];
function telusur(d) {
  const dasar = d.kasus;
  dasar.forEach(olahKasus);
  const ks = dasar.filter(lolos);
  const nDist = Object.fromEntries(DIST.map(([kk]) => [kk, dasar.filter((k) => k._x.dist === kk).length]));
  const DS = URUT.map((k) => DIST.find((r) => r[0] === k));
  const bar = dasar.length ? `<div class="kdist">${DS.filter(([kk]) => nDist[kk]).map(([kk, l, bg, fg]) => `<button type="button" data-dist="${kk}" class="${st.kDist === kk ? 'on' : ''}" style="flex:${nDist[kk]};background:${bg};color:${fg}" data-tip="${esc(`${l}: ${num(nDist[kk])} dari ${num(dasar.length)} kasus — klik untuk melihat kasusnya`)}">${esc(l)} ${num(nDist[kk])}</button>`).join('')}</div>` : '';
  const indBtn = (grp) => IND.filter((r) => r[2] === grp).map(([key, lab, , cek, pen, ket]) => {
    const den = dasar.filter((k) => pen(k, k._x)), n = den.filter((k) => cek(k, k._x)).length;
    return `<button type="button" class="kind${st.kInd.includes(key) ? ' on' : ''}" data-ind="${key}" ${den.length ? '' : 'disabled'}><b>${num(n)}${den.length ? ' · ' + pct(n / den.length * 100, 0) : ''}</b><span>${esc(lab)}</span><small>${den.length ? `dari ${num(den.length)} kasus ${ket}` : 'belum ada data'}</small></button>`;
  }).join('');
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
    isi = `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap"><span class="sub" style="margin:0">${saring ? 'Kasus yang lolos saringan' : 'Semua kasus'}, dikelompokkan menurut pola kWh${st.dari ? ` · dibuka dari ${esc(st.dari)}` : ''}</span><button class="btn sm" type="button" id="ktutup">Sembunyikan kasus ↑</button></div>`
      + (grp || empty('Tidak ada kasus temuan yang memenuhi saringan ini.'));
  }
  const batas = d.kasus.length >= 1500 ? '<div class="note">Menampilkan 1.500 kasus terbaru. Persempit periode untuk melihat kasus yang lebih lama.</div>' : '';
  return card('Telusur balik kasus temuan', 'Pemakaian kWh, jam nyala, dan kode baca DPM sebelum setiap temuan pascabayar. Klik bagian batang atau indikator untuk menyaring kasus (bisa digabung); klik kartu untuk membuka profil, atau "Jadikan contoh" untuk mencari pelanggan lain yang cirinya sama.',
    `<div><div style="font-size:12.5px;margin-bottom:4px"><b>${num(dasar.length)} kasus temuan${P.gol ? ' ' + esc(P.gol) : ''}</b> — pola kWh 3 bulan sebelum pemeriksaan:</div>${bar}</div>
     <div class="kgrp">PEMAKAIAN kWh SEBELUM P2TL</div><div class="kinds">${indBtn('kwh')}</div>
     <div class="kgrp">JAM NYALA & KODE BACA SEBELUM P2TL</div><div class="kinds">${indBtn('jn')}</div>
     ${batas}
     ${saring ? `<div class="kaktif"><span>Menampilkan ${num(ks.length)} kasus: <b>${esc(aktif.join(' + '))}</b></span><button type="button" class="pklink" id="khapus">Hapus saringan</button></div>` : ''}
     ${isi}
     ${tampil ? '<div class="klegend"><span><i style="background:#85B7EB"></i>kWh sebelumnya</span><span><i style="background:#185FA5"></i>3 bulan jendela</span><span><i style="background:#B7BDC7;height:2px"></i>kWh nol</span><span><i style="background:#F6C35B"></i>lonjakan baca</span><span style="color:#534AB7">┄ 720 jam = daya penuh sebulan</span><span style="color:#534AB7">┆ P2TL = bulan pemeriksaan</span></div>' : ''}`, 'id="ptel"');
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
