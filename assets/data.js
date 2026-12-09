import { esc, num, pct, rp, kpi, card, grid, table, empty, icon, IC, tglPendek, blthLabel, title } from './ui.js';
import { DATASETS } from './datasets.js';
import { hitungUlang as hitungPaska } from './bersama_paska.js';
import { hitungPra } from './bersama.js';

const DB_LIMIT = 500 * 1024 * 1024;
// satuan biner (1 MB = 1.048.576 byte) seperti batas paket Supabase 500 MB
const fmtSize = (b) => (b >= 1073741824 ? num(b / 1073741824, 2) + ' GB' : b >= 1048576 ? num(b / 1048576, 1) + ' MB' : num(b / 1024) + ' KB');
const jobs = [];
let DPM_N = new Map(); // v1.11a: jumlah pelanggan DPM per bulan (untuk layar periksa OLAP pascabayar)
const BLN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
// Antrean penerapan: file diterapkan satu per satu; pola & calon dihitung sekali setelah antrean kosong
const antre = [];
let antreJalan = false;
let paskaState = null;
let praState = null; // v1.11a: pola & calon prabayar dihitung halaman setelah unggah // pola & calon pascabayar (v1.10a): null | 'hitung' | 'ok' | pesan galat

// Kalender bulan Jan–Des untuk DPM / OLAP (v1.8a)
function kalender(list, label, { cekTurun = true, tambah = null } = {}) {
  const by = new Map(list.map((x) => [x.blth, x]));
  const now = new Date();
  const years = [...new Set([...list.map((x) => Math.floor(x.blth / 100)), now.getFullYear()])].sort((a, b) => b - a);
  const prevOf = (b) => (b % 100 === 1 ? b - 89 : b - 1);
  const rows = years.map((y) => `<tr><td class="mono" style="font-weight:700">${y}</td>${BLN.map((m, i) => {
    const b = y * 100 + i + 1, x = by.get(b);
    if (!x) return `<td class="calx" title="${m} ${y}: belum ada"><span class="cal0">–</span></td>`;
    const pv = by.get(prevOf(b));
    const ch = pv && pv.n ? (x.n - pv.n) / pv.n * 100 : null;
    const bad = x.status !== 'ok', turun = cekTurun && ch !== null && ch < -5;
    const tip = `${m} ${y}: ${num(x.n)} pelanggan${ch !== null ? ` (${ch >= 0 ? '+' : ''}${num(ch, 1)}% vs bulan sebelumnya` + (x.n_baru !== null && x.n_baru !== undefined ? `; ${num(x.n_baru)} baru, ${num(x.n_hilang)} tidak ada lagi` : '') + ')' : ''}${bad ? ' — UNGGAH TERPUTUS, unggah ulang' : ''}${x.file ? ` · ${x.file}` : ''}${x.oleh ? ` · ${x.oleh}` : ''}`;
    return `<td class="calx ${bad ? 'calbad' : turun ? 'calwarn' : 'calok'}" title="${esc(tambah && tambah.has(b) ? tip.replace(':', ': +') + ' (pelengkap DPM bulan ini)' : tip)}"><b>${tambah && tambah.has(b) ? '+' : ''}${num(x.n)}</b>${ch !== null ? `<small>${ch >= 0 ? '+' : ''}${num(ch, 1)}%</small>` : bad ? '<small>terputus</small>' : ''}</td>`;
  }).join('')}</tr>`).join('');
  return `<div style="font-weight:700;font-size:13px;margin:4px 0 6px">${label}</div><div class="tbox"><table class="tbl cal"><thead><tr><th></th>${BLN.map((m) => `<th>${m}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

// v1.11: Pemakaian ruang database per jenis data dan per tahun (f_ruang). Admin bisa menghapus satu tahun penuh.
const RG = [['pra', 'OLAP prabayar', '#2a78d6'], ['paska', 'DPM + OLAP pascabayar', '#6250d6'], ['dil', 'DIL', '#1baf7a'], ['pemeriksaan', 'Pemeriksaan P2TL', '#eb6834'],
  ['hitung', 'Hasil hitung (skor, pola, calon)', '#eda100'], ['ts', 'TS terbayar', '#e87ba4'], ['ct', 'Clear Tamper', '#008300'], ['lain', 'Sistem & lainnya', '#B7BDC7']];
const RT = { pemeriksaan: 'Pemeriksaan P2TL', pra: 'OLAP prabayar', paska: 'DPM + OLAP pascabayar', ts: 'TS terbayar', ct: 'Clear Tamper' };
let ruangPesan = ''; // pesan hasil hapus tahun, tetap tampil setelah halaman digambar ulang
async function ruangCard(ctx, isAdmin) {
  const box = ctx.el.querySelector('#ruang'); if (!box) return;
  let r;
  try { r = await ctx.rpc('f_ruang', {}, { cache: false }); } catch (e) { return; } // fungsi belum terpasang: meteran lama tetap tampil
  if (!r) return;
  window.dispatchEvent(new CustomEvent('p2tl-ruang', { detail: r }));
  if (!box.isConnected) return;
  const db = +r.db || 0, lim = +r.batas || DB_LIMIT, g = { ...r.grup };
  g.lain = Math.max(0, db - Object.values(r.grup).reduce((a, b) => a + (+b || 0), 0));
  const p = db / lim * 100, warna = p >= 90 ? '#d03b3b' : p >= 75 ? '#eda100' : '#1baf7a';
  const bar = `<div class="meter" style="height:14px;display:flex">${RG.map(([k, , c]) => (g[k] > 0 ? `<i style="width:${g[k] / lim * 100}%;background:${c}" data-tip="${esc(`${RG.find((x) => x[0] === k)[1]}: ${fmtSize(g[k])}`)}"></i>` : '')).join('')}</div>`;
  const leg = `<div class="legend">${RG.filter(([k]) => g[k] > 0).map(([k, t, c]) => `<span><i class="dot" style="background:${c}"></i>${esc(t)} <b class="mono" style="font-weight:600">${fmtSize(g[k])}</b></span>`).join('')}</div>`;
  const kini = r.tahun_kini;
  const baris = [];
  for (const k of Object.keys(RT)) {
    const th = r.tahun[k] || [], tot = th.reduce((a, [, n]) => a + n, 0);
    for (const [y, n] of th) baris.push({ k, y, n, b: tot ? (+r.grup[k] || 0) * n / tot : 0 });
  }
  const tabel = baris.length ? `<div class="tbox" style="max-height:340px"><table class="tbl"><thead><tr><th>Data</th><th>Tahun</th><th style="text-align:right">Baris</th><th style="text-align:right">Perkiraan ruang</th>${isAdmin ? '<th></th>' : ''}</tr></thead><tbody>
    ${baris.map((x) => `<tr><td>${esc(RT[x.k])}</td><td class="mono">${x.y}</td><td style="text-align:right" class="mono">${num(x.n)}</td><td style="text-align:right" class="mono">${fmtSize(x.b)}</td>${isAdmin ? `<td style="text-align:right">${x.y >= kini ? '<span class="sub" style="margin:0">tahun berjalan</span>' : `<button type="button" class="btn sm" data-ht="${x.k}" data-hy="${x.y}" style="border-color:#d03b3b;color:#b42318">Hapus tahun…</button>`}</td>` : ''}</tr>`).join('')}
    </tbody></table></div>` : empty('Belum ada data');
  box.innerHTML = `<div class="card" style="gap:10px"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><h2>Pemakaian ruang database (paket gratis ${num(lim / 1048576)} MB)</h2><span class="mono" style="color:${p >= 75 ? warna : 'inherit'};font-weight:700">${fmtSize(db)} · ${pct(p, 0)}</span></div>
    ${bar}${leg}
    ${p >= 90 ? `<div class="note warn">Ruang database hampir penuh. ${isAdmin ? 'Jalankan <b>supabase/pemeliharaan.sql</b> di SQL Editor Supabase, lalu bila masih di atas 90% hapus data tahun lama di tabel di bawah.' : 'Hubungi admin.'}</div>` : ''}
    <details><summary style="cursor:pointer;font-weight:600;font-size:13px">Rincian per tahun</summary><div style="margin-top:8px;display:flex;flex-direction:column;gap:8px">
    <p class="sub" style="margin:0">Perkiraan ruang = ukuran jenis data × porsi baris tahun itu. Ruang hasil penghapusan baru kembali setelah admin menjalankan <b>supabase/pemeliharaan.sql</b>.${isAdmin ? ' Hapus tahun tidak bisa dibatalkan dan tercatat di riwayat unggahan. Tahun berjalan hanya bisa dihapus per bulan.' : ''}</p>
    ${tabel}<span class="sub" id="htm" style="margin:0">${esc(ruangPesan)}</span></div></details></div>`;
  if (ruangPesan) { box.querySelector('details').open = true; ruangPesan = ''; }
  box.querySelectorAll('[data-ht]').forEach((b) => {
    b.onclick = async () => {
      const k = b.dataset.ht, y = +b.dataset.hy, m = box.querySelector('#htm');
      const ketik = window.prompt(`Hapus SELURUH data ${RT[k]} tahun ${y}?\nTindakan ini tidak bisa dibatalkan.\n\nKetik ${y} untuk melanjutkan:`);
      if (ketik === null) return;
      if (ketik.trim() !== String(y)) { m.textContent = 'Dibatalkan: tahun yang diketik tidak sama.'; return; }
      box.querySelectorAll('[data-ht]').forEach((x) => { x.disabled = true; });
      m.textContent = `Menghapus ${RT[k]} ${y}…`;
      try {
        const n = await ctx.rpc('f_hapus_tahun', { p_dataset: k, p_tahun: y }, { cache: false });
        let t = `${num(n)} baris ${RT[k]} ${y} dihapus.`; m.textContent = t;
        if (['pemeriksaan', 'pra', 'ct'].includes(k)) {
          const awal = t;
          try { await hitungPra(ctx, (s2) => { m.textContent = `${awal} ${s2}`; }); t = `${awal} Pola & calon prabayar diperbarui.`; } catch (e4) { t = `${awal} Pola & calon prabayar gagal dihitung: ${e4.message}`; }
          m.textContent = t;
        }
        if (k === 'pemeriksaan' || k === 'paska') {
          const awal = t;
          try { await hitungPaska(ctx, (s2) => { m.textContent = `${awal} ${s2}`; }); t = `${awal} Pola & calon pascabayar diperbarui.`; } catch (e3) { t = `${awal} Pola & calon pascabayar gagal dihitung: ${e3.message}`; }
          m.textContent = t;
        }
        ruangPesan = t; await ctx.refresh(); dataPage(ctx);
      } catch (er) { m.textContent = er.message; box.querySelectorAll('[data-ht]').forEach((x) => { x.disabled = false; }); }
    };
  });
}

// Target tahunan kWh TS terbayar (dipakai Ringkasan Eksekutif)
async function targetCard(ctx, isAdmin) {
  const box = ctx.el.querySelector('#tgt'); if (!box) return;
  let list;
  try { list = await ctx.rpc('f_target_list', {}, { cache: false }); }
  catch (e) { box.innerHTML = `<div class="note warn">Pengaturan target belum tersedia (${esc(e.message)}). Jalankan <b>supabase/update-v1.6.sql</b> di Supabase SQL Editor.</div>`; return; }
  if (!box.isConnected) return;
  const th = new Date().getFullYear();
  box.innerHTML = card('Target kWh TS terbayar per tahun', 'Dipakai blok capaian di Ringkasan Eksekutif. Target dibagi rata per hari (target ÷ jumlah hari dalam setahun).',
    (list.length ? table([{ h: 'Tahun', k: 'tahun' }, { h: 'Target (kWh)', k: 'kwh', r: 1, f: num }, { h: 'Per hari (kWh)', k: 'x', r: 1, f: (v, r) => num(r.kwh / (((r.tahun % 4 === 0 && r.tahun % 100 !== 0) || r.tahun % 400 === 0) ? 366 : 365)) },
      { h: 'Diubah', k: 'updated_at', f: (v, r) => `${v ? tglPendek(v) : '–'} <small style="color:var(--muted)">${esc(r.updated_by || '')}</small>` }], list) : empty('Belum ada target'))
    + (isAdmin ? `<form id="tgf" style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end">
      <div class="fld"><label for="tgy">TAHUN</label><input id="tgy" type="number" min="2020" max="2100" value="${th}" style="min-width:110px"></div>
      <div class="fld"><label for="tgk">TARGET (kWh)</label><input id="tgk" inputmode="numeric" placeholder="mis. 11.500.820" value="${list.find((x) => x.tahun === th) ? num(list.find((x) => x.tahun === th).kwh) : ''}"></div>
      <button class="btn pri" type="submit">Simpan target</button><span class="sub" id="tgm" style="margin:0"></span></form>` : '<p class="sub">Hanya admin yang dapat mengubah target.</p>'));
  const f = box.querySelector('#tgf'); if (!f) return;
  f.onsubmit = async (e) => {
    e.preventDefault();
    const y = Number(f.querySelector('#tgy').value), raw = f.querySelector('#tgk').value.replace(/[.\s]/g, '').replace(',', '.');
    const m = f.querySelector('#tgm');
    const kwh = Number(raw);
    if (!y || !raw || !Number.isFinite(kwh) || kwh <= 0) { m.textContent = 'Isi tahun dan target kWh yang valid.'; return; }
    if (!window.confirm(`Simpan target ${y}: ${num(kwh)} kWh?`)) return;
    m.textContent = 'Menyimpan…';
    try { await ctx.rpc('f_set_target', { p_tahun: y, p_kwh: kwh }, { cache: false }); await ctx.refresh(); targetCard(ctx, isAdmin); }
    catch (er) { m.textContent = er.message; }
  };
}

export async function dataPage(ctx) {
  const canUp = ['uploader', 'admin'].includes(ctx.me?.role);
  const isAdmin = ctx.me?.role === 'admin';
  const d = await ctx.rpc('f_datasets', {}, { cache: false });
  if (!ctx.alive()) return;
  const range = (a, b) => (a ? (a === b ? tglPendek(a) : `${tglPendek(a)} – ${tglPendek(b)}`) : 'Belum ada');
  const ringkasBulan = (arr) => {
    const ok = arr.filter((x) => x.status === 'ok');
    if (!ok.length) return arr.length ? '<span class="err">Unggah terputus, unggah ulang</span>' : 'Belum ada';
    const last = ok[ok.length - 1];
    const putus = arr.filter((x) => x.status !== 'ok');
    return `${blthLabel(ok[0].blth)} – ${blthLabel(last.blth)} · ${ok.length} bulan<br><span style="color:var(--muted)">Terakhir ${num(last.n)} pelanggan</span>${putus.length ? `<br><span class="err">Terputus: ${putus.map((x) => blthLabel(x.blth)).join(', ')}</span>` : ''}`;
  };
  const ds = [
    ['Data Pemeriksaan P2TL', 'Bulanan · rekap P2TL (157 kolom)', d.pemeriksaan.n ? `${num(d.pemeriksaan.n)} pemeriksaan` : '', range(d.pemeriksaan.min, d.pemeriksaan.max), !!d.pemeriksaan.n],
    ['DPM Baca Paskabayar', 'Bulanan · kode baca (kWh hanya untuk bulan yang belum ada OLAP). Bulan = bulan pemakaian (BLTH rekening − 1)', '', ringkasBulan(d.paska), d.paska.some((x) => x.status === 'ok')],
    ['OLAP Pascabayar', 'Bulanan · sumber utama kWh, jam nyala, tarif, daya, DLPD. Bulan = bulan pemakaian (THBLREK rekening − 1)', '', ringkasBulan(d.paska_olap || []), (d.paska_olap || []).some((x) => x.status === 'ok')],
    ['OLAP Prabayar', 'Bulanan · diringkas per pelanggan, disimpan per tahun', '', ringkasBulan(d.pra), d.pra.some((x) => x.status === 'ok')],
    ['Data Induk Langganan (DIL)', 'Berkala · menimpa data lama per IDPEL', d.dil.n ? `${num(d.dil.n)} pelanggan · ${num(d.dil.aktif)} aktif` : '', d.dil.snapshot || (d.dil.n ? 'Tersedia' : 'Belum ada'), !!d.dil.n],
    ['Laporan TS Terbayar', 'Bulanan · per bulan tanggal register', d.ts.n ? `${num(d.ts.n)} pelunasan` : '', range(d.ts.min, d.ts.max), !!d.ts.n],
    ['Clear Tamper (DLPD CT)', 'Bulanan · file .xls/.xlsx dari AP2T, bulan yang sama diganti', '', ringkasBulan(d.ct || []), (d.ct || []).length > 0],
  ];
  const used = d.db_size || 0;
  DPM_N = new Map(d.paska.filter((x) => x.status === 'ok').map((x) => [x.blth, x.n]));
  const cards = ds.map(([t, f, n, per, ok]) => `<section class="card" style="gap:10px"><div style="display:flex;justify-content:space-between;gap:8px;align-items:flex-start"><div><h2>${t}</h2><p class="sub">${f}</p></div>
    <span class="chip ${ok ? 'good' : 'warn'}">${icon(ok ? IC.check : IC.alert, 13)}${ok ? 'Tersedia' : 'Belum ada'}</span></div>
    <div style="font-size:12.5px;line-height:1.65"><span class="lbl">Periode</span><br>${per}${n ? `<br><span style="color:var(--muted)">${n}</span>` : ''}</div></section>`).join('');
  const meter = `<div class="card" style="gap:8px"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><h2>Kapasitas database (paket gratis 500 MB)</h2><span class="mono">${fmtSize(used)} · ${pct((used / DB_LIMIT) * 100, 0)}</span></div>
    <div class="meter"><i style="width:${Math.min(100, (used / DB_LIMIT) * 100)}%;background:${used / DB_LIMIT > 0.85 ? '#d03b3b' : used / DB_LIMIT > 0.65 ? '#eda100' : '#1baf7a'}"></i></div>
    <p class="sub">Sejak v1.8a DPM dan OLAP disimpan per tahun: satu bulan DPM + OLAP menambah sekitar 10 MB (bisa sampai ±18 MB sebelum dirapikan, karena versi lama baris masih tersimpan). Bila meteran di atas ±75%, admin menjalankan <b>supabase/pemeliharaan.sql</b> di SQL Editor Supabase untuk merapikan ruang. Bila tetap penuh, hapus bulan pemakaian lama atau naikkan paket Supabase.</p>
    </div>`;
  const kal = card('Kalender data pemakaian', 'Jumlah pelanggan per bulan yang sudah diunggah. Kuning: turun lebih dari 5% dibanding bulan sebelumnya (periksa apakah file lengkap). Merah: unggah terputus, unggah ulang file bulan itu. Arahkan kursor ke kotak untuk rinciannya.',
    kalender(d.paska, 'DPM Paskabayar · bulan pemakaian (file rekening bulan berikutnya)') + ((d.paska_olap || []).length ? kalender(d.paska_olap, 'OLAP Pascabayar · bulan pemakaian (file rekening bulan berikutnya)') : '') + kalender(d.pra, 'OLAP Prabayar') + kalender(d.ct || [], 'Clear Tamper (pelanggan dengan CT)', { cekTurun: false }));
  const up = canUp ? card('Unggah file baru', 'Tarik satu atau beberapa file sekaligus. Jenis data dikenali otomatis dari judul kolom. Format: .xlsx, .csv, atau .xls (khusus file kecil seperti Clear Tamper). File dibaca di browser Anda, lalu hanya kolom yang dipakai dashboard yang dikirim dalam format CSV ringkas (sekitar setengah ukuran JSON). File aslinya tidak disimpan. NIK, nomor HP, dan kolom yang tidak dipakai dashboard (mis. nomor meter, status kWh, ganti material) dibuang. Pelanggan DIL berstatus BONGKAR/HAPUS yang belum pernah diperiksa tidak disimpan.',
    `<label class="drop" id="drop" for="fi">${icon(IC.upload, 26, '#1c5cab')}<div style="margin-top:8px;font-weight:700">Tarik file ke sini atau klik untuk memilih</div><div class="sub" style="margin-top:4px">Pemeriksaan P2TL · DPM paskabayar · OLAP prabayar · DIL · Laporan TS terbayar · Clear Tamper</div></label>
     <input type="file" id="fi" multiple accept=".xlsx,.xlsm,.xls,.csv,.txt" class="hidden"><div id="jobs" style="display:flex;flex-direction:column;gap:12px"></div>`)
    : '<div class="note">Akun Anda berperan <b>viewer</b>: dapat melihat dashboard tetapi tidak dapat mengunggah. Hubungi admin untuk akses pengunggah.</div>';
  const mo = d.months || {};
  const opt = {
    pemeriksaan: (mo.pemeriksaan || []).map((x) => [x.blth, x.n]),
    paska: d.paska.map((x) => [x.blth, x.n]),
    paska_olap: (d.paska_olap || []).map((x) => [x.blth, x.n]),
    pra: d.pra.map((x) => [x.blth, x.n]),
    ts: (mo.ts || []).map((x) => [x.blth, x.n]),
    ct: (d.ct || []).map((x) => [x.blth, x.n]),
    dil: d.dil.n ? [['semua', d.dil.n]] : [],
  };
  const DSL = { pemeriksaan: 'Data Pemeriksaan P2TL', paska: 'DPM Baca Paskabayar', paska_olap: 'OLAP Pascabayar', pra: 'OLAP Prabayar', ts: 'Laporan TS Terbayar', ct: 'Clear Tamper', dil: 'Data Induk Langganan (seluruhnya)' };
  const del = isAdmin ? card('Hapus data (khusus admin)', 'Hapus satu bulan data yang salah. Untuk DPM/OLAP tidak perlu menghapus sebelum unggah ulang: bulan yang sama otomatis diganti. Mengosongkan DIL juga menghapus nama & alamat lama yang tidak bermasking. Tindakan ini tercatat di riwayat dan tidak bisa dibatalkan.',
    `<form id="delf" style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end">
      <div class="fld"><label for="dds">DATASET</label><select id="dds">${Object.entries(DSL).map(([k, t]) => `<option value="${k}" ${opt[k].length ? '' : 'disabled'}>${t}${opt[k].length ? '' : ' (kosong)'}</option>`).join('')}</select></div>
      <div class="fld"><label for="ddb">PERIODE</label><select id="ddb"></select></div>
      <button class="btn" type="submit" style="border-color:#d03b3b;color:#b42318">Hapus data</button><span class="sub" id="ddm" style="margin:0"></span></form>`) : '';
  const log = card('Riwayat unggahan', 'Semua pengguna melihat riwayat yang sama.', table([{ h: 'Waktu', k: 'created_at', f: (v) => `${tglPendek(v)} <small style="color:var(--muted)">${new Date(v).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}</small>` },
    { h: 'Dataset', k: 'dataset', f: (v) => esc(DATASETS[v]?.label || v) }, { h: 'File', k: 'filename', f: (v) => `<span style="font-size:12px">${esc(v)}</span>` }, { h: 'Periode', k: 'periode', f: (v) => esc(String(v || '').replace(/\d{4}-\d{2}-\d{2}/g, (x) => tglPendek(x)).replace(/\b(20\d{2})(0[1-9]|1[0-2])\b/g, (x) => blthLabel(+x))) },
    { h: 'Baris', k: 'n_rows', r: 1, f: num }, { h: 'Oleh', k: 'uploaded_by', f: (v) => esc(v) }], d.log, { maxh: 380 }));
  ctx.el.innerHTML = `<div class="grid" style="--min:250px">${cards}</div>${kal}<div id="kecuali"></div><div id="ruang">${meter}</div><div id="tgt"></div>${up}${del}${log}<div id="users"></div>`;
  targetCard(ctx, isAdmin);
  ruangCard(ctx, isAdmin);
  kecualiCard(ctx, isAdmin);
  const df = ctx.el.querySelector('#delf');
  if (df) {
    const dsSel = df.querySelector('#dds'), bSel = df.querySelector('#ddb');
    const fill = () => { const o = opt[dsSel.value] || []; bSel.innerHTML = o.map(([b, n]) => `<option value="${b}">${b === 'semua' ? 'Semua' : blthLabel(+b)} · ${num(n)} baris</option>`).join(''); };
    const first = Object.keys(DSL).find((k) => opt[k].length); if (first) dsSel.value = first;
    fill(); dsSel.onchange = fill;
    df.onsubmit = async (e) => {
      e.preventDefault();
      const dsv = dsSel.value, b = bSel.value;
      if (!b) return;
      const label = `${DSL[dsv]} ${b === 'semua' ? '' : 'bulan ' + blthLabel(+b)}`;
      if (!window.confirm(`Hapus ${label}?\nTindakan ini tidak bisa dibatalkan.`)) return;
      const m = df.querySelector('#ddm'); m.textContent = 'Menghapus…';
      try {
        const n = await ctx.rpc('f_hapus_data', { p_dataset: dsv, p_blth: b === 'semua' ? null : Number(b) }, { cache: false });
        m.textContent = `${num(n)} baris dihapus.`;
        if (['pemeriksaan', 'pra', 'ct', 'dil'].includes(dsv)) {
          const awal = m.textContent;
          try { await hitungPra(ctx, (t) => { m.textContent = `${awal} ${t}`; }); m.textContent = `${awal} Pola & calon prabayar diperbarui.`; }
          catch (er4) { m.textContent = `${awal} Pola & calon prabayar gagal dihitung: ${er4.message}`; }
        }
        if (dsv === 'pemeriksaan' || dsv === 'paska' || dsv === 'paska_olap' || dsv === 'dil') {
          const awal = m.textContent;
          try { await hitungPaska(ctx, (t) => { m.textContent = `${awal} ${t}`; }); m.textContent = `${awal} Pola & calon pascabayar diperbarui.`; }
          catch (er3) { m.textContent = `${awal} Pola & calon pascabayar gagal dihitung: ${er3.message}`; }
        }
        await ctx.refresh(); dataPage(ctx);
      } catch (er) { m.textContent = er.message; }
    };
  }
  if (canUp) bindUpload(ctx);

  renderJobs(ctx);
  if (isAdmin) users(ctx);
}

function bindUpload(ctx) {
  const drop = ctx.el.querySelector('#drop'), fi = ctx.el.querySelector('#fi');
  const add = (files) => { for (const f of files) startJob(ctx, f); };
  fi.onchange = () => { add([...fi.files]); fi.value = ''; };
  ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', (e) => add([...e.dataTransfer.files]));
}

// v1.13a: daftar pengecualian TO (mis. TNI AD). Semua pengguna melihat; admin mengunggah / menghapus.
async function kecualiCard(ctx, isAdmin) {
  const box = ctx.el.querySelector('#kecuali');
  if (!box) return;
  let k;
  try { k = await ctx.rpc('f_kecuali_to', {}, { cache: false }); }
  catch (e) { box.innerHTML = /f_kecuali_to|function/i.test(e.message) ? '<div class="note warn">Daftar pengecualian TO belum terpasang. Admin perlu menjalankan <b>supabase/update-v1.13a.sql</b>.</div>' : ''; return; }
  if (!ctx.alive()) return;
  const rows = k.kelompok || [];
  const tbl = rows.length ? `<div class="tbox"><table class="tbl"><thead><tr><th>Kelompok</th><th class="r">IDPEL</th><th>Diperbarui</th>${isAdmin ? '<th></th>' : ''}</tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.kelompok)}</td><td class="r">${num(r.n)}</td><td>${tglPendek(r.dibuat)} <small style="color:var(--muted)">${esc(r.oleh || '')}</small></td>${isAdmin ? `<td><button class="btn" data-khapus="${esc(r.kelompok)}" style="border-color:#d03b3b;color:#b42318;padding:2px 10px">Hapus</button></td>` : ''}</tr>`).join('')}</tbody></table></div>` : '<div class="sub">Belum ada pelanggan yang dikecualikan.</div>';
  const form = isAdmin ? `<form id="kform" style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-top:10px">
      <div class="fld"><label for="knama">NAMA KELOMPOK</label><input id="knama" placeholder="mis. Instansi pemerintah" style="width:240px"></div>
      <div class="fld"><label for="kfile">FILE (KOLOM IDPEL)</label><input type="file" id="kfile" accept=".xlsx,.xlsm,.xls,.csv"></div>
      <button class="btn" type="submit">Unggah daftar</button><span class="sub" id="kmsg" style="margin:0"></span></form>
      <p class="sub" style="margin-top:6px">Semua lembar di file dibaca; baris yang punya kolom IDPEL diambil. Mengunggah dengan nama kelompok yang sama mengganti isinya. Setelah berubah, pola & calon prabayar dan pascabayar dihitung ulang (biarkan halaman terbuka).</p>` : '';
  box.innerHTML = card(`Pengecualian TO · ${num(k.n || 0)} pelanggan`, 'Pelanggan di daftar ini tidak muncul di Calon TO dan Peta Kerja, dan pemeriksaannya tidak dipakai untuk menghitung pola, bobot, dan uji mundur (mis. temuan di wilayah TNI yang nominalnya hasil pengkondisian). Data realisasi (Ringkasan, Analisis Temuan, TS terbayar) tidak berubah.', tbl + form);
  if (!isAdmin) return;
  const msg = box.querySelector('#kmsg');
  const hitung = async (awal) => {
    msg.textContent = `${awal} Menghitung ulang pola & calon prabayar…`;
    try { await hitungPra(ctx); } catch (e) { msg.textContent = `${awal} Hitung ulang prabayar gagal: ${e.message}`; return; }
    msg.textContent = `${awal} Menghitung ulang pola & calon pascabayar…`;
    try { await hitungPaska(ctx); } catch (e) { msg.textContent = `${awal} Hitung ulang pascabayar gagal: ${e.message}`; return; }
    msg.textContent = `${awal} Pola & calon sudah diperbarui.`;
  };
  box.querySelector('#kform').onsubmit = async (e) => {
    e.preventDefault();
    const nama = box.querySelector('#knama').value.trim(), f = box.querySelector('#kfile').files[0];
    if (!nama) { msg.textContent = 'Isi nama kelompok dulu.'; return; }
    if (!f) { msg.textContent = 'Pilih file dulu.'; return; }
    msg.textContent = 'Membaca file…';
    let ids;
    try { ids = await bacaIdpel(f); } catch (er) { msg.textContent = `File tidak bisa dibaca: ${er.message || er}`; return; }
    if (!ids.length) { msg.textContent = 'Tidak ada kolom IDPEL berisi nomor pelanggan di file ini.'; return; }
    const ada = rows.find((r) => r.kelompok === nama);
    if (!window.confirm(`${ada ? `Ganti isi kelompok "${nama}" (${num(ada.n)} IDPEL)` : `Buat kelompok "${nama}"`} dengan ${num(ids.length)} IDPEL dari ${f.name}?`)) { msg.textContent = ''; return; }
    msg.textContent = 'Menyimpan…';
    try {
      const n = await ctx.rpc('f_kecuali_set', { p_kelompok: nama, p_idpel: ids }, { cache: false });
      await hitung(`${num(n)} IDPEL disimpan di "${nama}".`);
      const t = msg.textContent; await kecualiCard(ctx, isAdmin); const m2 = ctx.el.querySelector('#kmsg'); if (m2) m2.textContent = t;
    } catch (er) { msg.textContent = er.message; }
  };
  box.querySelectorAll('[data-khapus]').forEach((b) => { b.onclick = async () => {
    const nama = b.dataset.khapus;
    if (!window.confirm(`Hapus kelompok pengecualian "${nama}"?\nPelanggannya akan kembali bisa muncul di Calon TO setelah dihitung ulang.`)) return;
    try {
      const n = await ctx.rpc('f_kecuali_hapus', { p_kelompok: nama }, { cache: false });
      await hitung(`${num(n)} IDPEL dikeluarkan dari daftar.`);
      const t = msg.textContent; await kecualiCard(ctx, isAdmin); const m2 = ctx.el.querySelector('#kmsg'); if (m2) m2.textContent = t;
    } catch (er) { msg.textContent = er.message; }
  }; });
}

// ambil isi kolom IDPEL dari semua lembar (judul kolom boleh di salah satu dari 10 baris pertama)
async function bacaIdpel(file) {
  if (!window.XLSX) throw new Error('pustaka pembaca Excel belum termuat, muat ulang halaman');
  const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const set = new Set();
  for (const n of wb.SheetNames) {
    const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: false, defval: '' });
    for (let h = 0; h < Math.min(10, rows.length); h++) {
      const c = rows[h].findIndex((v) => String(v).replace(/[^A-Za-z]/g, '').toUpperCase() === 'IDPEL');
      if (c < 0) continue;
      for (const r of rows.slice(h + 1)) { const v = String(r[c] ?? '').trim().replace(/\.0+$/, ''); if (/^\d{6,14}$/.test(v)) set.add(v); }
      break;
    }
  }
  return [...set];
}

function startJob(ctx, file) {
  const job = { id: Math.random().toString(36).slice(2), file, phase: 'antri', done: 0, total: file.size, info: null, err: null, state: 'parsing' };
  jobs.unshift(job);
  let src = file;
  if (/\.xls$/i.test(file.name)) {
    // v1.9a: .xls lama (mis. DLPD Clear Tamper) dibaca dengan SheetJS di halaman, lalu diteruskan sebagai CSV
    if (file.size > 25 * 1024 * 1024) { job.state = 'error'; job.err = 'File .xls lebih dari 25 MB. Buka di Excel lalu simpan sebagai .xlsx atau .csv.'; renderJobs(ctx); return; }
    job.state = 'parsing'; job.phase = 'periksa'; renderJobs(ctx);
    xlsKeCsv(file).then((csv) => { job.src = csv; mulaiWorker(ctx, job); })
      .catch((e) => { job.state = 'error'; job.err = `File .xls tidak bisa dibaca (${e.message || e}). Buka di Excel lalu simpan sebagai .xlsx.`; renderJobs(ctx); });
    return;
  }
  job.src = src;
  mulaiWorker(ctx, job);
}

async function xlsKeCsv(file) {
  if (!window.XLSX) throw new Error('pustaka pembaca Excel belum termuat, muat ulang halaman');
  const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
  let best = null;
  for (const n of wb.SheetNames) {
    const rows = window.XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' });
    if (!best || rows.length > best.length) best = rows;
  }
  if (!best || !best.length) throw new Error('sheet kosong');
  const cell = (v) => { const t = v === null || v === undefined ? '' : String(v); return /[",\r\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const text = best.map((r) => r.map(cell).join(',')).join('\n');
  return new File([text], file.name.replace(/\.xls$/i, '.csv'), { type: 'text/csv' });
}

function mulaiWorker(ctx, job) {
  job.w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  job.w.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'progress') { job.phase = m.phase; job.done = m.done; job.total = m.total; updateJob(job); return; }
    if (m.type === 'parsed') { job.state = 'review'; job.info = m; }
    if (m.type === 'applied') { job.state = 'done'; job.sent = m.sent; job.bytes = m.bytes; job.needPaska = m.needPaska; job.needPra = m.needPra; job.hasil = m.hasil || []; job.w.terminate(); if (job.selesai) job.selesai(); }
    if (m.type === 'error') { job.state = 'error'; job.err = m.message; job.w.terminate(); if (job.selesai) job.selesai(); }
    renderJobs(ctx);
  };
  job.w.onerror = (e) => { job.state = 'error'; job.err = e.message || 'Worker gagal dimuat'; renderJobs(ctx); };
  job.w.postMessage({ cmd: 'parse', file: job.src });
  renderJobs(ctx);
}

const PH = { periksa: 'Memeriksa struktur file', baca: 'Membaca baris', kirim: 'Mengirim ke database', gabung: 'Menggabungkan ke data tahunan', antri: 'Menyiapkan' };

// Jalankan antrean penerapan satu per satu, lalu hitung pola & calon sekali
async function jalankanAntre(ctx) {
  if (antreJalan) return;
  antreJalan = true;
  let perluPaska = false, perluPra = false;
  try {
    while (antre.length) {
      const j = antre.shift();
      if (j.state !== 'queued') continue;
      const { data } = await ctx.sb.auth.getSession(); // token baru tiap file (antrean bisa lama)
      j.state = 'sending'; j.phase = 'kirim'; j.done = 0; j.total = j.info.n; renderJobs(ctx);
      await new Promise((ok) => {
        j.selesai = ok;
        j.w.postMessage({ cmd: 'apply', cfg: { url: ctx.CONFIG.url, apikey: ctx.CONFIG.key, token: data.session.access_token, filename: j.file.name, snapshot: j.snapshot } });
      });
      if (j.state === 'done' && j.needPaska) perluPaska = true;
      if (j.state === 'done' && j.needPra) perluPra = true;
      renderJobs(ctx);
    }
    if (perluPra) {
      praState = 'hitung'; renderJobs(ctx);
      try { await hitungPra(ctx); praState = 'ok'; }
      catch (e) { praState = e.message || String(e); }
    }
    if (perluPaska) {
      paskaState = 'hitung'; renderJobs(ctx);
      try { await hitungPaska(ctx); paskaState = 'ok'; }
      catch (e) { paskaState = e.message || String(e); }
    }
  } finally {
    antreJalan = false;
  }
  try { await ctx.refresh(); } catch (e) { console.warn(e); }
  if (document.getElementById('jobs')) dataPage(ctx);
}
function updateJob(job) {
  const el = document.querySelector(`[data-job="${job.id}"]`);
  if (!el) return;
  const p = job.total ? Math.min(100, (job.done / job.total) * 100) : 0;
  const bar = el.querySelector('.prog i'); if (bar) bar.style.width = p.toFixed(1) + '%';
  const t = el.querySelector('.ptxt'); if (t) t.textContent = `${PH[job.phase] || job.phase} · ${pct(p, 0)}${job.phase === 'kirim' ? ` (${num(job.done)} / ${num(job.total)} baris)` : job.phase === 'gabung' ? ` (bagian ${num(job.done)} / ${num(job.total)}) — jangan tutup halaman` : ''}`;
  const cb = el.querySelector('.cancelbox'); if (cb) cb.style.display = job.phase === 'kirim' ? '' : 'none';
}

function renderJobs(ctx) {
  const box = document.getElementById('jobs');
  if (!box) return;
  box.innerHTML = jobs.slice(0, 8).map((j) => {
    const head = `<div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><div><b>${esc(j.file.name)}</b> <small style="color:var(--muted)">${fmtSize(j.file.size)}</small></div>`;
    if (j.state === 'queued') return `<div class="job" data-job="${j.id}">${head}<span class="chip">Menunggu giliran</span></div><div class="sub" style="margin:0">Diterapkan setelah file sebelumnya selesai.</div><div><button class="btn sm" type="button" data-dismiss>Batalkan</button></div></div>`;
    if (j.state === 'parsing' || j.state === 'sending') {
      return `<div class="job" data-job="${j.id}">${head}<span class="chip info"><span class="spin" style="width:12px;height:12px;border-width:2px;margin:0"></span>${j.state === 'sending' ? 'Mengirim' : 'Membaca'}</span></div><div class="prog"><i></i></div><div class="ptxt sub" style="margin:0">${PH[j.phase] || ''}</div>
        ${j.state === 'sending' ? '<div class="cancelbox"><button class="btn sm" type="button" data-cancel>Batalkan pengiriman</button></div>' : ''}</div>`;
    }
    if (j.state === 'error') return `<div class="job" data-job="${j.id}">${head}<span class="chip crit">Gagal</span></div><div class="err">${esc(j.err)}</div><div><button class="btn sm" type="button" data-dismiss>Tutup</button></div></div>`;
    if (j.state === 'done') {
      const bl = (j.hasil || []).map((x) => (j.info.ds === 'paska_olap' ? `pemakaian ${blthLabel(x.blth)}: <b>${num(x.n)}</b> pelanggan dari OLAP` : `${j.info.ds === 'paska' ? 'pemakaian ' : ''}${blthLabel(x.blth)}: <b>${num(x.n)}</b> pelanggan${x.n_prev ? ` (bulan sebelumnya ${num(x.n_prev)}${x.n_baru !== null && x.n_baru !== undefined ? `; ${num(x.n_baru)} baru, ${num(x.n_hilang)} tidak ada lagi` : ''})` : ''}${x.n_prev && (x.n - x.n_prev) / x.n_prev < -0.05 ? ' <span class="chip warn">turun &gt;5%, periksa kelengkapan file</span>' : ''}`)).join('<br>');
      const pk = !j.needPaska ? '' : paskaState === 'hitung' ? '<br><span class="spin" style="width:11px;height:11px;border-width:2px;margin:0 4px -1px 0;display:inline-block"></span>Menghitung ulang pola & calon pascabayar…'
        : paskaState === 'ok' ? '<br>Pola & calon pascabayar sudah diperbarui.' : antreJalan ? '<br>Pola & calon pascabayar dihitung setelah antrean selesai.'
        : paskaState ? `<br><span class="err">Pola & calon pascabayar belum terhitung (${esc(paskaState)}). Buka halaman Pascabayar lalu klik "Hitung ulang".</span>` : '';
      const pr = !j.needPra ? '' : praState === 'hitung' ? '<br><span class="spin" style="width:11px;height:11px;border-width:2px;margin:0 4px -1px 0;display:inline-block"></span>Menghitung ulang pola & calon prabayar…'
        : praState === 'ok' ? '<br>Pola & calon prabayar sudah diperbarui.' : antreJalan ? '<br>Pola & calon prabayar dihitung setelah antrean selesai.'
        : praState ? `<br><span class="err">Pola & calon prabayar belum terhitung (${esc(praState)}). Buka Prabayar › Pola temuan lalu klik "Hitung ulang".</span>` : '';
      return `<div class="job" data-job="${j.id}">${head}<span class="chip good">${icon(IC.check, 13)}Tersimpan</span></div><div class="sub" style="margin:0">${num(j.sent)} baris ${esc(DATASETS[j.info.ds].label)} tersimpan${j.bytes ? ` (data terkirim ${fmtSize(j.bytes)})` : ''}.${bl ? `<br>${bl}` : ''}${pr}${pk}</div><div><button class="btn sm" type="button" data-dismiss>Tutup</button></div></div>`;
    }
    if (j.state === 'cancelled') return `<div class="job" data-job="${j.id}">${head}<span class="chip">Dibatalkan</span></div><div><button class="btn sm" type="button" data-dismiss>Tutup</button></div></div>`;
    // review
    const m = j.info, st = m.stats, def = DATASETS[m.ds];
    const statusRows = Object.entries(st.status || {}).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([k, v]) => `${esc(k)} <b class="mono">${num(v)}</b>`).join(' · ');
    const rows = [
      ['Jenis data terdeteksi', `<b>${esc(def.label)}</b>${st.sheet ? ` · sheet "${esc(st.sheet)}"` : ''}`],
      ['Periode', esc(m.ds === 'paska' || m.ds === 'paska_olap' || m.ds === 'pra' || m.ds === 'ct' ? m.periode.split(', ').map((b) => blthLabel(+b)).join(', ') : m.periode.replace(/\d{4}-\d{2}-\d{2}/g, (x) => tglPendek(x))) + (m.ds === 'paska' || m.ds === 'paska_olap' ? ' (bulan pemakaian = rekening − 1)' : '')],
      ['Baris dibaca', num(st.rowsSeen) + (st.extra?.trx ? ` transaksi → <b>${num(m.n)}</b> pelanggan setelah diringkas` : '')],
      ['Baris yang akan disimpan', `<b>${num(m.n)}</b>`],
      ['Duplikat di dalam file', st.dup ? `${num(st.dup)} (yang terakhir dipakai)` : '0'],
      ['Baris dilewati (kunci kosong)', num(st.skipped)],
      ['Kolom sensitif', st.sensitive?.length ? `<span class="chip warn">${esc(st.sensitive.join(', '))}</span> dibuang, tidak dikirim` : 'Tidak ada'],
      ['Cara simpan', m.ds === 'paska_olap'
        ? `Disimpan sebagai <b>pemakaian ${Object.keys(st.blth).map((b) => blthLabel(+b)).join(', ')}</b> (file rekening ${Object.keys(st.blth).map((b) => blthLabel(+b % 100 === 12 ? (Math.floor(+b / 100) + 1) * 100 + 1 : +b + 1)).join(', ')}). OLAP menjadi sumber kWh, jam nyala, tarif, daya, dan DLPD untuk pelanggan di file ini (menimpa kWh DPM); kode baca DPM tetap. Isian OLAP bulan yang sama dari unggahan sebelumnya diganti.`
        : def.mode === 'bulanan' ? `${m.ds === 'paska' ? `Disimpan sebagai <b>pemakaian ${Object.keys(st.blth).map((b) => blthLabel(+b)).join(', ')}</b> (BLTH rekening + 1). Kode baca bulan itu <b>diganti</b> oleh isi file ini; kWh DPM hanya dipakai bila bulan itu belum ada OLAP-nya.` : `Bulan ${Object.keys(st.blth).map((b) => blthLabel(+b)).join(', ')} di database <b>diganti</b> seluruhnya oleh isi file ini.`} Bila pengiriman gagal di tengah jalan, data lama tidak berubah.`
        : def.mode === 'replace-month' ? `Data bulan yang sama di database <b>diganti</b> (${Object.keys(st.blth).map((b) => blthLabel(+b)).join(', ')})` : 'Ditambahkan; baris dengan kunci sama <b>diperbarui</b>'],
      ...(m.ds === 'pemeriksaan' ? [['Koordinat terbaca', `${num(st.extra.koord || 0)} dari ${num(m.n)} pemeriksaan (${pct(((st.extra.koord || 0) / Math.max(1, m.n)) * 100, 1)})${(st.extra.koord || 0) < m.n * 0.5 ? ' <span class="chip warn">sebagian besar tanpa koordinat — titik tidak tampil di peta</span>' : ''}`]] : []),
      ...(m.ds === 'dil' ? [['Koordinat terbaca', `${num(st.extra.koord || 0)} dari ${num(m.n)} pelanggan (${pct(((st.extra.koord || 0) / Math.max(1, m.n)) * 100, 1)})`],
        ['Nama bermasking (*)', st.extra.masking ? `${num(st.extra.masking)} pelanggan. Nama & alamat lama di database yang tidak bermasking <b>dipertahankan</b>.` : 'Tidak ada']] : []),
      ...(m.ds === 'ct' ? [['Jumlah CT', `${num(st.extra.ct || 0)} kali CT dari ${num(m.n)} pelanggan`]] : []),
      ['Rincian', statusRows || '–'],
    ];
    const kurang = st.warn || [];
    const lost = st.csvLines && st.csvRecords < st.csvLines * 0.98 ? st.csvLines - st.csvRecords : 0;
    const warnKol = kurang.length ? `<div class="note warn"><b>Kolom tidak ditemukan:</b> ${esc(kurang.join(', '))}. Data tetap bisa diterapkan, tetapi isian tersebut akan kosong untuk file ini. Bila nama kolom di file berubah, kabari pengelola dashboard.${m.ds === 'pemeriksaan' && kurang.includes('Jenis layanan') ? ' Jenis layanan akan diisi otomatis dari DIL.' : ''}</div>` : '';
    const warnHtml = warnKol + (lost ? `<div class="note warn"><b>Peringatan:</b> file CSV berisi ${num(st.csvLines)} baris teks, tetapi hanya ${num(st.csvRecords)} baris data yang terbaca. Kemungkinan ada tanda kutip (") yang tidak berpasangan di sumbernya. Sebaiknya gunakan file .xlsx untuk data ini.</div>` : '');
    const snapDef = st.extra?.rekap && /^20\d{4}$/.test(st.extra.rekap) ? `DIL ${blthLabel(+st.extra.rekap)}` : j.file.name.replace(/\.[^.]+$/, '');
    const snap = m.ds === 'dil' ? `<div class="fld"><label for="snap-${j.id}">LABEL SNAPSHOT DIL</label><input id="snap-${j.id}" value="${esc(snapDef)}"></div>` : '';
    return `<div class="job" data-job="${j.id}">${head}<span class="chip info">Periksa sebelum diterapkan</span></div>
      <div class="tbox"><table class="tbl"><tbody>${rows.map(([a, b]) => `<tr><td style="color:var(--muted);width:240px">${a}</td><td class="wrap">${b}</td></tr>`).join('')}</tbody></table></div>
      ${warnHtml}${snap}<div style="display:flex;gap:10px;justify-content:flex-end"><button class="btn" type="button" data-dismiss>Batalkan</button><button class="btn pri" type="button" data-apply>Terapkan data</button></div></div>`;
  }).join('');
  box.querySelectorAll('[data-job]').forEach((el) => {
    const j = jobs.find((x) => x.id === el.dataset.job);
    updateJob(j);
    const ap = el.querySelector('[data-apply]');
    if (ap) ap.onclick = () => {
      const snapEl = el.querySelector(`#snap-${j.id}`);
      j.snapshot = snapEl ? snapEl.value : null;
      j.state = 'queued'; antre.push(j); paskaState = null; renderJobs(ctx);
      jalankanAntre(ctx);
    };
    const ds = el.querySelector('[data-dismiss]');
    if (ds) ds.onclick = () => { try { j.w && j.w.terminate(); } catch (e) { /* abaikan */ } if (j.state === 'queued') j.state = 'cancelled'; jobs.splice(jobs.indexOf(j), 1); renderJobs(ctx); };
    const cc = el.querySelector('[data-cancel]');
    if (cc) cc.onclick = () => { j.w.postMessage({ cmd: 'cancel' }); };
  });
}

async function users(ctx) {
  const box = document.getElementById('users');
  const { data, error } = await ctx.sb.from('app_user').select('*').order('created_at');
  if (error) { box.innerHTML = `<div class="note warn">${esc(error.message)}</div>`; return; }
  box.innerHTML = card('Pengguna dashboard (khusus admin)', 'Langkah menambah pengguna: (1) undang emailnya di Supabase › Authentication › Users › Invite user, lalu (2) daftarkan email yang sama di sini beserta perannya.',
    `<form id="uf" style="display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end">
      <div class="fld"><label for="ue">EMAIL</label><input id="ue" type="email" required></div><div class="fld"><label for="un">NAMA</label><input id="un"></div>
      <div class="fld"><label for="ur">PERAN</label><select id="ur"><option value="viewer">viewer (lihat saja)</option><option value="uploader">uploader (lihat + unggah)</option><option value="admin">admin</option></select></div>
      <button class="btn pri" type="submit">Simpan pengguna</button><span class="err" id="uerr"></span></form>` +
    table([{ h: 'Email', k: 'email' }, { h: 'Nama', k: 'nama', f: (v) => esc(v || '-') }, { h: 'Peran', k: 'role', f: (v) => `<span class="chip ${v === 'admin' ? 'crit' : v === 'uploader' ? 'info' : ''}">${esc(v)}</span>` },
      { h: '', k: 'email', f: (v) => (v === ctx.me.email ? '<small style="color:var(--muted)">Anda</small>' : `<button class="btn sm" type="button" data-del="${esc(v)}">Hapus</button>`) }], data));
  box.querySelector('#uf').onsubmit = async (e) => {
    e.preventDefault();
    const row = { email: box.querySelector('#ue').value.trim().toLowerCase(), nama: box.querySelector('#un').value.trim() || null, role: box.querySelector('#ur').value };
    const { error: er } = await ctx.sb.from('app_user').upsert(row);
    if (er) box.querySelector('#uerr').textContent = er.message; else users(ctx);
  };
  box.querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => {
    if (!window.confirm(`Hapus akses ${b.dataset.del}?`)) return;
    const { error: er } = await ctx.sb.from('app_user').delete().eq('email', b.dataset.del);
    if (er) window.alert(er.message); else users(ctx);
  });
}
