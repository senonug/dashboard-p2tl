// Bagian bersama halaman Pascabayar: Pola & Profil (v1.10a).
// Definisi kelompok tanda, pilihan periode + golongan untuk tab Pola temuan dan Statistik tanda,
// pengambilan data f_pola_paska, dan hitung ulang tiga tahap (pola, calon, kondisi saat ini).
import { esc, tglPendek } from './ui.js';

export const DIM = {
  kw: { label: 'Pemakaian kWh', key: 'kw_b', opts: [['stabil', 'Stabil'], ['naik', 'Naik ≥20%'], ['t20', 'Turun 20–50%'], ['t50', 'Turun ≥50%'], ['nol1', 'kWh nol 1 bulan'], ['nol2', 'kWh nol ≥2 bulan'], ['dpm0', 'Tidak ada di DPM']], na: 'Data kWh kurang' },
  jn: { label: 'Jam nyala', key: 'jn_b', opts: [['lt20', '< 20 jam'], ['20-40', '20–40 jam'], ['40-400', '40–400 jam (wajar)'], ['400-500', '400–500 jam'], ['500-720', '500–720 jam'], ['ge720', '≥ 720 jam']], na: 'Tidak bisa dihitung' },
  kd: { label: 'Kode baca DPM', key: 'kd_b', opts: [['normal', 'Normal'], ['meter', 'Masalah meter'], ['tagih', 'KWH lebih/kurang tagih'], ['kosong', 'Rumah kosong'], ['rbm', 'Tidak sesuai RBM'], ['ganti', 'Ganti kWh meter'], ['huruf', 'Kode huruf (format baru)']], na: 'Kode tidak ada' },
  th: { label: 'Tahun meter', key: 'th_b', opts: [['le2012', '≤ 2012'], ['2013-2018', '2013–2018'], ['ge2019', '≥ 2019']], na: 'Tidak tercatat' },
  dy: { label: 'Daya', key: 'dy_b', opts: [['450', '450 VA'], ['900', '900 VA'], ['1300', '1.300 VA'], ['2200', '2.200 VA'], ['3500-5500', '3.500–5.500 VA'], ['gt5500', '> 5.500 VA']], na: 'Tidak tercatat' },
};
export const JN_CEK = 'Data DPM tidak wajar (> 2.160 jam)';
export const TURUN = new Set(['t20', 't50', 'nol1', 'nol2']);
export const NOL = new Set(['nol1', 'nol2']);
export const TINGGI = new Set(['500-720', 'ge720']);
export const KD_AB = new Set(['meter', 'tagih', 'kosong', 'rbm']);
export const KECIL = 10; // temuan < 10 = sampel kecil
// Ceklis Calon TO yang sesuai dengan tiap kelompok tanda
export const CEK_DARI = {
  kw: { t20: { turun_min: 20 }, t50: { turun_min: 50 }, nol1: { nol_min: 1 }, nol2: { nol_min: 2 } },
  jn: { lt20: { jn_max: 20 }, '20-40': { jn_max: 40 }, '400-500': { jn_min: 400 }, '500-720': { jn_min: 500 }, ge720: { jn720: true } },
  kd: { meter: { kd_ab: true }, tagih: { kd_ab: true }, kosong: { kd_ab: true }, huruf: { huruf: true } },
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
  tulis('Menghitung pola temuan… (1/3)');
  await ctx.rpc('f_hitung_pola_paska', { p_tahap: 1 }, { cache: false });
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
