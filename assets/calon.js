// Tab "Calon TO prabayar" halaman Prabayar (v1.9c).
// Data dari f_calon_pra (tabel calon_pra) dan f_calon_pra_bobot (bobot + uji mundur).
import { esc, num, pct, kpi, card, grid, empty, tglPendek, blthLabel, title, exportXlsx } from './ui.js';
import { P, hitungPra } from './bersama.js';
import { contohAktif, contohTab, setContoh, ambilPolaTim, polaTimCard, ikatPolaTim } from './contoh.js';

const CEK = [
  ['ct_min', 'CT ≥ {v} kali dalam 3 bulan', 2, 1, 20],
  ['vcc', 'CT lewat VCC'],
  ['ct12_min', 'CT ≥ {v} kali dalam 12 bulan', 2, 1, 50],
  ['ct_turun', 'Pembelian turun ≥ {v}% setelah CT terakhir', 20, 10, 100],
  ['turun_min', 'Token turun ≥ {v}%', 50, 10, 100],
  ['nol_min', 'Tidak beli ≥ {v} bulan (3 bln terakhir)', 1, 1, 3],
  ['olap0', 'Tidak pernah ada di OLAP'],
  ['jn_max', 'Jam nyala < {v} jam', 40, 5, 200],
  ['th_max', 'Meter tahun ≤ {v}', 2012, 1990, 2030],
  ['belum_bulan', 'Belum diperiksa {v} bulan terakhir', 6, 1, 36],
];
const DIML = { ct: 'Clear Tamper', vcc: 'CT lewat VCC', tok: 'Pembelian pulsa', jn: 'Jam nyala', th: 'Tahun meter' };
const BL = { '0': 'tidak ada CT', '1': 'CT 1 kali', '2-3': 'CT 2–3 kali', '4+': 'CT ≥4 kali', ya: 'ada CT lewat VCC', stabil: 'stabil / naik', t20: 'turun 20–50%', t50: 'turun ≥50%',
  nol1: 'tidak beli 1 bulan', nol2: 'tidak beli ≥2 bulan', olap0: 'tidak pernah ada di OLAP', lt20: '< 20 jam', '20-40': '20–40 jam', '40-80': '40–80 jam', gt80: '> 80 jam',
  le2012: '≤ 2012', '2013-2018': '2013–2018', ge2019: '≥ 2019', na: 'data belum ada' };
const PER = 50;

const simpan = (k, v) => { try { localStorage.setItem('p2tl_calon_' + k, JSON.stringify(v)); } catch (e) { /* abaikan */ } };
const baca = (k, d) => { try { const v = localStorage.getItem('p2tl_calon_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } };
const st = { cek: baca('cek', {}), hanya: baca('hanya', false), pola: baca('pola', null), urut: baca('urut', ''), kec: '', gardu: '', kat: '', q: '', hal: 0, dari: '' };
const URUT = [['', 'Skor tertinggi'], ['ct', 'CT terbanyak (12 bulan)'], ['ct_turun', 'Penurunan pembelian setelah CT']];
const BLNS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

// Dipanggil dari tab Statistik tanda: terapkan ceklis yang sesuai dengan kelompok tanda
export function setCalonCek(cek, label = '') {
  st.cek = Object.fromEntries(Object.entries(cek).map(([k, v]) => [k, v === true ? { on: true } : { on: true, v: Number(v) }]));
  st.hanya = true; st.hal = 0; st.dari = label;
  simpan('cek', st.cek); simpan('hanya', st.hanya);
}

function param(extra = {}) {
  const p = {};
  for (const [k, , def] of CEK) { const c = st.cek[k]; if (c && c.on) p[k] = def === undefined ? true : Number(c.v ?? def); }
  if (st.hanya) p.hanya_lolos = true;
  if (st.pola) p.pola = st.pola;
  if (st.kec) p.kec = st.kec;
  if (st.gardu) p.gardu = st.gardu;
  if (st.kat) p.kategori = st.kat;
  if (st.q) p.q = st.q;
  if (st.urut) p.urut = st.urut;
  return { ...p, limit: PER, offset: st.hal * PER, ...extra };
}
// Data daftar + bobot; disimpan sementara di browser (kunci = parameter), jadi kembali ke tab ini instan
export function muatCalon(ctx) {
  const p = param();
  const pb = { ...p }; delete pb.limit; delete pb.offset; delete pb.belum_bulan; delete pb.hanya_lolos; delete pb.kec; delete pb.gardu; delete pb.kategori; delete pb.q; delete pb.pola; delete pb.urut;
  return Promise.all([ctx.rpc('f_calon_pra', { p }), ctx.rpc('f_calon_pra_bobot', { p: pb })]);
}
const cekAktif = () => !!st.pola || CEK.some(([k]) => st.cek[k] && st.cek[k].on);

export async function calonTab(ctx, box, bukaProfil) {
  if (contohAktif('pra')) {
    await contohTab(ctx, box, 'pra', { bukaProfil, kembali: () => calonTab(ctx, box, bukaProfil),
      pakaiPola: (id) => { st.pola = id; st.hanya = true; st.hal = 0; simpan('pola', st.pola); simpan('hanya', st.hanya); calonTab(ctx, box, bukaProfil); } });
    return;
  }
  box.innerHTML = '<div class="loading"><span class="spin"></span>Memuat calon TO…</div>';
  let d, b, pl;
  try { [[d, b], pl] = await Promise.all([muatCalon(ctx), ambilPolaTim(ctx, 'pra')]); }
  catch (e) {
    box.innerHTML = /f_calon_pra/.test(e.message) ? '<div class="note warn">Fungsi Calon TO prabayar belum terpasang di database. Admin perlu menjalankan <b>supabase/update-v1.9c.sql</b> di Supabase SQL Editor.</div>' : `<div class="note warn">${esc(e.message)}</div>`;
    return;
  }
  if (!ctx.alive()) return;
  if (!d.n_all) { box.innerHTML = '<div class="note">Belum ada pelanggan prabayar yang dinilai. Pastikan DIL dan OLAP prabayar sudah diunggah, lalu klik "Hitung ulang" di tab Pola temuan.</div>'; return; }
  const dari = st.dari ? `<div class="kaktif" style="margin-bottom:12px"><span>Dibuka dari Statistik tanda: <b>${esc(st.dari)}</b> — ceklis yang sesuai sudah diterapkan, hanya yang lolos ditampilkan.</span><button type="button" class="pklink" id="cdari">Tutup</button></div>` : '';
  if (pl && st.pola && !pl.some((t) => t.id === st.pola)) { st.pola = null; simpan('pola', null); return calonTab(ctx, box, bukaProfil); }
  box.innerHTML = dari + '<div id="kecnote"></div>' + `<div class="cgrid">${panel(ctx, d, b)}<div style="display:flex;flex-direction:column;gap:14px;min-width:0">${ringkas(d, b)}${polaTimCard('pra', pl, st.pola)}${saring(ctx)}${daftar(d)}</div></div>`;
  ctx.rpc('f_kecuali_to', {}).then((k) => { const el = box.querySelector('#kecnote'); if (el && k && k.n) el.innerHTML = `<div class="note" style="margin-bottom:12px">${num(k.n)} pelanggan dikecualikan dari Calon TO (${(k.kelompok || []).map((x) => esc(x.kelompok)).join(', ')}). Daftarnya dikelola admin di <a href="#/data">Kelola Data</a>.</div>`; }).catch(() => {});
  ikat(ctx, box, d, bukaProfil);
  ikatPolaTim(box, pl, {
    pilih: (id) => { st.pola = id; if (id) st.hanya = true; st.hal = 0; st.dari = ''; simpan('pola', st.pola); simpan('hanya', st.hanya); calonTab(ctx, box, bukaProfil); },
    buka: (t) => { setContoh('pra', { id_p2tl: t.id_p2tl }, t); calonTab(ctx, box, bukaProfil).then(() => window.scrollTo(0, 0)); },
    hapus: async (id) => { await ctx.rpc('f_pola_to_hapus', { p_id: id }, { cache: false }); if (st.pola === id) { st.pola = null; simpan('pola', null); } calonTab(ctx, box, bukaProfil); },
  });
}

function jendela(d) {
  const i = d.info || {};
  const mundur = (b, n) => { let x = b; for (let k = 0; k < n; k++) x = x % 100 === 1 ? x - 89 : x - 1; return x; };
  const tok = i.a ? `${blthLabel(mundur(i.a, 2))} – ${blthLabel(i.a)} dibanding ${blthLabel(mundur(i.a, 5))} – ${blthLabel(mundur(i.a, 3))}` : '–';
  const ct = i.c ? `${blthLabel(mundur(i.c, 2))} – ${blthLabel(i.c)}` : 'belum ada';
  // bulan OLAP di jendela yang jumlah pelanggannya jauh di bawah bulan lain → kemungkinan file tidak lengkap
  const ol = (d.olap || []).map(([bl, n]) => ({ bl, n }));
  const med = ol.length ? ol.map((x) => x.n).sort((a, z) => a - z)[Math.floor(ol.length / 2)] : 0;
  const win = i.a ? [0, 1, 2, 3, 4, 5].map((k) => mundur(i.a, k)) : [];
  const kurang = ol.filter((x) => win.includes(x.bl) && med && x.n < med * 0.9);
  return `<div class="note">Kondisi terkini setiap pelanggan prabayar AKTIF di DIL. Token: ${esc(tok)}. Clear Tamper: ${esc(ct)}. Dihitung ulang otomatis setelah unggah${i.dibuat ? `, terakhir ${tglPendek(i.dibuat)}` : ''}.</div>`
    + (kurang.length ? `<div class="note warn"><b>Periksa kelengkapan OLAP:</b> ${kurang.map((x) => `${blthLabel(x.bl)} hanya ${num(x.n)} pelanggan`).join(', ')} (bulan lain ±${num(med)}). Pelanggan yang tidak ada di file bulan itu terhitung "tidak beli", sehingga skor bisa naik semu. Unggah ulang file OLAP bulan tersebut.</div>` : '');
}

function panel(ctx, d, b) {
  const rows = CEK.map(([k, lab, def, mn, mx]) => {
    const c = st.cek[k] || {};
    const inp = def === undefined ? '' : `<input type="number" data-cv="${k}" value="${esc(c.v ?? def)}" min="${mn}" max="${mx}" step="1" aria-label="Ambang ${esc(lab.replace('{v}', ''))}">`;
    const parts = lab.split('{v}');
    return `<label class="ccek"><input type="checkbox" data-ck="${k}" ${c.on ? 'checked' : ''}><span>${esc(parts[0])}${inp}${esc(parts[1] || '')}</span></label>`;
  }).join('');
  const bb = (b.bobot || []).filter((x) => x.bobot > 0).sort((x, y) => y.bobot - x.bobot);
  const nol = (b.bobot || []).filter((x) => x.bobot === 0 && x.b !== 'na' && x.dim !== 'th' && (x.lift === null || +x.lift <= 1 || x.t < 10)).filter((x) => ['1', '2-3', '4+', 'ya', 't50', 'nol1'].includes(x.b));
  const bobot = bb.length ? `<div class="cbob">${bb.map((x) => `<span data-tip="${esc(`${DIML[x.dim]}: ${BL[x.b] || x.b} — ${num(x.t)} temuan dari ${num(x.n)} pemeriksaan, ${num(+x.lift, 1)}× rata-rata`)}">${esc(DIML[x.dim])}: ${esc(BL[x.b] || x.b)}</span><b>${num(x.bobot)}</b>`).join('')}</div>`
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
      <p class="sub">Dari tab Pola temuan: ${num(b.pola_t)} temuan dari ${num(b.pola_n)} pemeriksaan prabayar. Bobot = kelipatan hit rate × 10, dibatasi 5–35; tanda dengan kurang dari 10 temuan atau tidak di atas rata-rata diberi 0. Skor = jumlah bobot, maksimal 100.</p>
      ${bobot}
      ${nol.length ? `<p class="sub" style="margin-top:6px">Bobot 0 karena belum terbukti: ${esc(nol.map((x) => `${DIML[x.dim]} ${BL[x.b] || x.b} (${num(x.t)}/${num(x.n)})`).join(', '))}.</p>` : ''}</div>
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
    kpi('Prabayar aktif dinilai', num(d.n_all), d.n !== d.n_all ? `${num(d.n)} sesuai saringan` : 'Seluruh pelanggan prabayar AKTIF'),
    kpi('Lolos ceklis', d.cek ? num(d.lolos) : '–', d.cek ? `${pct(d.n ? d.lolos / d.n * 100 : 0, 2)} dari pelanggan tersaring` : 'Belum ada aturan dicentang'),
    kpi('Skor Tinggi / Sedang', `${num(d.tinggi)} / ${num(d.sedang)}`, 'Tinggi ≥60 · Sedang 35–59'),
    kpi('Uji mundur skor Tinggi', ti && ti.n ? pct(ti.t / ti.n * 100, 2) : '–', ti && ti.n ? `${num(ti.t)}/${num(ti.n)} pemeriksaan · rata-rata ${pct(base, 2)}` : 'Belum ada pemeriksaan berskor Tinggi'),
  ].join(''), 170)
  + card('Uji mundur pada pemeriksaan yang sudah terjadi', 'Bobot diterapkan ke kondisi pelanggan 3 bulan sebelum setiap pemeriksaan prabayar yang sudah terjadi. Karena bobot juga dihitung dari data yang sama, angka ini cenderung terlalu bagus; ukuran sebenarnya adalah hit rate calon yang diperiksa setelah daftar ini dipakai.',
    `<div class="tbox"><table class="tbl"><thead><tr><th>Kelompok skor</th><th class="r">Diperiksa</th><th class="r">Temuan</th><th class="r">Hit rate</th><th class="r">× rata-rata</th></tr></thead><tbody>
      ${uj.map((x) => `<tr><td>${esc(x.band)}</td><td class="r">${num(x.n)}</td><td class="r">${num(x.t)}</td><td class="r">${x.n ? pct(x.t / x.n * 100, 2) : '–'}</td><td class="r">${x.n && base ? num(x.t / x.n * 100 / base, 1) + '×' : '–'}</td></tr>`).join('')}
      ${uc ? `<tr style="font-weight:700"><td>Lolos ceklis saat ini</td><td class="r">${num(uc.n)}</td><td class="r">${num(uc.t)}</td><td class="r">${uc.n ? pct(uc.t / uc.n * 100, 2) : '–'}</td><td class="r">${uc.n && base ? num(uc.t / uc.n * 100 / base, 1) + '×' : '–'}</td></tr>` : ''}
    </tbody></table></div>`);
}

function saring(ctx) {
  const kec = (ctx.meta.kecamatan || []).map((k) => `<option ${st.kec === k ? 'selected' : ''}>${esc(k)}</option>`).join('');
  return `<form class="filters" id="csf" style="align-items:flex-end">
    <div class="fld"><label for="ckec">KECAMATAN</label><select id="ckec"><option value="">Semua kecamatan</option>${kec}</select></div>
    <div class="fld"><label for="cgar">GARDU</label><input id="cgar" value="${esc(st.gardu)}" placeholder="JT123" style="min-width:110px;width:120px"></div>
    <div class="fld"><label for="ckat">SKOR</label><select id="ckat"><option value="">Semua skor</option><option value="tinggi" ${st.kat === 'tinggi' ? 'selected' : ''}>Tinggi (≥60)</option><option value="sedang" ${st.kat === 'sedang' ? 'selected' : ''}>Sedang (35–59)</option><option value="ada" ${st.kat === 'ada' ? 'selected' : ''}>Skor &gt; 0</option></select></div>
    <div class="fld"><label for="curut">URUTKAN</label><select id="curut">${URUT.map(([v, t]) => `<option value="${v}" ${st.urut === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
    <div class="fld" style="flex:1 1 160px"><label for="cq">CARI IDPEL / NAMA</label><input id="cq" value="${esc(st.q)}" style="width:100%"></div>
    <button class="btn pri" type="submit">Terapkan</button><button class="btn" type="button" id="cdl">Unduh Excel</button></form>`;
}

export function tanda(r) {
  const t = [];
  if (r.ct_n >= 2) t.push([r.ct_n >= 4 ? 'crit' : 'warn', `CT ${r.ct_n}×`]);
  else if (r.ct_n === 1) t.push(['', 'CT 1×']);
  if (r.vcc) t.push(['crit', 'VCC']);
  const tr = r.w0 > 0 && r.w1 !== null ? (r.w1 - r.w0) / r.w0 * 100 : null;
  if (r.tok_b === 'olap0') t.push(['crit', 'Tidak ada di OLAP']);
  else if (r.tok_b === 'nol2') t.push(['crit', 'Tidak beli ≥2 bln']);
  else if (r.tok_b === 'nol1') t.push(['warn', 'Tidak beli 1 bln']);
  else if (r.tok_b === 't50') t.push(['crit', `Token ${num(tr)}%`]);
  else if (r.tok_b === 't20') t.push(['warn', `Token ${num(tr)}%`]);
  if (r.jn !== null && r.jn < 40) t.push([r.jn < 20 ? 'crit' : 'warn', `Jam nyala ${num(r.jn)}`]);
  if (r.th && r.th <= 2012) t.push(['warn', `Meter ${r.th}`]);
  return t.length ? t.map(([c, x]) => `<span class="chip ${c}">${esc(x)}</span>`).join(' ') : '<span style="color:var(--muted)">–</span>';
}

// v1.11: ringkasan Clear Tamper 12 bulan (pantauan, belum menambah skor)
function ctSel(r) {
  if (!r.ct_12bln) return '<span style="color:var(--muted)">–</span>';
  const t = r.ct_turun, b = r.ct_akhir;
  const tok = r.tok_sebelum !== null && r.tok_sesudah !== null && r.tok_sebelum !== undefined
    ? `<br><small>token ${num(r.tok_sebelum)} → ${num(r.tok_sesudah)}${t !== null && t !== undefined ? ` <b style="color:${t >= 50 ? '#B42318' : t >= 20 ? '#8A5A00' : 'inherit'}">(${t > 0 ? '−' : '+'}${num(Math.abs(t))}%)</b>` : ''}</small>` : '<br><small style="color:var(--muted)">token belum cukup data</small>';
  return `<span class="chip ${r.ct_12bln >= 4 ? 'crit' : r.ct_12bln >= 2 ? 'warn' : ''}">CT ${num(r.ct_12bln)}×</span>${b ? ` <small style="color:var(--muted)">terakhir ${BLNS[(b % 100) - 1]} ${String(Math.floor(b / 100)).slice(2)}</small>` : ''}${tok}`;
}
function daftar(d) {
  const awal = st.hal * PER;
  const now = Date.now();
  const rows = d.rows.map((r, i) => {
    const umur = r.periksa_tgl ? (now - new Date(r.periksa_tgl).getTime()) / 864e5 : null;
    const per = r.periksa_tgl ? `<span style="${umur < 92 ? 'color:#8A5A00;font-weight:700' : ''}">${tglPendek(r.periksa_tgl)}</span><br><small style="color:var(--muted)">${esc(r.periksa_gol || '')}</small>` : '<span style="color:var(--muted)">Belum pernah</span>';
    const sk = r.skor >= 60 ? 'crit' : r.skor >= 35 ? 'warn' : '';
    return `<tr class="click" data-i="${i}">${d.cek ? `<td style="text-align:center">${r.lolos ? '<span class="clolos" title="Lolos ceklis">✓</span>' : ''}</td>` : ''}
      <td class="r"><span class="chip ${sk}" style="font-family:var(--mono)">${num(r.skor)}</span></td>
      <td class="wraps"><span class="mono">${esc(r.idpel)}</span><br><small style="color:var(--muted)">${esc(r.nama || '–')} · ${esc(r.tarif || '')} ${num(r.daya)} VA · ${esc(r.gardu || '–')}</small></td>
      <td class="wraps">${tanda(r)}</td>
      <td class="wraps" style="min-width:130px">${ctSel(r)}</td>
      <td class="r">${r.w0 === null ? '–' : num(r.w0)} → ${r.w1 === null ? '–' : num(r.w1)}</td>
      <td>${per}</td>
      <td><span class="pklink">Profil →</span>${r.lat && r.lon ? `<br><a href="https://www.google.com/maps?q=${r.lat},${r.lon}" target="_blank" rel="noopener" data-maps>Peta ↗</a>` : ''}</td></tr>`;
  }).join('');
  const hal = Math.ceil(d.total / PER);
  const nav = hal > 1 ? `<div style="display:flex;gap:8px;align-items:center;justify-content:flex-end"><button class="btn sm" type="button" data-hal="-1" ${st.hal ? '' : 'disabled'}>‹ Sebelumnya</button><span class="sub" style="margin:0">Halaman ${num(st.hal + 1)} dari ${num(hal)}</span><button class="btn sm" type="button" data-hal="1" ${st.hal + 1 < hal ? '' : 'disabled'}>Berikutnya ›</button></div>` : '';
  return card(`${num(d.total)} calon TO prabayar`, `${d.cek ? (st.hanya ? 'Hanya pelanggan yang lolos ceklis, ' : 'Yang lolos ceklis (✓) di atas, ') : ''}diurutkan menurut ${esc((URUT.find((x) => x[0] === st.urut) || URUT[0])[1].toLowerCase())}${st.urut ? ', lalu skor' : ''}. Menampilkan ${num(d.total ? awal + 1 : 0)}–${num(awal + d.rows.length)}. Tanggal pemeriksaan berwarna = diperiksa kurang dari 3 bulan lalu. Klik baris untuk membuka profil.`,
    (d.rows.length ? `<div class="tbox" style="--maxh:760px"><table class="tbl"><thead><tr>${d.cek ? '<th>Ceklis</th>' : ''}<th class="r">Skor</th><th>Pelanggan</th><th>Tanda</th><th title="Clear Tamper 12 bulan terakhir dan rata-rata token 3 bulan sebelum → sesudah CT terakhir (pantauan, belum menambah skor)">CT 12 bln</th><th class="r" title="Rata-rata token per bulan: 3 bulan sebelumnya → 3 bulan OLAP terakhir">Token kWh<br><small style="font-weight:500">sebelum → kini</small></th><th>Periksa<br>terakhir</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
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
      const v = inp && inp.value !== '' && Number.isFinite(+inp.value) ? +inp.value : (st.cek[k] || {}).v;
      cek[k] = { on: c.checked, ...(v !== undefined ? { v } : {}) };
    });
    return { cek, hanya: box.querySelector('#chanya').checked };
  };
  const sama = () => { const d = draf(); return JSON.stringify(d.cek) === JSON.stringify(Object.fromEntries(CEK.map(([k]) => [k, { on: !!(st.cek[k] || {}).on, ...((st.cek[k] || {}).v !== undefined ? { v: st.cek[k].v } : {}) }]))) && d.hanya === !!st.hanya; };
  const tanda = () => { const u = !sama(); box.querySelector('#cubah').style.display = u ? '' : 'none'; box.querySelector('#cterap').classList.toggle('pulse', u); };
  box.querySelectorAll('[data-ck], #chanya').forEach((c) => { c.onchange = tanda; });
  box.querySelectorAll('[data-cv]').forEach((c) => {
    c.onclick = (e) => { e.preventDefault(); e.stopPropagation(); c.focus(); };
    c.oninput = () => { const cb = box.querySelector(`[data-ck="${c.dataset.cv}"]`); if (cb && !cb.checked) cb.checked = true; tanda(); };
    c.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); box.querySelector('#cterap').click(); } };
  });
  box.querySelector('#cterap').onclick = () => { const d = draf(); st.cek = d.cek; st.hanya = d.hanya && cekAktif(); st.dari = ''; ulang(); };
  box.querySelector('#ckosong').onclick = () => { st.cek = Object.fromEntries(Object.entries(st.cek).map(([k, c]) => [k, { ...c, on: false }])); st.hanya = false; st.pola = null; simpan('pola', null); ulang(); };
  const f = box.querySelector('#csf');
  f.onsubmit = (e) => { e.preventDefault(); st.kec = f.querySelector('#ckec').value; st.gardu = f.querySelector('#cgar').value.trim(); st.kat = f.querySelector('#ckat').value; st.q = f.querySelector('#cq').value.trim(); ulang(); };
  f.querySelector('#ckec').onchange = () => f.requestSubmit(); f.querySelector('#ckat').onchange = () => f.requestSubmit();
  f.querySelector('#curut').onchange = () => { st.urut = f.querySelector('#curut').value; simpan('urut', st.urut); f.requestSubmit(); };
  box.querySelectorAll('[data-hal]').forEach((b) => { b.onclick = () => { st.hal = Math.max(0, st.hal + Number(b.dataset.hal)); calonTab(ctx, box, bukaProfil).then(() => box.querySelector('#cdaftar')?.scrollIntoView({ block: 'start' })); }; });
  box.querySelectorAll('#cdaftar tr.click').forEach((tr) => { tr.onclick = (e) => { if (e.target.closest('[data-maps]')) return; bukaProfil(d.rows[+tr.dataset.i].idpel); }; });
  const dl = box.querySelector('#cdl');
  dl.onclick = async () => {
    dl.disabled = true; dl.textContent = 'Menyiapkan…';
    try {
      const r = await ctx.rpc('f_calon_pra', { p: param({ limit: 5000, offset: 0 }) }, { cache: false });
      exportXlsx(`calon-to-prabayar-${new Date().toISOString().slice(0, 10)}.xlsx`, [['Calon TO prabayar', r.rows.map((x) => ({
        ...(r.cek ? { 'Lolos ceklis': x.lolos ? 'Ya' : '' } : {}), Skor: x.skor, IDPEL: x.idpel, Nama: x.nama, Alamat: x.alamat, Tarif: x.tarif, Daya: x.daya, Gardu: x.gardu,
        Kelurahan: title(x.kelurahan || ''), Kecamatan: title(x.kecamatan || ''), 'CT 3 bln': x.ct_n, 'Bulan ber-CT (12 bln)': x.ct12, 'Jumlah CT 12 bln': x.ct_12bln, 'Bulan CT terakhir': x.ct_akhir ? blthLabel(x.ct_akhir) : '',
        'Token sebelum CT (kWh/bln)': x.tok_sebelum, 'Token sesudah CT (kWh/bln)': x.tok_sesudah, 'Turun setelah CT (%)': x.ct_turun, VCC: x.vcc ? 'Ya' : '',
        'Token sebelum (kWh)': x.w0, 'Token 3 bln terakhir (kWh)': x.w1, 'Bulan tidak beli': x.nol, 'Kelompok token': BL[x.tok_b], 'Jam nyala': x.jn, 'Merk meter': x.merk, 'Tahun meter': x.th,
        'Periksa terakhir': x.periksa_tgl, 'Hasil terakhir': x.periksa_gol, Lat: x.lat, Lon: x.lon }))]]);
      dl.textContent = r.total > r.rows.length ? `Terunduh ${num(r.rows.length)} teratas` : 'Unduh Excel';
    } catch (e) { dl.textContent = 'Gagal: ' + e.message; }
    dl.disabled = false;
  };
  const hit = box.querySelector('#chit');
  if (hit) hit.onclick = async () => { hit.disabled = true; try { await hitungPra(ctx, (t) => { hit.textContent = t; }); await ctx.refresh(); P.gen++; calonTab(ctx, box, bukaProfil); } catch (e) { hit.textContent = 'Gagal: ' + e.message; } };
}
