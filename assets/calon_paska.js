// Tab "Calon TO pascabayar" halaman Pascabayar (v1.10a), meniru calon.js prabayar.
// Data dari f_calon_paska (tabel calon_paska) dan f_calon_paska_bobot (bobot + uji mundur).
import { esc, num, pct, kpi, card, grid, empty, tglPendek, title, exportXlsx } from './ui.js';
import { P, blthL, geserB, hitungUlang, KODE_URUT, KD_AB, kodeTeks } from './bersama_paska.js';
import { contohAktif, contohTab, setContoh, ambilPolaTim, polaTimCard, ikatPolaTim } from './contoh.js';

const CEK = [
  ['turun_min', 'kWh turun ≥ {v}%', 50, 10, 100],
  ['nol_min', 'kWh nol ≥ {v} bulan (3 bln terakhir)', 1, 1, 3],
  ['jn_max', 'Jam nyala < {v} jam', 40, 5, 400],
  ['jn_min', 'Jam nyala ≥ {v} jam', 500, 100, 2000],
  ['jn720', 'Jam nyala ≥ 720 jam (melebihi batas daya)'],
  ['kode', 'Kode baca DPM 3 bulan terakhir salah satu dari:', 'kode'],
  ['daya_max', 'Daya ≤ {v} VA', 450, 450, 200000],
  ['th_max', 'Meter tahun ≤ {v}', 2012, 1990, 2030],
  ['belum_bulan', 'Belum diperiksa {v} bulan terakhir', 6, 1, 36],
];
const DIML = { kw: 'Pemakaian kWh', jn: 'Jam nyala', kd: 'Kode baca', th: 'Tahun meter', dy: 'Daya', lonjak: 'Lonjakan baca' };
const BL = { stabil: 'stabil', naik: 'naik ≥20%', t20: 'turun 20–50%', t50: 'turun ≥50%', nol1: 'kWh nol 1 bulan', nol2: 'kWh nol ≥2 bulan', dpm0: 'tidak ada di DPM',
  lt20: '< 20 jam', '20-40': '20–40 jam', '40-400': '40–400 jam', '400-500': '400–500 jam', '500-720': '500–720 jam', ge720: '≥ 720 jam', cek: 'data tidak wajar',
  le2012: '≤ 2012', '2013-2018': '2013–2018', ge2019: '≥ 2019', 450: '450 VA', 900: '900 VA', 1300: '1.300 VA', 2200: '2.200 VA', '3500-5500': '3.500–5.500 VA', gt5500: '> 5.500 VA',
  ya: '1 bulan', na: 'data belum ada' };
const PER = 50;
const lab = (x) => (x.dim === 'kd' ? kodeTeks(x.b) : BL[x.b] || x.b);

const simpan = (k, v) => { try { localStorage.setItem('p2tl_calonpaska_' + k, JSON.stringify(v)); } catch (e) { /* abaikan */ } };
const baca = (k, d) => { try { const v = localStorage.getItem('p2tl_calonpaska_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const st = { cek: baca('cek', {}), hanya: baca('hanya', false), pola: baca('pola', null), kec: '', gardu: '', kat: '', tarif: '', q: '', hal: 0, dari: '' };

// Dipanggil dari tab Statistik tanda: terapkan ceklis yang sesuai dengan kelompok tanda
export function setCalonCek(cek, label = '') {
  st.cek = Object.fromEntries(Object.entries(cek).map(([k, v]) => [k, v === true ? { on: true } : Array.isArray(v) ? { on: true, v } : { on: true, v: Number(v) }]));
  st.hanya = true; st.hal = 0; st.dari = label;
  simpan('cek', st.cek); simpan('hanya', st.hanya);
}

function param(extra = {}) {
  const p = {};
  for (const [k, , def] of CEK) {
    const c = st.cek[k];
    if (!c || !c.on) continue;
    if (def === 'kode') { if (Array.isArray(c.v) && c.v.length) p.kode = c.v; } else p[k] = def === undefined ? true : Number(c.v ?? def);
  }
  if (st.hanya) p.hanya_lolos = true;
  if (st.pola) p.pola = st.pola;
  if (st.kec) p.kec = st.kec;
  if (st.gardu) p.gardu = st.gardu;
  if (st.kat) p.kategori = st.kat;
  if (st.tarif) p.tarif = st.tarif;
  if (st.q) p.q = st.q;
  return { ...p, limit: PER, offset: st.hal * PER, ...extra };
}
export function muatCalon(ctx) {
  const p = param();
  const pb = { ...p };
  for (const k of ['limit', 'offset', 'belum_bulan', 'hanya_lolos', 'kec', 'gardu', 'kategori', 'tarif', 'q', 'pola']) delete pb[k];
  return Promise.all([ctx.rpc('f_calon_paska', { p }), ctx.rpc('f_calon_paska_bobot', { p: pb })]);
}
const cekAktif = () => !!st.pola || CEK.some(([k, , def]) => st.cek[k] && st.cek[k].on && (def !== 'kode' || (Array.isArray(st.cek[k].v) && st.cek[k].v.length)));

export async function calonTab(ctx, box, bukaProfil) {
  if (contohAktif('paska')) {
    await contohTab(ctx, box, 'paska', { bukaProfil, kembali: () => calonTab(ctx, box, bukaProfil),
      pakaiPola: (id) => { st.pola = id; st.hanya = true; st.hal = 0; simpan('pola', st.pola); simpan('hanya', st.hanya); calonTab(ctx, box, bukaProfil); } });
    return;
  }
  box.innerHTML = '<div class="loading"><span class="spin"></span>Memuat calon TO…</div>';
  let d, b, pl;
  try { [[d, b], pl] = await Promise.all([muatCalon(ctx), ambilPolaTim(ctx, 'paska')]); }
  catch (e) {
    box.innerHTML = /f_calon_paska|function/i.test(e.message) ? '<div class="note warn">Fungsi Calon TO pascabayar belum terpasang di database. Admin perlu menjalankan <b>supabase/update-v1.10a.sql</b> di Supabase SQL Editor.</div>' : `<div class="note warn">${esc(e.message)}</div>`;
    return;
  }
  if (!ctx.alive()) return;
  if (!d.n_all) { box.innerHTML = '<div class="note">Belum ada pelanggan pascabayar yang dinilai. Pastikan DPM paskabayar sudah diunggah, lalu klik "Hitung ulang" di tab Pola temuan.</div>'; return; }
  const dari = st.dari ? `<div class="kaktif" style="margin-bottom:12px"><span>Dibuka dari Statistik tanda: <b>${esc(st.dari)}</b> — ceklis yang sesuai sudah diterapkan, hanya yang lolos ditampilkan.</span><button type="button" class="pklink" id="cdari">Tutup</button></div>` : '';
  if (pl && st.pola && !pl.some((t) => t.id === st.pola)) { st.pola = null; simpan('pola', null); return calonTab(ctx, box, bukaProfil); }
  box.innerHTML = dari + '<div id="kecnote"></div>' + `<div class="cgrid">${panel(ctx, d, b)}<div style="display:flex;flex-direction:column;gap:14px;min-width:0">${ringkas(d, b)}${polaTimCard('paska', pl, st.pola)}${saring(ctx)}${daftar(d)}</div></div>`;
  ctx.rpc('f_kecuali_to', {}).then((k) => { const el = box.querySelector('#kecnote'); if (el && k && k.n) el.innerHTML = `<div class="note" style="margin-bottom:12px">${num(k.n)} pelanggan dikecualikan dari Calon TO (${(k.kelompok || []).map((x) => esc(x.kelompok)).join(', ')}). Daftarnya dikelola admin di <a href="#/data">Kelola Data</a>.</div>`; }).catch(() => {});
  ikat(ctx, box, d, bukaProfil);
  ikatPolaTim(box, pl, {
    pilih: (id) => { st.pola = id; if (id) st.hanya = true; st.hal = 0; st.dari = ''; simpan('pola', st.pola); simpan('hanya', st.hanya); calonTab(ctx, box, bukaProfil); },
    buka: (t) => { setContoh('paska', { id_p2tl: t.id_p2tl }, t); calonTab(ctx, box, bukaProfil).then(() => window.scrollTo(0, 0)); },
    hapus: async (id) => { await ctx.rpc('f_pola_to_hapus', { p_id: id }, { cache: false }); if (st.pola === id) { st.pola = null; simpan('pola', null); } calonTab(ctx, box, bukaProfil); },
  });
}

function jendela(d) {
  const i = d.info || {};
  const kw = i.a ? `${blthL(geserB(i.a, -2))} – ${blthL(i.a)} dibanding ${blthL(geserB(i.a, -5))} – ${blthL(geserB(i.a, -3))}` : '–';
  // bulan DPM di jendela yang jumlah pelanggannya jauh di bawah bulan lain → kemungkinan file tidak lengkap
  const ol = (d.dpm || []).map(([bl, n]) => ({ bl, n }));
  const med = ol.length ? ol.map((x) => x.n).sort((a, z) => a - z)[Math.floor(ol.length / 2)] : 0;
  const win = i.a ? [0, 1, 2, 3, 4, 5].map((k) => geserB(i.a, -k)) : [];
  const kurang = ol.filter((x) => win.includes(x.bl) && med && x.n < med * 0.9);
  const hilang = win.filter((bl) => !ol.some((x) => x.bl === bl));
  return `<div class="note">Kondisi terkini setiap pelanggan di DPM ${esc(blthL(i.a))}. kWh dan jam nyala: ${esc(kw)}. Kode baca: 3 bulan terakhir, format lama dan baru digabung menurut daftar resmi. Dihitung ulang otomatis setelah unggah${i.dibuat ? `, terakhir ${tglPendek(i.dibuat)}` : ''}.</div>`
    + (kurang.length || hilang.length ? `<div class="note warn"><b>Periksa kelengkapan DPM:</b> ${[...kurang.map((x) => `${blthL(x.bl)} hanya ${num(x.n)} pelanggan (bulan lain ±${num(med)})`), ...hilang.map((bl) => `${blthL(bl)} belum diunggah`)].join(', ')}.</div>` : '')
    + (i.n_lonjak || i.n_cek ? `<div class="note warn"><b>Data DPM perlu dicek:</b> ${num(i.n_lonjak || 0)} pelanggan punya bulan dengan lonjakan baca (jam nyala ≥720 dan ≥5× bulan lain, mis. setelah ganti meter) — bulan itu tidak ikut dirata-rata dan diberi label <span class="chip warn">Lonjakan baca</span>. ${num(i.n_cek || 0)} pelanggan punya jam nyala di atas 2.160 jam (kemungkinan angka stand) — tidak diberi skor, berlabel <span class="chip warn">cek</span>, dan ditaruh di bawah daftar.</div>` : '');
}

function panel(ctx, d, b) {
  const rows = CEK.map(([k, lab, def, mn, mx]) => {
    const c = st.cek[k] || {};
    if (def === 'kode') {
      // pilihan: kode yang muncul di pemeriksaan pascabayar (bobot) + yang sudah dipilih
      const ada = new Set([...(b.bobot || []).filter((x) => x.dim === 'kd').map((x) => x.b), ...(Array.isArray(c.v) ? c.v : [])]);
      const bob = Object.fromEntries((b.bobot || []).filter((x) => x.dim === 'kd').map((x) => [x.b, x.bobot]));
      const pil = Array.isArray(c.v) ? c.v : KODE_URUT.filter((x) => bob[x] > 0);
      const chips = KODE_URUT.filter((x) => KD_AB.has(x) || x === '2').filter((x) => ada.has(x)).map((x) =>
        `<button type="button" class="kchip${pil.includes(x) ? ' on' : ''}" data-kc="${esc(x)}" aria-pressed="${pil.includes(x)}" title="${esc(kodeTeks(x))}${bob[x] > 0 ? ` · bobot +${bob[x]}` : ''}">${esc(kodeTeks(x))}</button>`).join('');
      return `<div class="ccek" style="flex-direction:column;align-items:stretch;gap:6px"><label style="display:flex;gap:8px;align-items:flex-start;cursor:pointer"><input type="checkbox" data-ck="kode" ${c.on ? 'checked' : ''}><span>${esc(lab)}</span></label><div class="kchips" data-kcs>${chips || '<span class="sub" style="margin:0">Belum ada kode baca di data pemeriksaan.</span>'}</div></div>`;
    }
    const inp = def === undefined ? '' : `<input type="number" data-cv="${k}" value="${esc(c.v ?? def)}" min="${mn}" max="${mx}" step="1" aria-label="Ambang ${esc(lab.replace('{v}', ''))}">`;
    const parts = lab.split('{v}');
    return `<label class="ccek"><input type="checkbox" data-ck="${k}" ${c.on ? 'checked' : ''}><span>${esc(parts[0])}${inp}${esc(parts[1] || '')}</span></label>`;
  }).join('');
  const bb = (b.bobot || []).filter((x) => x.bobot > 0).sort((x, y) => y.bobot - x.bobot);
  const nol = (b.bobot || []).filter((x) => x.bobot === 0 && (['dpm0', 'naik', 'cek'].includes(x.b) || (x.dim === 'kd' && x.b === '2')));
  const bobot = bb.length ? `<div class="cbob">${bb.map((x) => `<span data-tip="${esc(`${DIML[x.dim]}: ${lab(x)} — ${num(x.t)} temuan dari ${num(x.n)} pemeriksaan, ${num(+x.lift, 1)}× rata-rata`)}">${esc(DIML[x.dim])}: ${esc(BL[x.b] || x.b)}</span><b>${num(x.bobot)}</b>`).join('')}</div>`
    : '<div class="sub">Belum ada tanda yang cukup kuat untuk diberi bobot.</div>';
  return `<aside class="card cpanel" style="gap:10px">
    <div><h2>Aturan wajib (ceklis)</h2><p class="sub">Pelanggan harus memenuhi semua yang dicentang. Ambang bisa diubah.</p></div>
    <div style="display:flex;flex-direction:column">${rows}</div>
    <label class="ccek" style="border-top:1px solid var(--line);padding-top:8px"><input type="checkbox" id="chanya" ${st.hanya ? 'checked' : ''}><span>Tampilkan hanya yang lolos ceklis</span></label>
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <button class="btn pri sm" type="button" id="cterap">Terapkan aturan</button>
      <button class="btn sm" type="button" id="ckosong" ${cekAktif() || st.hanya ? '' : 'disabled'}>Kosongkan</button>
      <span class="sub" id="cubah" style="margin:0;color:#8A5A00;display:none">Ada perubahan yang belum diterapkan</span></div>
    <div style="border-top:1px solid var(--line);padding-top:10px;display:flex;flex-direction:column;gap:8px"><h2 style="font-size:14px">Bobot skor otomatis</h2>
      <p class="sub">Dari tab Pola temuan: ${num(b.pola_t)} temuan dari ${num(b.pola_n)} pemeriksaan pascabayar. Bobot = kelipatan hit rate × 10, dibatasi 5–35; tanda dengan kurang dari 10 temuan atau tidak di atas rata-rata diberi 0. Skor = jumlah bobot, maksimal 100. Data DPM tidak wajar tidak diberi skor.</p>
      ${bobot}
      ${nol.length ? `<p class="sub" style="margin-top:6px">Bobot 0: ${esc(nol.map((x) => `${DIML[x.dim]} ${lab(x)} (${num(x.t)}/${num(x.n)})`).join(', '))}.</p>` : ''}</div>
    ${['uploader', 'admin'].includes(ctx.me?.role) ? '<button class="btn sm" type="button" id="chit">Hitung ulang skor</button>' : ''}
  </aside>`;
}

function ringkas(d, b) {
  const uj = b.uji || [];
  const tot = uj.reduce((a, x) => ({ n: a.n + x.n, t: a.t + x.t }), { n: 0, t: 0 });
  const base = tot.n ? tot.t / tot.n * 100 : 0;
  const ti = uj.find((x) => x.urut === 1);
  const uc = b.uji_cek;
  return jendela(d) + grid([
    kpi('Pascabayar dinilai', num(d.n_all), d.n !== d.n_all ? `${num(d.n)} sesuai saringan` : `Seluruh pelanggan di DPM ${blthL((d.info || {}).a)}`),
    kpi('Lolos ceklis', d.cek ? num(d.lolos) : '–', d.cek ? `${pct(d.n ? d.lolos / d.n * 100 : 0, 2)} dari pelanggan tersaring` : 'Belum ada aturan dicentang'),
    kpi('Skor Tinggi (≥60)', num(d.tinggi), `Sedang (35–59): ${num(d.sedang)}`),
    kpi('Uji mundur skor Tinggi', ti && ti.n ? pct(ti.t / ti.n * 100, 2) : '–', ti && ti.n ? `${num(ti.t)}/${num(ti.n)} pemeriksaan · rata-rata ${pct(base, 2)}` : 'Belum ada pemeriksaan berskor Tinggi'),
  ].join(''), 170)
  + card('Uji mundur pada pemeriksaan yang sudah terjadi', 'Bobot diterapkan ke kondisi pelanggan 3 bulan sebelum setiap pemeriksaan pascabayar yang sudah terjadi. Karena bobot juga dihitung dari data yang sama, angka ini cenderung terlalu bagus; ukuran sebenarnya adalah hit rate calon yang diperiksa setelah daftar ini dipakai.',
    `<div class="tbox"><table class="tbl"><thead><tr><th>Kelompok skor</th><th class="r">Diperiksa</th><th class="r">Temuan</th><th class="r">Hit rate</th><th class="r">× rata-rata</th></tr></thead><tbody>
      ${uj.map((x) => `<tr><td>${esc(x.band)}</td><td class="r">${num(x.n)}</td><td class="r">${num(x.t)}</td><td class="r">${x.n ? pct(x.t / x.n * 100, 2) : '–'}</td><td class="r">${x.n && base ? num(x.t / x.n * 100 / base, 1) + '×' : '–'}</td></tr>`).join('')}
      ${uc ? `<tr style="font-weight:700"><td>Lolos ceklis saat ini</td><td class="r">${num(uc.n)}</td><td class="r">${num(uc.t)}</td><td class="r">${uc.n ? pct(uc.t / uc.n * 100, 2) : '–'}</td><td class="r">${uc.n && base ? num(uc.t / uc.n * 100 / base, 1) + '×' : '–'}</td></tr>` : ''}
    </tbody></table></div>`);
}

function saring(ctx) {
  const kec = (ctx.meta.kecamatan || []).map((k) => `<option ${st.kec === k ? 'selected' : ''}>${esc(k)}</option>`).join('');
  const tr = [['R', 'R (rumah tangga)'], ['B', 'B (bisnis)'], ['S', 'S (sosial)'], ['P', 'P (pemerintah)'], ['I', 'I (industri)']];
  return `<form class="filters" id="csf" style="align-items:flex-end">
    <div class="fld"><label for="ckec">KECAMATAN</label><select id="ckec"><option value="">Semua kecamatan</option>${kec}</select></div>
    <div class="fld"><label for="cgar">GARDU</label><input id="cgar" value="${esc(st.gardu)}" placeholder="JT123" style="min-width:110px;width:120px"></div>
    <div class="fld"><label for="ckat">SKOR</label><select id="ckat"><option value="">Semua skor</option><option value="tinggi" ${st.kat === 'tinggi' ? 'selected' : ''}>Tinggi (≥60)</option><option value="sedang" ${st.kat === 'sedang' ? 'selected' : ''}>Sedang (35–59)</option><option value="ada" ${st.kat === 'ada' ? 'selected' : ''}>Skor &gt; 0</option><option value="cek" ${st.kat === 'cek' ? 'selected' : ''}>Data DPM tidak wajar</option></select></div>
    <div class="fld"><label for="ctar">TARIF</label><select id="ctar"><option value="">Semua tarif</option>${tr.map(([k, l]) => `<option value="${k}" ${st.tarif === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
    <div class="fld" style="flex:1 1 160px"><label for="cq">CARI IDPEL / NAMA</label><input id="cq" value="${esc(st.q)}" style="width:100%"></div>
    <button class="btn pri" type="submit">Terapkan</button><button class="btn" type="button" id="cdl">Unduh Excel</button></form>`;
}

export function tanda(r) {
  const t = [];
  if (r.data_cek) t.push(['warn', 'Cek data DPM']);
  const tr = r.w0 > 0 && r.w1 !== null ? (r.w1 - r.w0) / r.w0 * 100 : null;
  if (r.kw_b === 'nol2') t.push(['crit', 'kWh nol ≥2 bln']);
  else if (r.kw_b === 'nol1') t.push(['crit', 'kWh nol 1 bln']);
  else if (r.kw_b === 't50') t.push(['crit', `kWh ${num(tr)}%`]);
  else if (r.kw_b === 't20') t.push(['warn', `kWh ${num(tr)}%`]);
  if (!r.data_cek && r.jn !== null) {
    if (r.jn >= 500) t.push(['crit', `Jam nyala ${num(r.jn)}`]);
    else if (r.jn >= 400) t.push(['warn', `Jam nyala ${num(r.jn)}`]);
    else if (r.jn < 40) t.push([r.jn < 20 ? 'crit' : 'warn', `Jam nyala ${num(r.jn)}`]);
  }
  if (r.lonjak) t.push(['warn', 'Lonjakan baca']);
  if (r.kd_b && !['normal', 'na', 'lain'].includes(r.kd_b)) t.push([r.kd_b === '2' ? '' : 'warn', kodeTeks(r.kd_b)]);
  if (r.daya && r.daya <= 450) t.push(['warn', 'Daya 450']);
  if (r.th && r.th <= 2012) t.push(['warn', `Meter ${r.th}`]);
  return t.length ? t.map(([c, x]) => `<span class="chip ${c}">${esc(x)}</span>`).join(' ') : '<span style="color:var(--muted)">–</span>';
}

function daftar(d) {
  const awal = st.hal * PER;
  const now = Date.now();
  const rows = d.rows.map((r, i) => {
    const umur = r.periksa_tgl ? (now - new Date(r.periksa_tgl).getTime()) / 864e5 : null;
    const per = r.periksa_tgl ? `<span style="${umur < 92 ? 'color:#8A5A00;font-weight:700' : ''}">${tglPendek(r.periksa_tgl)}</span><br><small style="color:var(--muted)">${esc(r.periksa_gol || '')}</small>` : '<span style="color:var(--muted)">Belum pernah</span>';
    const sk = r.data_cek ? '<span class="chip warn" title="Tidak diberi skor sampai data DPM diperbaiki">cek</span>' : `<span class="chip ${r.skor >= 60 ? 'crit' : r.skor >= 35 ? 'warn' : ''}" style="font-family:var(--mono)">${num(r.skor)}</span>`;
    return `<tr class="click" data-i="${i}">${d.cek ? `<td style="text-align:center">${r.lolos ? '<span class="clolos" title="Lolos ceklis">✓</span>' : ''}</td>` : ''}
      <td class="r">${sk}</td>
      <td class="wraps"><span class="mono">${esc(r.idpel)}</span><br><small style="color:var(--muted)">${esc(r.nama || '–')} · ${esc(r.tarif || '')} ${num(r.daya)} VA · ${esc(r.gardu || '–')}</small></td>
      <td class="wraps">${tanda(r)}</td>
      <td class="r">${r.w0 === null ? '–' : num(r.w0)} → ${r.w1 === null ? '–' : num(r.w1)}</td>
      <td>${per}</td>
      <td><span class="pklink">Profil →</span>${r.lat && r.lon ? `<br><a href="https://www.google.com/maps?q=${r.lat},${r.lon}" target="_blank" rel="noopener" data-maps>Peta ↗</a>` : ''}</td></tr>`;
  }).join('');
  const hal = Math.ceil(d.total / PER);
  const nav = hal > 1 ? `<div style="display:flex;gap:8px;align-items:center;justify-content:flex-end"><button class="btn sm" type="button" data-hal="-1" ${st.hal ? '' : 'disabled'}>‹ Sebelumnya</button><span class="sub" style="margin:0">Halaman ${num(st.hal + 1)} dari ${num(hal)}</span><button class="btn sm" type="button" data-hal="1" ${st.hal + 1 < hal ? '' : 'disabled'}>Berikutnya ›</button></div>` : '';
  return card(`${num(d.total)} calon TO pascabayar`, `${d.cek ? (st.hanya ? 'Hanya pelanggan yang lolos ceklis, ' : 'Yang lolos ceklis (✓) di atas, ') : ''}diurutkan menurut skor; pelanggan berlabel <b>cek</b> (data DPM tidak wajar) di bawah. Menampilkan ${num(d.total ? awal + 1 : 0)}–${num(awal + d.rows.length)}. Tanggal pemeriksaan berwarna = diperiksa kurang dari 3 bulan lalu. Klik baris untuk membuka profil.`,
    (d.rows.length ? `<div class="tbox" style="--maxh:760px"><table class="tbl"><thead><tr>${d.cek ? '<th>Ceklis</th>' : ''}<th class="r">Skor</th><th>Pelanggan</th><th>Tanda</th><th class="r" title="Rata-rata kWh per bulan: 3 bulan sebelumnya → 3 bulan DPM terakhir">kWh / bulan<br><small style="font-weight:500">sebelum → kini</small></th><th>Periksa<br>terakhir</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
      : empty('Tidak ada pelanggan yang cocok dengan aturan dan saringan ini.')) + nav, 'id="cdaftar"');
}

function ikat(ctx, box, d, bukaProfil) {
  const ulang = () => { st.hal = 0; simpan('cek', st.cek); simpan('hanya', st.hanya); calonTab(ctx, box, bukaProfil); };
  const cd = box.querySelector('#cdari'); if (cd) cd.onclick = () => { st.dari = ''; cd.closest('.kaktif').remove(); };
  // Ceklis baru berlaku setelah tombol "Terapkan aturan" ditekan
  const draf = () => {
    const cek = {};
    box.querySelectorAll('[data-ck]').forEach((c) => {
      const k = c.dataset.ck, inp = box.querySelector(`[data-cv="${k}"]`);
      let v = inp && inp.value !== '' && Number.isFinite(+inp.value) ? +inp.value : (st.cek[k] || {}).v;
      if (k === 'kode') { const sel = [...box.querySelectorAll('[data-kc].on')].map((x) => x.dataset.kc); v = sel; }
      cek[k] = { on: c.checked, ...(v !== undefined ? { v } : {}) };
    });
    return { cek, hanya: box.querySelector('#chanya').checked };
  };
  const sama = () => { const dr = draf(); return JSON.stringify(dr.cek) === JSON.stringify(Object.fromEntries(CEK.map(([k]) => [k, { on: !!(st.cek[k] || {}).on, ...((st.cek[k] || {}).v !== undefined ? { v: st.cek[k].v } : {}) }]))) && dr.hanya === !!st.hanya; };
  const tandai = () => { const u = !sama(); box.querySelector('#cubah').style.display = u ? '' : 'none'; box.querySelector('#cterap').classList.toggle('pulse', u); };
  box.querySelectorAll('[data-ck], #chanya').forEach((c) => { c.onchange = tandai; });
  box.querySelectorAll('[data-kc]').forEach((x) => {
    x.onclick = () => {
      const on = !x.classList.contains('on'); x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on));
      const cb = box.querySelector('[data-ck="kode"]'); if (cb) cb.checked = !!box.querySelector('[data-kc].on');
      tandai();
    };
  });
  box.querySelectorAll('[data-cv]').forEach((c) => {
    c.onclick = (e) => { e.preventDefault(); e.stopPropagation(); c.focus(); };
    c.oninput = () => { const cb = box.querySelector(`[data-ck="${c.dataset.cv}"]`); if (cb && !cb.checked) cb.checked = true; tandai(); };
    c.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); box.querySelector('#cterap').click(); } };
  });
  box.querySelector('#cterap').onclick = () => { const dr = draf(); st.cek = dr.cek; st.hanya = dr.hanya && cekAktif(); st.dari = ''; ulang(); };
  box.querySelector('#ckosong').onclick = () => { st.cek = Object.fromEntries(Object.entries(st.cek).map(([k, c]) => [k, { ...c, on: false }])); st.hanya = false; st.pola = null; simpan('pola', null); st.dari = ''; ulang(); };
  const f = box.querySelector('#csf');
  f.onsubmit = (e) => { e.preventDefault(); st.kec = f.querySelector('#ckec').value; st.gardu = f.querySelector('#cgar').value.trim(); st.kat = f.querySelector('#ckat').value; st.tarif = f.querySelector('#ctar').value; st.q = f.querySelector('#cq').value.trim(); ulang(); };
  ['#ckec', '#ckat', '#ctar'].forEach((s) => { f.querySelector(s).onchange = () => f.requestSubmit(); });
  box.querySelectorAll('[data-hal]').forEach((bt) => { bt.onclick = () => { st.hal = Math.max(0, st.hal + Number(bt.dataset.hal)); calonTab(ctx, box, bukaProfil).then(() => box.querySelector('#cdaftar')?.scrollIntoView({ block: 'start' })); }; });
  box.querySelectorAll('#cdaftar tr.click').forEach((tr) => { tr.onclick = (e) => { if (e.target.closest('[data-maps]')) return; bukaProfil(d.rows[+tr.dataset.i].idpel); }; });
  const dl = box.querySelector('#cdl');
  dl.onclick = async () => {
    dl.disabled = true; dl.textContent = 'Menyiapkan…';
    try {
      const r = await ctx.rpc('f_calon_paska', { p: param({ limit: 5000, offset: 0 }) }, { cache: false });
      exportXlsx(`calon-to-pascabayar-${new Date().toISOString().slice(0, 10)}.xlsx`, [['Calon TO pascabayar', r.rows.map((x) => ({
        ...(r.cek ? { 'Lolos ceklis': x.lolos ? 'Ya' : '' } : {}), Skor: x.data_cek ? 'cek data' : x.skor, IDPEL: x.idpel, Nama: x.nama, Alamat: x.alamat, Tarif: x.tarif, Daya: x.daya, Gardu: x.gardu,
        Kelurahan: title(x.kelurahan || ''), Kecamatan: title(x.kecamatan || ''), 'kWh sebelum': x.w0, 'kWh 3 bln terakhir': x.w1, 'Kelompok kWh': BL[x.kw_b], 'Bulan kWh nol': x.nol,
        'Jam nyala': x.jn, 'Kelompok jam nyala': BL[x.jn_b], 'Lonjakan baca': x.lonjak ? 'Ya' : '', 'Kode baca (DPM)': x.kode, 'Kode baca': x.kd_b && x.kd_b !== 'na' ? kodeTeks(x.kd_b) : '', 'Merk meter': x.merk, 'Tahun meter': x.th,
        'Periksa terakhir': x.periksa_tgl, 'Hasil terakhir': x.periksa_gol, Lat: x.lat, Lon: x.lon }))]]);
      dl.textContent = r.total > r.rows.length ? `Terunduh ${num(r.rows.length)} teratas` : 'Unduh Excel';
    } catch (e) { dl.textContent = 'Gagal: ' + e.message; }
    dl.disabled = false;
  };
  const hit = box.querySelector('#chit');
  if (hit) hit.onclick = async () => { hit.disabled = true; try { await hitungUlang(ctx, (t) => { hit.textContent = t; }); await ctx.refresh(); P.gen++; calonTab(ctx, box, bukaProfil); } catch (e) { hit.textContent = 'Gagal: ' + e.message; } };
}
