// Cari TO (v1.14): pengguna menyusun kriteria sendiri; dihitung di browser dari data ringkas 12 bulan
// (f_cari_paska_data), lengkap dengan "bukti" = kriteria yang sama diterapkan ke bulan-bulan sebelum tiap pemeriksaan lama.
import { esc, num, pct, card, kpi, exportXlsx, tglPendek, blthLabel } from './ui.js';

const BAGIAN = 6;
const KODE_CH = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const DAYA = [['le900', '≤900'], ['1300', '1.300'], ['2200', '2.200'], ['3500-5500', '3.500–5.500'], ['6600-13200', '6.600–13.200'], ['gt13200', '>13.200']];
const dayaKel = (d) => (d <= 900 ? 'le900' : d <= 1300 ? '1300' : d <= 2200 ? '2200' : d <= 5500 ? '3500-5500' : d <= 13200 ? '6600-13200' : 'gt13200');
const AWAL = () => ({
  bln: 6, gabung: 'dan', urut: 'hilang',
  turun: { on: false, pct: 30, n: 2 }, zigzag: { on: false, pct: 30, n: 2 }, minim: { on: false, kwh: 20, n: 2, kecuali: ['RUMAH KOSONG'] },
  rata3: { on: false, pct: 40 }, jn: { on: false, lt: 40, gt: 720, n: 2 }, kode: { on: false, kode: [], n: 1 }, sejenis: { on: false, pct: 10 },
  skor: { on: false, min: 60 }, daya: [], tarif: [], kec: '', belum: 180,
});
const S = { data: null, muat: null, p: null, templat: [], nama: '', hasil: null };

// ---------- data ----------
function urai(teks, his) {
  const out = [];
  if (!teks) return out;
  for (const ln of teks.split('\n')) {
    const f = ln.split('|');
    const k = new Float32Array(12).fill(NaN);
    const kk = (his ? f[8] : f[6]).split(',');
    for (let i = 0; i < 12 && i < kk.length; i++) if (kk[i] !== '') k[i] = +kk[i];
    const r = { idpel: f[0], daya: +f[1] || 0, tf: f[2], kc: +f[3] || 0, k, kd: (his ? f[9] : f[7]) || '' };
    if (his) { r.t = f[4] === '1'; r.b = f[5] === '1'; r.kwh = +f[6] || 0; r.rp = +f[7] || 0; }
    else { r.skor = f[4] === '' ? null : +f[4]; r.pr = f[5] ? +f[5] : 0; }
    out.push(r);
  }
  return out;
}

async function muatData(ctx, tulis) {
  if (S.data) return S.data;
  if (S.muat) return S.muat;
  S.muat = (async () => {
    const cur = []; let meta = null;
    for (let b = 0; b < BAGIAN; b++) {
      tulis(`Memuat data pemakaian ${b + 1}/${BAGIAN}…`);
      const r = await ctx.rpc('f_cari_paska_data', { p_bag: b, p_n: BAGIAN }, { cache: false });
      if (r.kosong) return { kosong: true };
      if (r.meta) meta = r.meta;
      cur.push(...urai(r.cur, false));
    }
    const his = urai(meta.his, true);
    delete meta.his;
    const tarif = [...new Set(cur.map((x) => x.tf).filter(Boolean))].sort();
    const kodeN = new Map();
    for (const x of cur) for (const c of x.kd) if (c !== '.') kodeN.set(c, (kodeN.get(c) || 0) + 1);
    const kodeAda = [...kodeN.entries()].sort((a, b) => b[1] - a[1]).map(([c, n]) => ({ nama: meta.kode[KODE_CH.indexOf(c)], n }));
    return { meta, cur, his, tarif, kodeAda };
  })();
  try { S.data = await S.muat; return S.data; } finally { S.muat = null; }
}

// ---------- penilaian ----------
function nilai(rows, p, kodeMap, isHis) {
  const N = p.bln, o = 12 - N;
  const mx = new Set((p.minim.kecuali || []).map((n) => kodeMap.get(n)).filter(Boolean));
  const kx = new Set((p.kode.kode || []).map((n) => kodeMap.get(n)).filter(Boolean));
  const fd = p.daya.length ? new Set(p.daya) : null, ft = p.tarif.length ? new Set(p.tarif) : null;
  const kec = p.kec ? +p.kec : 0;
  const pakai = [];
  for (const x of rows) {
    if (fd && !fd.has(dayaKel(x.daya))) continue;
    if (ft && !ft.has(x.tf)) continue;
    if (kec && x.kc !== kec) continue;
    const k = x.k; let s = 0, n = 0, s1 = 0, n1 = 0, s2 = 0, n2 = 0;
    let tu = 0, zz = 0, mi = 0, jn = 0, kd = 0;
    const h = Math.floor(N / 2);
    for (let i = o; i < 12; i++) {
      const v = k[i], c = x.kd[i] || '.';
      if (!Number.isNaN(v)) { s += v; n++; if (i - o < h) { s1 += v; n1++; } else { s2 += v; n2++; } }
      if (i > o && k[i - 1] > 0 && !Number.isNaN(v) && v <= k[i - 1] * (1 - p.turun.pct / 100)) tu++;
      if (i > o + 1) {
        const a = k[i - 2], b = k[i - 1];
        if (!Number.isNaN(a) && !Number.isNaN(b) && !Number.isNaN(v) && Math.sign(v - b) * Math.sign(b - a) < 0
          && Math.abs(v - b) >= p.zigzag.pct / 100 * Math.max(b, 1) && Math.abs(b - a) >= p.zigzag.pct / 100 * Math.max(a, 1)) zz++;
      }
      if (!Number.isNaN(v) && v <= p.minim.kwh && !mx.has(c)) mi++;
      if (!Number.isNaN(v) && x.daya > 0) { const j = (v * 1000) / x.daya; if ((p.jn.lt !== '' && j < +p.jn.lt) || (p.jn.gt !== '' && j > +p.jn.gt)) jn++; }
      if (kx.has(c)) kd++;
    }
    if (!n) continue;
    let r3 = null;
    if (N >= 6) {
      let a = 0, na = 0, b = 0, nb = 0;
      for (let i = 6; i < 9; i++) if (!Number.isNaN(k[i])) { a += k[i]; na++; }
      for (let i = 9; i < 12; i++) if (!Number.isNaN(k[i])) { b += k[i]; nb++; }
      if (na && nb && a > 0) r3 = Math.round((1 - (b / nb) / (a / na)) * 100);
    }
    pakai.push({ x, r: s / n, tu, zz, mi, jn, kd, r3, h1: n1 ? s1 / n1 : null, h2: n2 ? s2 / n2 : null });
  }
  // peringkat pemakaian dalam daya yang sama
  if (p.sejenis.on) {
    const g = new Map();
    for (const z of pakai) { const a = g.get(z.x.daya) || []; a.push(z); g.set(z.x.daya, a); }
    for (const a of g.values()) {
      a.sort((u, v) => u.r - v.r);
      const med = a[Math.floor(a.length / 2)].r;
      a.forEach((z, i) => { z.prank = a.length > 1 ? i / (a.length - 1) : 0.5; z.med = med; });
    }
  }
  const out = [];
  const now = new Date(); const batas = +`${new Date(now.getTime() - (+p.belum || 0) * 864e5).toISOString().slice(0, 10).replace(/-/g, '')}`;
  for (const z of pakai) {
    const sy = [];
    if (p.turun.on) sy.push(z.tu >= p.turun.n);
    if (p.zigzag.on) sy.push(z.zz >= p.zigzag.n);
    if (p.minim.on) sy.push(z.mi >= p.minim.n);
    if (p.rata3.on && N >= 6) sy.push(z.r3 !== null && z.r3 >= p.rata3.pct);
    if (p.jn.on) sy.push(z.jn >= p.jn.n);
    if (p.kode.on) sy.push(z.kd >= p.kode.n);
    if (p.sejenis.on) sy.push(z.prank <= p.sejenis.pct / 100);
    if (sy.length && !(p.gabung === 'atau' ? sy.some(Boolean) : sy.every(Boolean))) continue;
    if (!isHis) {
      if (p.skor.on && (z.x.skor ?? 0) < p.skor.min) continue;
      if (p.belum !== '' && +p.belum > 0 && z.x.pr && z.x.pr >= batas) continue;
    }
    z.hilang = Math.max(0, z.h1 !== null && z.h2 !== null ? (z.h1 - z.h2) * (N - Math.floor(N / 2)) : 0, p.sejenis.on && z.med ? (z.med - z.r) * N : 0);
    out.push(z);
  }
  return { out, n: pakai.length };
}

function aktif(p) { return p.turun.on || p.zigzag.on || p.minim.on || p.rata3.on || p.jn.on || p.kode.on || p.sejenis.on || p.skor.on; }

function hitung() {
  const D = S.data, p = S.p;
  if (!aktif(p)) { S.hasil = null; return; }
  const kodeMap = new Map(D.meta.kode.map((nm, i) => [nm, KODE_CH[i]]));
  const c = nilai(D.cur, p, kodeMap, false);
  const pHis = { ...p, sejenis: p.sejenis };
  const h = nilai(D.his, pHis, kodeMap, true);
  const semuaHis = nilai(D.his, { ...p, turun: { on: false }, zigzag: { on: false }, minim: { on: false, kecuali: [] }, rata3: { on: false }, jn: { on: false, lt: '', gt: '' }, kode: { on: false, kode: [] }, sejenis: { on: false }, skor: { on: false } }, kodeMap, true);
  const turunPct = (z) => (z.h1 > 0 && z.h2 !== null ? (1 - z.h2 / z.h1) * 100 : 0);
  const key = { hilang: (z) => z.hilang, turun: (z) => z.r3 ?? turunPct(z), daya: (z) => z.x.daya, skor: (z) => z.x.skor ?? -1 }[p.urut] || ((z) => z.hilang);
  c.out.sort((a, b) => key(b) - key(a) || (a.x.idpel < b.x.idpel ? -1 : 1));
  const dayaN = {}; for (const z of c.out) { const g = dayaKel(z.x.daya); dayaN[g] = (dayaN[g] || 0) + 1; }
  const hb = h.out, base = semuaHis.out;
  S.hasil = {
    rows: c.out, dayaN, hilang: c.out.reduce((s, z) => s + z.hilang, 0),
    bukti: { n: hb.length, t: hb.filter((z) => z.x.t).length, b: hb.filter((z) => z.x.b).length, kwh: hb.reduce((s, z) => s + (z.x.t ? z.x.kwh : 0), 0), rp: hb.reduce((s, z) => s + (z.x.t ? z.x.rp : 0), 0),
      bn: base.length, bt: base.filter((z) => z.x.t).length },
  };
}

function alasan(z, p, meta) {
  const a = [];
  if (p.turun.on && z.tu) a.push(`turun ≥${p.turun.pct}% ${z.tu}×`);
  if (p.zigzag.on && z.zz) a.push(`naik-turun ${z.zz}×`);
  if (p.minim.on && z.mi) a.push(`kWh ≤${p.minim.kwh} ${z.mi} bln`);
  if (p.rata3.on && z.r3 !== null) a.push(`rata 3 bln ${z.r3 >= 0 ? 'turun' : 'naik'} ${Math.abs(z.r3)}%`);
  if (p.jn.on && z.jn) a.push(`jam nyala di luar batas ${z.jn} bln`);
  if (p.kode.on && z.kd) a.push(`kode ${p.kode.kode.join('/')} ${z.kd}×`);
  if (p.sejenis.on && z.prank !== undefined) a.push(`${Math.round(z.prank * 100)}% terbawah di daya ${num(z.x.daya)}`);
  const kd = [...new Set(z.x.kd.slice(12 - p.bln).split('').filter((c) => c !== '.'))].map((c) => meta.kode[KODE_CH.indexOf(c)]);
  if (kd.length) a.push(`kode baca: ${kd.slice(0, 3).join(', ')}`);
  return a.join(' · ');
}

function garis(k, n) {
  const v = Array.from(k.slice(12 - n));
  const ok = v.filter((x) => !Number.isNaN(x));
  if (!ok.length) return '';
  const mx = Math.max(...ok, 1), w = 84, hgt = 24;
  const pts = v.map((x, i) => (Number.isNaN(x) ? null : `${(i * (w - 4)) / Math.max(1, n - 1) + 2},${hgt - 2 - (x / mx) * (hgt - 4)}`)).filter(Boolean).join(' ');
  return `<svg width="${w}" height="${hgt}" aria-hidden="true"><polyline fill="none" stroke="#2f7bd6" stroke-width="1.6" points="${pts}"/></svg>`;
}

// ---------- tampilan ----------
const inp = (k, v, w = 46) => `<input data-k="${k}" value="${esc(String(v ?? ''))}" inputmode="numeric" style="width:${w}px;height:28px;padding:0 6px">`;
const cb = (k, on, lbl) => `<label class="cari-k"><input type="checkbox" data-k="${k}" ${on ? 'checked' : ''}> ${lbl}</label>`;

function panel(D) {
  const p = S.p;
  const kodeChip = (grup) => D.kodeAda.slice(0, 14).map((x) => `<button type="button" class="cari-ch ${p[grup][grup === 'minim' ? 'kecuali' : 'kode'].includes(x.nama) ? 'on' : ''}" data-kode="${grup}" data-v="${esc(x.nama)}" title="${num(x.n)} bulan-pelanggan">${esc(x.nama.length > 3 ? x.nama.charAt(0) + x.nama.slice(1).toLowerCase() : x.nama)}</button>`).join('');
  return `<div class="card cari-panel" style="gap:10px">
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">
      <div class="fld"><label for="ctpl">TEMPLAT</label><select id="ctpl"><option value="">— kriteria baru —</option>${S.templat.map((t) => `<option value="${t.id}" ${S.nama === t.nama ? 'selected' : ''}>${esc(t.nama)}</option>`).join('')}</select></div>
      <div class="fld"><label for="cbln">PERIODE</label><select id="cbln">${[3, 6, 9, 12].map((n) => `<option value="${n}" ${p.bln === n ? 'selected' : ''}>${n} bulan terakhir</option>`).join('')}</select></div>
      <div class="fld"><label for="cgab">GABUNG</label><select id="cgab"><option value="dan" ${p.gabung === 'dan' ? 'selected' : ''}>semua terpenuhi</option><option value="atau" ${p.gabung === 'atau' ? 'selected' : ''}>salah satu</option></select></div>
    </div>
    <div class="cari-kr">${cb('turun.on', p.turun.on, '')}Pemakaian turun ≥ ${inp('turun.pct', p.turun.pct)} % dari bulan sebelumnya, minimal ${inp('turun.n', p.turun.n, 36)} kali</div>
    <div class="cari-kr">${cb('zigzag.on', p.zigzag.on, '')}Naik-turun bergantian ≥ ${inp('zigzag.pct', p.zigzag.pct)} %, minimal ${inp('zigzag.n', p.zigzag.n, 36)} kali</div>
    <div class="cari-kr">${cb('minim.on', p.minim.on, '')}kWh ≤ ${inp('minim.kwh', p.minim.kwh)} minimal ${inp('minim.n', p.minim.n, 36)} bulan, kode baca <b>bukan</b>:<div class="cari-chs">${kodeChip('minim')}</div></div>
    <div class="cari-kr">${cb('rata3.on', p.rata3.on, '')}Rata-rata 3 bulan terakhir turun ≥ ${inp('rata3.pct', p.rata3.pct)} % dari 3 bulan sebelumnya${p.bln < 6 ? ' <small style="color:var(--muted)">(perlu periode ≥6 bulan)</small>' : ''}</div>
    <div class="cari-kr">${cb('jn.on', p.jn.on, '')}Jam nyala &lt; ${inp('jn.lt', p.jn.lt)} atau &gt; ${inp('jn.gt', p.jn.gt, 52)}, minimal ${inp('jn.n', p.jn.n, 36)} bulan</div>
    <div class="cari-kr">${cb('kode.on', p.kode.on, '')}Kode baca berikut muncul minimal ${inp('kode.n', p.kode.n, 36)} kali:<div class="cari-chs">${kodeChip('kode')}</div></div>
    <div class="cari-kr">${cb('sejenis.on', p.sejenis.on, '')}Pemakaian di ${inp('sejenis.pct', p.sejenis.pct)} % terbawah pelanggan dengan daya sama</div>
    <div class="cari-kr">${cb('skor.on', p.skor.on, '')}Skor otomatis ≥ ${inp('skor.min', p.skor.min)}</div>
    <div class="cari-kr" style="display:block">Daya <div class="cari-chs">${DAYA.map(([k, t]) => `<button type="button" class="cari-ch ${p.daya.includes(k) ? 'on' : ''}" data-daya="${k}">${t}</button>`).join('')}</div></div>
    <div class="cari-kr" style="display:block">Tarif <div class="cari-chs">${D.tarif.map((t) => `<button type="button" class="cari-ch ${p.tarif.includes(t) ? 'on' : ''}" data-tarif="${esc(t)}">${esc(t)}</button>`).join('')}</div></div>
    <div class="cari-kr">Kecamatan <select data-k="kec" style="height:28px">${['<option value="">Semua</option>', ...D.meta.kec.map((k, i) => `<option value="${i + 1}" ${String(p.kec) === String(i + 1) ? 'selected' : ''}>${esc(k)}</option>`)].join('')}</select></div>
    <div class="cari-kr">Belum diperiksa ${inp('belum', p.belum, 52)} hari terakhir</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn" id="creset">Kosongkan</button>${S.canSave ? '<button type="button" class="btn" id="csimpan">Simpan sebagai templat</button>' : ''}${S.canSave && S.nama ? '<button type="button" class="btn" id="chapus" style="color:#b42318">Hapus templat</button>' : ''}</div>
    <p class="sub" style="margin:0">Pelanggan di daftar Pengecualian TO (${num(D.meta.dikecualikan)}) tidak ikut. Jam nyala = kWh ÷ kVA daya. Data: ${blthLabel(D.meta.bulan[12 - p.bln])} – ${blthLabel(D.meta.bulan[11])}.</p>
  </div>`;
}

function hasilHtml(D) {
  const p = S.p, H = S.hasil;
  if (!H) return '<div class="note">Centang minimal satu kriteria di kiri untuk mulai mencari.</div>';
  const B = H.bukti, hit = B.n ? B.t / B.n : null, base = B.bn ? B.bt / B.bn : null;
  const kali = hit !== null && base ? hit / base : null;
  const kecil = B.n < 30;
  const kp = `<div class="grid" style="--min:180px">
    ${kpi('Cocok sekarang', num(H.rows.length), `pelanggan · perkiraan ${num(Math.round(H.hilang))} kWh hilang`)}
    ${kpi('Bukti: hit rate dulu', kecil ? 'belum cukup' : pct(hit * 100, 1), kecil ? `hanya ${num(B.n)} pemeriksaan lama yang cocok (perlu ≥30)` : `${kali ? `${kali.toFixed(1).replace('.', ',')}× rata-rata ${pct(base * 100, 1)}` : ''} · ${num(B.t)} temuan dari ${num(B.n)} pemeriksaan`)}
    ${kpi('Bukti: P2–P4 · kWh TS', `${num(B.b)} · ${num(B.kwh)} kWh`, `Rp TS ${num(Math.round(B.rp / 1e6))} juta (keterangan; tanpa TS tidak wajar & pengecualian)`)}
  </div>
  <p class="sub" style="margin:2px 0 0">Bukti = kriteria yang sama diterapkan ke ${p.bln} bulan sebelum setiap pemeriksaan pascabayar yang tercatat${p.skor.on || +p.belum > 0 ? ' (skor dan "belum diperiksa" tidak ikut diuji karena tidak berlaku untuk masa lalu)' : ''}.</p>`;
  const dn = DAYA.map(([k, t]) => (H.dayaN[k] ? `<span class="chip">${t} VA · ${num(H.dayaN[k])}</span>` : '')).join('');
  const top = H.rows.slice(0, 200);
  const tb = `<div class="tbox" style="max-height:640px"><table class="tbl"><thead><tr><th>#</th><th>IDPEL</th><th>Tarif/daya</th><th>${p.bln} bulan (kWh)</th><th>Alasan cocok</th><th class="r">kWh hilang*</th><th class="r">Skor</th><th>Diperiksa</th></tr></thead><tbody>
    ${top.map((z, i) => `<tr class="click" data-id="${esc(z.x.idpel)}"><td>${i + 1}</td><td class="mono">${esc(z.x.idpel)}</td><td>${esc(z.x.tf)} ${num(z.x.daya)}</td><td>${garis(z.x.k, p.bln)}</td><td class="cari-alasan">${esc(alasan(z, p, D.meta))}</td><td class="r">${num(Math.round(z.hilang))}</td><td class="r">${z.x.skor ?? '–'}</td><td>${z.x.pr ? tglPendek(`${String(z.x.pr).slice(0, 4)}-${String(z.x.pr).slice(4, 6)}-${String(z.x.pr).slice(6, 8)}`) : 'belum'}</td></tr>`).join('')}
  </tbody></table></div>`;
  return `${kp}<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">${dn}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">
      <div class="fld"><label for="curut">URUTKAN</label><select id="curut">${[['hilang', 'Perkiraan kWh hilang'], ['turun', 'Penurunan terbesar'], ['daya', 'Daya terbesar'], ['skor', 'Skor otomatis']].map(([k, t]) => `<option value="${k}" ${p.urut === k ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="fld"><label for="cjml">UNDUH / PETA</label><select id="cjml">${[50, 100, 200, 500, 1000, 3000].map((n) => `<option value="${n}">${n} teratas</option>`).join('')}</select></div>
      <button type="button" class="btn pri" id="cunduh" ${H.rows.length ? '' : 'disabled'}>Unduh Excel untuk petugas</button>
      <button type="button" class="btn" id="cpeta" ${H.rows.length ? '' : 'disabled'}>Lihat di Peta Kerja</button>
      <span class="sub" id="cmsg" style="margin:0"></span>
    </div>
    ${H.rows.length ? tb : '<div class="note">Tidak ada pelanggan yang memenuhi kriteria. Longgarkan angka atau pilih "salah satu".</div>'}
    <p class="sub" style="margin:0">Menampilkan ${num(top.length)} dari ${num(H.rows.length)}. *Perkiraan kWh hilang = selisih rata-rata paruh awal dan paruh akhir periode × jumlah bulan${p.sejenis.on ? ', atau selisih terhadap median pelanggan berdaya sama' : ''}. Klik baris untuk membuka profil.</p>`;
}

function setDalam(o, path, v) { const k = path.split('.'); let t = o; while (k.length > 1) t = t[k.shift()]; t[k[0]] = v; }

export async function cariTab(ctx, box, bukaProfil) {
  S.canSave = ['uploader', 'admin'].includes(ctx.me?.role);
  if (!S.p) S.p = AWAL();
  box.innerHTML = '<div class="loading"><span class="spin"></span><span id="cmuat">Memuat data pemakaian…</span></div>';
  let D;
  try {
    const [d, t] = await Promise.all([muatData(ctx, (m) => { const e = box.querySelector('#cmuat'); if (e) e.textContent = m; }), ctx.rpc('f_cari_templat', { p_layanan: 'paska' }, { cache: false }).catch(() => [])]);
    D = d; S.templat = t || [];
  } catch (e) {
    box.innerHTML = /f_cari_paska_data|function/i.test(e.message) ? '<div class="note warn">Fungsi Cari TO belum terpasang. Admin perlu menjalankan <b>supabase/update-v1.14.sql</b>.</div>' : `<div class="note warn">${esc(e.message)}</div>`;
    return;
  }
  if (!ctx.alive()) return;
  if (D.kosong) { box.innerHTML = '<div class="note">Belum ada data DPM/OLAP pascabayar.</div>'; return; }
  box.innerHTML = `<div class="note">Susun kriteria sendiri. Jumlah pelanggan yang cocok dan <b>bukti</b> dari pemeriksaan lalu langsung diperbarui setiap angka diubah.</div>
    <div class="cgrid" style="grid-template-columns:440px minmax(0,1fr)"><div id="cpanel"></div><div id="chasil" style="display:flex;flex-direction:column;gap:12px;min-width:0"></div></div>`;
  const pnl = box.querySelector('#cpanel'), hsl = box.querySelector('#chasil');
  let tmr = null;
  const gambarHasil = () => { hitung(); hsl.innerHTML = hasilHtml(D); ikatHasil(); };
  const ulang = (lambat) => { clearTimeout(tmr); tmr = setTimeout(gambarHasil, lambat ? 250 : 0); };
  const gambarPanel = () => { pnl.innerHTML = panel(D); ikatPanel(); };
  function ikatPanel() {
    pnl.querySelectorAll('input[data-k]').forEach((e) => {
      const k = e.dataset.k;
      if (e.type === 'checkbox') e.onchange = () => { setDalam(S.p, k, e.checked); ulang(false); };
      else e.oninput = () => { const v = e.value.trim(); setDalam(S.p, k, v === '' ? '' : Number(v.replace(',', '.'))); ulang(true); };
    });
    pnl.querySelector('select[data-k="kec"]').onchange = (e) => { S.p.kec = e.target.value; ulang(false); };
    pnl.querySelector('#cbln').onchange = (e) => { S.p.bln = +e.target.value; gambarPanel(); ulang(false); };
    pnl.querySelector('#cgab').onchange = (e) => { S.p.gabung = e.target.value; ulang(false); };
    pnl.querySelectorAll('[data-kode]').forEach((b) => { b.onclick = () => {
      const g = b.dataset.kode, arr = g === 'minim' ? S.p.minim.kecuali : S.p.kode.kode, v = b.dataset.v;
      const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v);
      b.classList.toggle('on', i < 0); ulang(false);
    }; });
    const tog = (attr, arr) => pnl.querySelectorAll(`[data-${attr}]`).forEach((b) => { b.onclick = () => {
      const v = b.dataset[attr], i = arr().indexOf(v); if (i >= 0) arr().splice(i, 1); else arr().push(v);
      b.classList.toggle('on', i < 0); ulang(false);
    }; });
    tog('daya', () => S.p.daya); tog('tarif', () => S.p.tarif);
    pnl.querySelector('#ctpl').onchange = (e) => {
      const t = S.templat.find((x) => String(x.id) === e.target.value);
      S.p = AWAL(); S.nama = '';
      if (t) { const pp = t.param || {}; for (const [k, v] of Object.entries(pp)) S.p[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...S.p[k], ...v } : v; S.nama = t.nama; }
      gambarPanel(); ulang(false);
    };
    pnl.querySelector('#creset').onclick = () => { S.p = AWAL(); S.nama = ''; gambarPanel(); ulang(false); };
    const sv = pnl.querySelector('#csimpan');
    if (sv) sv.onclick = async () => {
      const nama = window.prompt('Nama templat (nama yang sama akan diganti):', S.nama || '');
      if (!nama) return;
      try {
        await ctx.rpc('f_cari_templat_simpan', { p_layanan: 'paska', p_nama: nama, p_param: S.p }, { cache: false });
        S.templat = await ctx.rpc('f_cari_templat', { p_layanan: 'paska' }, { cache: false }); S.nama = nama.trim(); gambarPanel();
      } catch (e) { window.alert(e.message); }
    };
    const hp = pnl.querySelector('#chapus');
    if (hp) hp.onclick = async () => {
      const t = S.templat.find((x) => x.nama === S.nama);
      if (!t || !window.confirm(`Hapus templat "${t.nama}"?`)) return;
      try { await ctx.rpc('f_cari_templat_hapus', { p_id: t.id }, { cache: false }); S.templat = await ctx.rpc('f_cari_templat', { p_layanan: 'paska' }, { cache: false }); S.nama = ''; gambarPanel(); } catch (e) { window.alert(e.message); }
    };
  }
  async function rincian(n) {
    const rows = S.hasil.rows.slice(0, n);
    const det = new Map();
    for (let i = 0; i < rows.length; i += 1000) {
      const r = await ctx.rpc('f_cari_detail', { p_idpel: rows.slice(i, i + 1000).map((z) => z.x.idpel) }, { cache: false });
      for (const x of r) det.set(x.idpel, x);
    }
    return rows.map((z) => ({ z, d: det.get(z.x.idpel) || {} }));
  }
  function namaDaftar() { return `${S.nama || 'Kriteria sendiri'} ${new Date().toISOString().slice(0, 10)}`; }
  function ikatHasil() {
    const u = hsl.querySelector('#curut'); if (u) u.onchange = (e) => { S.p.urut = e.target.value; ulang(false); };
    hsl.querySelectorAll('tr[data-id]').forEach((tr) => { tr.onclick = () => bukaProfil(tr.dataset.id); });
    const msg = hsl.querySelector('#cmsg');
    const un = hsl.querySelector('#cunduh');
    if (un) un.onclick = async () => {
      msg.textContent = 'Menyiapkan file…';
      try {
        const n = +hsl.querySelector('#cjml').value, rr = await rincian(n);
        const nm = namaDaftar();
        exportXlsx(`TO ${nm}.xlsx`, [['TO', rr.map(({ z, d }) => ({
          PETUGAS: '', IDPEL: z.x.idpel, Nama: d.nama || '', Alamat: d.alamat || '', Tarif: d.tarif || z.x.tf, Daya: z.x.daya, Gardu: d.gardu || '',
          Kecamatan: d.kec || '', Lat: d.lat ?? '', Lon: d.lon ?? '', 'Alasan masuk daftar': alasan(z, S.p, D.meta), 'Perkiraan kWh hilang': Math.round(z.hilang), 'HASIL PERIKSA': '',
        }))], ['Kriteria', [{ Daftar: nm, Kriteria: JSON.stringify(S.p), Dibuat: new Date().toLocaleString('id-ID'), Jumlah: rr.length }]]]);
        msg.textContent = `${num(rr.length)} pelanggan diunduh.`;
      } catch (e) { msg.textContent = e.message; }
    };
    const pk = hsl.querySelector('#cpeta');
    if (pk) pk.onclick = async () => {
      msg.textContent = 'Menyiapkan peta…';
      try {
        const n = +hsl.querySelector('#cjml').value, rr = await rincian(n);
        window.__cariTO = { nama: namaDaftar(), pts: rr.filter(({ d }) => d.lat && d.lon).map(({ z, d }, i) => [+d.lat, +d.lon, z.x.idpel, i + 1, alasan(z, S.p, D.meta)]) };
        location.hash = '#/cakupan';
      } catch (e) { msg.textContent = e.message; }
    };
  }
  gambarPanel(); gambarHasil();
}
