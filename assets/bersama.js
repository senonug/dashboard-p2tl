// Bagian bersama tab Pola temuan (telusur kasus) dan Statistik tanda (v1.9c5):
// definisi kelompok tanda, pilihan periode + golongan yang dipakai bersama, dan pengambilan data f_pola_pra.
import { esc, tglPendek, blthLabel } from './ui.js';

export const DIM = {
  ct: { label: 'Clear Tamper', key: 'ct_b', opts: [['0', 'Tidak ada CT'], ['1', 'CT 1 kali'], ['2-3', 'CT 2–3 kali'], ['4+', 'CT ≥4 kali']], na: 'Data CT belum ada' },
  tok: { label: 'Pembelian pulsa', key: 'tok_b', opts: [['stabil', 'Stabil / naik'], ['t20', 'Turun 20–50%'], ['t50', 'Turun ≥50%'], ['nol1', 'Tidak beli 1 bulan'], ['nol2', 'Tidak beli ≥2 bulan'], ['olap0', 'Tidak pernah ada di OLAP']], na: 'Data token kurang' },
  jn: { label: 'Jam nyala', key: 'jn_b', opts: [['lt20', '< 20 jam'], ['20-40', '20–40 jam'], ['40-80', '40–80 jam'], ['gt80', '> 80 jam']], na: 'Tidak bisa dihitung' },
  th: { label: 'Tahun meter', key: 'th_b', opts: [['le2012', '≤ 2012'], ['2013-2018', '2013–2018'], ['ge2019', '≥ 2019']], na: 'Tidak tercatat di DIL' },
};
export const CT_ADA = new Set(['1', '2-3', '4+']);
export const TURUN = new Set(['t20', 't50', 'nol1', 'nol2']);
export const KECIL = 10; // temuan < 10 = sampel kecil

// Pilihan periode dan golongan, dipakai bersama kedua tab
export const P = { from: null, to: null, gol: '', v: 0, gen: 0 }; // v naik setiap pilihan berubah (tab lain digambar ulang saat dibuka)
export const ym = (iso) => iso.slice(0, 7);
export const endOf = (m) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo, 0)).toISOString().slice(0, 10); };
export const rentangBln = (a, z) => { const f = (m) => blthLabel(Number(m.replace('-', ''))); return a === z ? f(a) : `${f(a)} – ${f(z)}`; };

// v1.11a: hitung ulang pola, bobot & calon, dan kondisi prabayar bertahap (tiap panggilan dibatasi 30 detik oleh Supabase).
// Hasilnya sama dengan f_hitung_pola_pra lama; dipanggil setelah unggah/hapus data dan dari tombol "Hitung ulang".
export async function hitungPra(ctx, tulis = () => {}) {
  const N = 8;
  for (let b = 0; b < N; b++) {
    tulis(`Menghitung pola temuan prabayar… (1/3, bagian ${b + 1}/${N})`);
    await ctx.rpc('f_hitung_pra_tahap', { p_tahap: 1, p_bag: b, p_n: N }, { cache: false });
  }
  tulis('Menghitung bobot & calon TO prabayar… (2/3)');
  await ctx.rpc('f_hitung_pra_tahap', { p_tahap: 2 }, { cache: false });
  tulis('Menghitung kondisi saat ini prabayar… (3/3)');
  await ctx.rpc('f_hitung_pra_tahap', { p_tahap: 3 }, { cache: false });
}

export async function ambilPola(ctx) {
  const from = P.from ? P.from + '-01' : '2000-01-01', to = P.to ? endOf(P.to) : '2100-12-31';
  const d = await ctx.rpc('f_pola_pra', { p_from: from, p_to: to, p_gol: P.gol || null });
  if (d && d.min && !P.from) { P.from = ym(d.min); P.to = ym(d.max); }
  return d;
}
export function pesanGagal(e) {
  return /f_pola_pra|function|fungsi/i.test(e.message)
    ? '<div class="note warn">Fungsi database untuk halaman ini belum terpasang atau versinya lama. Admin perlu menjalankan <b>supabase/update-v1.9c5.sql</b> di Supabase SQL Editor.</div>'
    : `<div class="note warn">${esc(e.message)}</div>`;
}

export function periodeBar(ctx, d, catatan = '') {
  const gol = (d.gol_ada || []).slice();
  if (P.gol && !gol.includes(P.gol)) gol.push(P.gol);
  return `<form class="filters pbar" style="align-items:flex-end">
    <div class="fld"><label>PEMERIKSAAN DARI BULAN</label><input type="month" data-p="from" value="${P.from}" min="${ym(d.min)}" max="${ym(d.max)}"></div>
    <div class="fld"><label>SAMPAI BULAN</label><input type="month" data-p="to" value="${P.to}" min="${ym(d.min)}" max="${ym(d.max)}"></div>
    <div class="fld"><label>GOLONGAN TEMUAN</label><select data-p="gol"><option value="">Semua golongan</option>${gol.map((g) => `<option ${P.gol === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></div>
    <button class="btn pri" type="submit">Terapkan</button><div class="spacer"></div>
    <div class="sub" style="margin:0;max-width:340px">${catatan || 'Pilihan ini berlaku di tab Pola temuan dan Statistik tanda.'} Dihitung ulang otomatis setelah unggah${d.dibuat ? `, terakhir ${tglPendek(d.dibuat)}` : ''}.</div>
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
    try { await hitungPra(ctx, (t) => { h.textContent = t; }); await ctx.refresh(); P.gen++; ulang(); } catch (e) { h.textContent = 'Gagal: ' + e.message; h.disabled = false; }
  };
}
