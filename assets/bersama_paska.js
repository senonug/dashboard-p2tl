// Bagian bersama halaman Pascabayar: Pola & Profil (v1.10a).
// Definisi kelompok tanda, pilihan periode + golongan untuk tab Pola temuan dan Statistik tanda,
// pengambilan data f_pola_paska, dan hitung ulang tiga tahap (pola, calon, kondisi saat ini).
import { esc, tglPendek } from './ui.js';

// Kode baca DPM menurut daftar resmi (v1.11). Teks format lama (s.d. Sep 2026) dipetakan ke huruf format baru.
export const KODE = {
  K: ['MCB perlu diperiksa', 'meter'], A: ['kWh meter macet', 'meter'], B: ['kWh meter mundur', 'meter'], C: ['kWh meter tidak ada', 'meter'],
  H: ['kWh meter buram/pecah', 'meter'], J: ['Segel tidak ada', 'meter'],
  N: ['kWh lebih tagih', 'baca'], F: ['Rumah kosong', 'baca'], D: ['Pelanggan tidak sesuai RBM', 'baca'], M: ['kWh kurang tagih', 'baca'],
  E: ['Rumah tutup', 'baca'], 1: ['kWh meter tinggi', 'baca'], I: ['kWh meter di dalam bangunan', 'baca'], L: ['Tarif tidak sesuai', 'baca'],
  7: ['Stan dari pelanggan', 'baca'], 3: ['Anjing galak', 'baca'], W: ['Bencana', 'baca'], U: ['Pemadaman', 'baca'], 2: ['Ganti kWh meter', 'baca'],
  lain: ['Kode lain', 'baca'], normal: ['Normal (Z)', 'normal'],
};
export const KODE_URUT = ['K', 'A', 'B', 'C', 'H', 'J', 'N', 'F', 'D', 'M', 'E', '1', 'I', 'L', '7', '3', 'W', 'U', '2', 'lain', 'normal'];
const TEKS_LAMA = { 'MCB PERLU DIPERIKSA': 'K', 'KWH METER MACET': 'A', 'KWH METER MUNDUR': 'B', 'KWH METER TIDAK ADA': 'C', 'KWH METER BURAM/PECAH': 'H',
  'SEGEL TIDAK ADA': 'J', 'KWH LEBIH TAGIH': 'N', 'RUMAH KOSONG': 'F', 'PELANGGAN TIDAK SESUAI RBM': 'D', 'KWH KURANG TAGIH': 'M', 'RUMAH TUTUP': 'E',
  'KWH METER TINGGI': '1', 'KWH METER DIDALAM BANGUNAN': 'I', 'TARIF TIDAK SESUAI': 'L', 'STAN DARI PELANGGAN': '7', 'ANJING GALAK': '3',
  BENCANA: 'W', PEMADAMAN: 'U', 'GANTI KWH METER': '2', NORMAL: 'normal', Z: 'normal' };
// kode mentah DPM (teks lama atau huruf baru) → kunci kode; null bila kosong
export const kodeKunci = (raw) => {
  const t = String(raw ?? '').trim().toUpperCase();
  if (!t || t === '#N/A') return null;
  return TEKS_LAMA[t] || (KODE[t] ? t : 'lain');
};
// "K · MCB perlu diperiksa" (kunci kode) / "Normal (Z)"
export const kodeTeks = (k) => (k === 'normal' || k === 'lain' ? KODE[k][0] : KODE[k] ? `${k} · ${KODE[k][0]}` : String(k || ''));
export const kodeGrup = (k) => (KODE[k] || [null, 'baca'])[1];

export const DIM = {
  kw: { label: 'Pemakaian kWh', key: 'kw_b', opts: [['stabil', 'Stabil'], ['naik', 'Naik ≥20%'], ['t20', 'Turun 20–50%'], ['t50', 'Turun ≥50%'], ['nol1', 'kWh nol 1 bulan'], ['nol2', 'kWh nol ≥2 bulan'], ['dpm0', 'Tidak ada di DPM']], na: 'Data kWh kurang' },
  jn: { label: 'Jam nyala', key: 'jn_b', opts: [['lt20', '< 20 jam'], ['20-40', '20–40 jam'], ['40-400', '40–400 jam (wajar)'], ['400-500', '400–500 jam'], ['500-720', '500–720 jam'], ['ge720', '≥ 720 jam']], na: 'Tidak bisa dihitung' },
  kd: { label: 'Kode baca DPM', key: 'kd_b', opts: KODE_URUT.map((k) => [k, kodeTeks(k)]), na: 'Tidak ada kode baca' },
  th: { label: 'Tahun meter', key: 'th_b', opts: [['le2012', '≤ 2012'], ['2013-2018', '2013–2018'], ['ge2019', '≥ 2019']], na: 'Tidak tercatat' },
  dy: { label: 'Daya', key: 'dy_b', opts: [['450', '450 VA'], ['900', '900 VA'], ['1300', '1.300 VA'], ['2200', '2.200 VA'], ['3500-5500', '3.500–5.500 VA'], ['gt5500', '> 5.500 VA']], na: 'Tidak tercatat' },
};
export const JN_CEK = 'Data DPM tidak wajar (> 2.160 jam)';
export const TURUN = new Set(['t20', 't50', 'nol1', 'nol2']);
export const NOL = new Set(['nol1', 'nol2']);
export const TINGGI = new Set(['500-720', 'ge720']);
// kode "tidak normal" = semua kecuali normal, ganti kWh meter (2), dan kode lain
export const KD_AB = new Set(KODE_URUT.filter((k) => !['normal', '2', 'lain'].includes(k)));
export const KECIL = 10; // temuan < 10 = sampel kecil
// Ceklis Calon TO yang sesuai dengan tiap kelompok tanda
export const CEK_DARI = {
  kw: { t20: { turun_min: 20 }, t50: { turun_min: 50 }, nol1: { nol_min: 1 }, nol2: { nol_min: 2 } },
  jn: { lt20: { jn_max: 20 }, '20-40': { jn_max: 40 }, '400-500': { jn_min: 400 }, '500-720': { jn_min: 500 }, ge720: { jn720: true } },
  kd: Object.fromEntries([...KD_AB].map((k) => [k, { kode: [k] }])),
  th: { le2012: { th_max: 2012 } },
  dy: { 450: { daya_max: 450 } },
};
export const isHuruf = (k) => /^[A-Y0-9]$/.test(String(k || ''));

// Pilihan periode dan golongan, dipakai bersama tab Pola temuan dan Statistik tanda (terpisah dari prabayar)
export const P = { from: null, to: null, gol: '', v: 0, gen: 0 };
export const ym = (iso) => iso.slice(0, 7);
export const endOf = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const blthL = (b) => (b ? `${BLN[(b % 100) - 1]} ${Math.floor(b / 100)}` : '–');
export const rentangBln = (a, z) => { const f = (m) => blthL(Number(m.replace('-', ''))); return a === z ? f(a) : `${f(a)} – ${f(z)}`; };
export const geserB = (b, n) => { let y = Math.floor(b / 100), m = b % 100 + n; while (m < 1) { m += 12; y--; } while (m > 12) { m -= 12; y++; } return y * 100 + m; };

export async function ambilPola(ctx) {
  const from = P.from ? P.from + '-01' : '2000-01-01', to = P.to ? endOf(P.to) : '2100-12-31';
  const d = await ctx.rpc('f_pola_paska', { p_from: from, p_to: to, p_gol: P.gol || null });
  if (d && d.min && !P.from) { P.from = ym(d.min); P.to = ym(d.max); }
  return d;
}
export function pesanGagal(e) {
  return /f_pola_paska|f_kondisi_paska|f_calon_paska|f_profil_paska|function|fungsi/i.test(e.message)
    ? '<div class="note warn">Fungsi database untuk halaman pascabayar belum terpasang. Admin perlu menjalankan <b>supabase/update-v1.10a.sql</b> di Supabase SQL Editor.</div>'
    : `<div class="note warn">${esc(e.message)}</div>`;
}

// Hitung ulang tiga tahap: tiap permintaan dibatasi 30 detik oleh Supabase
export async function hitungUlang(ctx, tulis = () => {}) {
  // v1.11a: pola dibagi 4 panggilan (data 2025 membuat satu panggilan bisa melewati 30 detik)
  const N = 4;
  for (let b = 0; b < N; b++) {
    tulis(`Menghitung pola temuan… (1/3, bagian ${b + 1}/${N})`);
    await ctx.rpc('f_hitung_paska_bagian', { p_bag: b, p_n: N }, { cache: false });
  }
  tulis('Menghitung bobot & calon TO… (2/3)');
  await ctx.rpc('f_hitung_pola_paska', { p_tahap: 2 }, { cache: false });
  tulis('Menghitung kondisi saat ini… (3/3)');
  await ctx.rpc('f_hitung_pola_paska', { p_tahap: 3 }, { cache: false });
}

export function periodeBar(ctx, d, catatan = '') {
  const gol = (d.gol_ada || []).slice();
  if (P.gol && !gol.includes(P.gol)) gol.push(P.gol);
  return `<form class="filters pbar" style="align-items:flex-end">
    <div class="fld"><label>PEMERIKSAAN DARI BULAN</label><input type="month" data-p="from" value="${P.from}" min="${ym(d.min)}" max="${ym(d.max)}"></div>
    <div class="fld"><label>SAMPAI BULAN</label><input type="month" data-p="to" value="${P.to}" min="${ym(d.min)}" max="${ym(d.max)}"></div>
    <div class="fld"><label>GOLONGAN TEMUAN</label><select data-p="gol"><option value="">Semua golongan</option>${gol.map((g) => `<option ${P.gol === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></div>
    <button class="btn pri" type="submit">Terapkan</button><div class="spacer"></div>
    <div class="sub" style="margin:0;max-width:340px">${catatan || 'Pilihan ini berlaku di tab Pola temuan dan Statistik tanda.'} Dihitung ulang otomatis setelah unggah DPM, pemeriksaan, atau DIL${d.dibuat ? `, terakhir ${tglPendek(d.dibuat)}` : ''}.</div>
    ${['uploader', 'admin'].includes(ctx.me?.role) ? '<button class="btn" type="button" data-hitung>Hitung ulang</button>' : ''}</form>`;
}
export function ikatPeriode(ctx, box, ulang) {
  const f = box.querySelector('.pbar'); if (!f) return;
  f.onsubmit = (e) => {
    e.preventDefault();
    let a = f.querySelector('[data-p="from"]').value, z = f.querySelector('[data-p="to"]').value;
    if (!a || !z) return;
    if (a > z) [a, z] = [z, a];
    P.from = a; P.to = z; P.gol = f.querySelector('[data-p="gol"]').value; P.v++;
    ulang();
  };
  f.querySelector('[data-p="gol"]').onchange = () => f.requestSubmit();
  const h = f.querySelector('[data-hitung]');
  if (h) h.onclick = async () => {
    h.disabled = true;
    try { await hitungUlang(ctx, (t) => { h.textContent = t; }); await ctx.refresh(); P.gen++; ulang(); }
    catch (e) { h.textContent = 'Gagal: ' + e.message; h.disabled = false; }
  };
}
