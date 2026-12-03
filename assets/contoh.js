// "Jadikan contoh pola TO" (v1.10b) — dipakai tab Calon TO prabayar dan pascabayar.
// Satu kasus temuan dijadikan contoh: dicari pelanggan aktif yang cirinya sama (f_contoh_cari),
// pola bisa disimpan untuk tim (f_pola_to_simpan) dan dipakai sebagai ceklis di Calon TO (kunci 'pola').
import { esc, num, pct, card, empty, tglPendek, rp, golChip, title, exportXlsx } from './ui.js';

const LAY = {
  paska: {
    nama: 'pascabayar', data: 'DPM',
    ciri: [['kw', 'Pemakaian kWh'], ['jn', 'Jam nyala'], ['kd', 'Kode baca DPM'], ['bentuk', 'Bentuk pemakaian 6 bulan'],
      ['dy', 'Daya sama'], ['th', 'Tahun meter'], ['gardu', 'Gardu sama']],
    bl: { stabil: 'stabil', naik: 'naik ≥20%', t20: 'turun 20–50%', t50: 'turun ≥50%', nol1: 'kWh nol 1 bulan', nol2: 'kWh nol ≥2 bulan',
      lt20: '< 20 jam', '20-40': '20–40 jam', '40-400': '40–400 jam', '400-500': '400–500 jam', '500-720': '500–720 jam', ge720: '≥ 720 jam',
      normal: 'normal', meter: 'masalah meter', tagih: 'lebih/kurang tagih', kosong: 'rumah kosong', rbm: 'tidak sesuai RBM', ganti: 'ganti kWh meter', huruf: 'kode huruf (format baru)',
      K: 'K · MCB perlu diperiksa', A: 'A · kWh meter macet', B: 'B · kWh meter mundur', C: 'C · kWh meter tidak ada', H: 'H · kWh meter buram/pecah', J: 'J · segel tidak ada',
      N: 'N · kWh lebih tagih', F: 'F · rumah kosong', D: 'D · tidak sesuai RBM', M: 'M · kWh kurang tagih', E: 'E · rumah tutup', 1: '1 · kWh meter tinggi', I: 'I · meter di dalam bangunan',
      L: 'L · tarif tidak sesuai', 7: '7 · stan dari pelanggan', 3: '3 · anjing galak', W: 'W · bencana', U: 'U · pemadaman', 2: '2 · ganti kWh meter', lain: 'kode lain',
      le2012: '≤ 2012', '2013-2018': '2013–2018', ge2019: '≥ 2019' },
  },
  pra: {
    nama: 'prabayar', data: 'OLAP',
    ciri: [['tok', 'Pembelian token'], ['ct', 'Clear Tamper 3 bulan'], ['jn', 'Jam nyala'], ['bentuk', 'Bentuk pembelian 6 bulan'],
      ['dy', 'Daya sama'], ['th', 'Tahun meter'], ['gardu', 'Gardu sama']],
    bl: { '0': 'tidak ada CT', '1': 'CT 1 kali', '2-3': 'CT 2–3 kali', '4+': 'CT ≥4 kali', stabil: 'stabil / naik', t20: 'turun 20–50%', t50: 'turun ≥50%',
      nol1: 'tidak beli 1 bulan', nol2: 'tidak beli ≥2 bulan', olap0: 'tidak pernah ada di OLAP', lt20: '< 20 jam', '20-40': '20–40 jam', '40-80': '40–80 jam', gt80: '> 80 jam',
      le2012: '≤ 2012', '2013-2018': '2013–2018', ge2019: '≥ 2019' },
  },
};
const TAK = ['na', 'cek', 'dpm0'];
const S = { pra: null, paska: null };

// Buka mode contoh. ref = {id_p2tl} atau {idpel, tgl}; pola = pola tersimpan yang dibuka (opsional)
export function setContoh(lay, ref, pola = null) {
  S[lay] = { ref, pola, ciri: pola ? pola.ciri : null, min: pola ? pola.min_mirip : null, belum: pola ? pola.belum : 6, pesan: '' };
}
export const contohAktif = (lay) => !!S[lay];
export const tutupContoh = (lay) => { S[lay] = null; };

// jumlah ciri minimal yang harus cocok: server menghitung mirip = round(100 × cocok / jumlah ciri)
const perlu = (min, k) => { for (let m = 1; m <= k; m++) if (Math.round(100 * m / k) >= min) return m; return k; };
const nilaiL = (lay, k, v) => (v === null || v === undefined ? '–' : k === 'dy' ? `${num(v)} VA` : k === 'gardu' ? v : LAY[lay].bl[v] || v);

// Batang kecil 6 bulan (kWh/token). Nol = garis abu, kosong = tidak ada data.
function bar6(seri, h = 30, gelap = false) {
  const v = (seri || []).slice(0, 6);
  while (v.length < 6) v.unshift(null);
  const mx = Math.max(1, ...v.filter((x) => x !== null && x > 0)) * 1.08;
  const w = 6 * 14;
  const g = v.map((x, i) => {
    if (x === null) return `<rect x="${i * 14 + 1}" y="${h - 8}" width="11" height="6" fill="none" stroke="#C9D3E0" stroke-dasharray="2 2"/>`;
    if (x <= 0) return `<rect x="${i * 14 + 1}" y="${h - 3}" width="11" height="2" fill="#B7BDC7"/>`;
    const bh = Math.max(2, (x / mx) * (h - 2));
    return `<rect x="${i * 14 + 1}" y="${h - 1 - bh}" width="11" height="${bh}" rx="1.5" fill="${gelap || i >= 3 ? '#185FA5' : '#85B7EB'}"/>`;
  }).join('');
  const tip = v.map((x) => (x === null ? '–' : num(x))).join(' · ');
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="6 bulan: ${esc(tip)}" data-tip="${esc('6 bulan: ' + tip + ' kWh')}">${g}</svg>`;
}

function param(lay, extra = {}) {
  const s = S[lay];
  const p = { layanan: lay, ...s.ref, belum: s.belum || null, limit: 50, ...extra };
  if (s.ciri) p.ciri = s.ciri;
  if (s.min) p.min = s.min;
  return p;
}

// Tampilan mode contoh di dalam tab Calon TO. kembali() menutup mode contoh.
export async function contohTab(ctx, box, lay, opt) {
  const { bukaProfil, kembali, pakaiPola } = opt;
  const s = S[lay];
  if (!s) return;
  const L = LAY[lay];
  const ada = box.querySelector('#cxw');
  // Satu pencarian saja yang berjalan: perubahan selama pencarian berjalan digabung menjadi satu pencarian berikutnya
  // (pencarian beruntun membuat server kena batas waktu 30 detik).
  if (s.jalan) { s.antre = true; return; }
  if (!ada) box.innerHTML = '<div class="loading"><span class="spin"></span>Mencari pelanggan yang cirinya sama…</div>';
  else {
    const k = box.querySelector('#cxkanan'); k.style.opacity = '.45'; k.setAttribute('aria-busy', 'true');
    const st = box.querySelector('#cxstat'); if (st) st.innerHTML = '<span class="spin" style="width:11px;height:11px;border-width:2px;display:inline-block;margin:0 5px -1px 0"></span>Memuat hasil…';
  }
  let d, gagal = null;
  s.jalan = true;
  try { d = await ctx.rpc('f_contoh_cari', { p: param(lay) }, { cache: false }); }
  catch (e) { gagal = e; }
  finally { s.jalan = false; }
  if (!ctx.alive() || S[lay] !== s) return;
  if (s.antre) { s.antre = false; return contohTab(ctx, box, lay, opt); }
  if (gagal) {
    const pasang = /f_contoh_cari|function/i.test(gagal.message) && !/timeout|Server sedang/i.test(gagal.message);
    const pesan = pasang ? 'Fitur contoh pola TO belum terpasang di database. Admin perlu menjalankan <b>supabase/update-v1.10b.sql</b> di Supabase SQL Editor.'
      : /timeout/i.test(gagal.message) ? 'Pencarian terlalu lama dan dihentikan server (biasanya karena server sedang sibuk). Tunggu sebentar lalu klik "Coba lagi".'
      : esc(gagal.message);
    const coba = pasang ? '' : ' <button class="btn sm" type="button" data-cxcoba>Coba lagi</button>';
    if (ada && box.querySelector('#cxw')) {
      const k = box.querySelector('#cxkanan'); k.style.opacity = ''; k.removeAttribute('aria-busy');
      const st = box.querySelector('#cxstat'); if (st) st.textContent = '';
      k.querySelector('#cxgalat')?.remove();
      k.insertAdjacentHTML('afterbegin', `<div class="note warn" id="cxgalat">${pesan}${coba}</div>`);
    } else {
      box.innerHTML = `<div class="kaktif" style="margin-bottom:12px"><span>Mode contoh pola TO</span><button type="button" class="pklink" id="cxbalik">← Kembali ke daftar calon</button></div><div class="note warn">${pesan}${coba}</div>`;
      box.querySelector('#cxbalik').onclick = () => { tutupContoh(lay); kembali(); };
    }
    box.querySelectorAll('[data-cxcoba]').forEach((b) => { b.onclick = () => contohTab(ctx, box, lay, opt); });
    return;
  }
  s.ciri = d.ciri; s.min = d.min; s.belum = d.belum;
  const k = d.contoh;
  const kk = d.ciri.length;
  const nCocok = perlu(d.min, kk);
  const pilih = [];
  for (let m = kk; m >= 1; m--) {
    const mn = Math.round(100 * m / kk);
    const n = (d.hist || []).filter(([v]) => v >= mn).reduce((a, [, c]) => a + c, 0);
    pilih.push(`<option value="${mn}" ${mn === d.min ? 'selected' : ''}>${m === kk ? `semua ${kk} ciri` : `${m} dari ${kk} ciri`} — ${num(n)} pelanggan</option>`);
  }
  const ciriRows = L.ciri.map(([key, lab]) => {
    const v = k.nilai[key];
    const bisa = key === 'bentuk' ? (k.seri || []).filter((x) => x !== null).length >= 4 : v !== undefined && v !== null && !TAK.includes(v);
    const on = d.ciri.includes(key);
    const nil = key === 'bentuk' ? (bisa ? 'mirip ≥70%' : 'data kurang dari 4 bulan') : bisa ? nilaiL(lay, key, v) : 'tidak ada data';
    const bob = (k.bobot || {})[key];
    return `<label class="ccek"${bisa ? '' : ' style="color:var(--muted);cursor:default"'}><input type="checkbox" data-cx="${key}" ${on ? 'checked' : ''} ${bisa ? '' : 'disabled'}>
      <span>${esc(lab)}: <b>${esc(nil)}</b>${bob ? ` <small class="chip crit" style="padding:1px 6px" title="Tanda TO menurut data pemeriksaan (bobot skor)">tanda TO</small>` : ''}</span></label>`;
  }).join('');
  const u = d.uji || {};
  const base = u.base_n ? u.base_t / u.base_n : 0;
  const ujiTxt = u.n ? `${num(u.n)} pemeriksaan mirip → ${num(u.t)} temuan (${pct(u.t / u.n * 100, 1)}${base ? `, ${num(u.t / u.n / base, 1)}× rata-rata` : ''})` : 'belum ada pemeriksaan terdahulu yang mirip';
  const seriL = lay === 'paska' ? 'kWh DPM' : 'Token OLAP';
  const pol = s.pola;
  const rows = d.rows.map((r, i) => `<tr class="click" data-i="${i}">
      <td class="r"><span class="chip ${r.mirip >= 100 ? 'crit' : r.mirip >= 67 ? 'warn' : ''}" style="font-family:var(--mono)">${num(r.mirip)}%</span><br><small style="color:var(--muted)">${num(r.cocok.length)}/${num(kk)} ciri</small></td>
      <td class="wraps"><span class="mono">${esc(r.idpel)}</span><br><small style="color:var(--muted)">${esc(r.nama || '–')} · ${esc(r.tarif || '')} ${num(r.daya)} VA · ${esc(r.gardu || '–')}</small></td>
      <td class="wraps">${L.ciri.filter(([c]) => d.ciri.includes(c)).map(([c, l]) => `<span class="chip ${r.cocok.includes(c) ? 'info' : ''}" style="${r.cocok.includes(c) ? '' : 'text-decoration:line-through;opacity:.6'}">${esc(l.replace(' sama', '').replace(' 6 bulan', '').replace(' 3 bulan', ''))}</span>`).join(' ')}</td>
      <td>${bar6(r.seri, 26)}</td>
      <td class="r">${num(r.skor)}</td>
      <td>${r.periksa_tgl ? `${tglPendek(r.periksa_tgl)}<br><small style="color:var(--muted)">${esc(r.periksa_gol || '')}</small>` : '<span style="color:var(--muted)">Belum pernah</span>'}</td>
      <td><span class="pklink">Profil →</span>${r.lat && r.lon ? `<br><a href="https://www.google.com/maps?q=${r.lat},${r.lon}" target="_blank" rel="noopener" data-maps>Peta ↗</a>` : ''}</td></tr>`).join('');

  const kiri = `<aside class="card cpanel" style="gap:10px">
    <div><p class="sub" style="margin:0">CONTOH POLA DARI KASUS</p>
      <h2 style="margin:2px 0 0"><span class="mono">${esc(k.idpel)}</span> ${golChip(k.gol)}</h2>
      <p class="sub" style="margin:2px 0 0">Diperiksa ${tglPendek(k.tgl)}${k.nama ? ' · ' + esc(k.nama) : ''}<br>${esc([k.tarif, k.daya ? num(k.daya) + ' VA' : '', k.gardu].filter(Boolean).join(' · '))}${k.rupiah_ts ? ` · TS ${rp(k.rupiah_ts)}` : ''}</p></div>
    <div style="display:flex;align-items:flex-end;gap:10px">${bar6(k.seri, 46, false)}<small class="sub" style="margin:0">${seriL} 6 bulan sebelum P2TL${k.jam !== null && k.jam !== undefined ? `<br>jam nyala ${num(k.jam)}` : ''}</small></div>
    <div><h2 style="font-size:14px;margin:4px 0">Yang dicocokkan</h2><div style="display:flex;flex-direction:column">${ciriRows}</div></div>
    <label class="ccek"><input type="checkbox" id="cxbel" ${s.belum ? 'checked' : ''}><span>Syarat: belum diperiksa<input type="number" id="cxbn" value="${esc(s.belum || 6)}" min="1" max="36" step="1" aria-label="Jumlah bulan">bulan</span></label>
    <div class="fld"><label for="cxmin">MINIMAL COCOK</label><select id="cxmin" style="width:100%">${pilih.join('')}</select></div>
    <div id="cxstat" class="sub" style="margin:0;min-height:16px" role="status"></div>
    <div style="border-top:1px solid var(--line);padding-top:10px;display:flex;flex-direction:column;gap:6px">
      ${pol ? `<div class="sub" style="margin:0">Dibuka dari pola tersimpan <b>${esc(pol.nama)}</b> (${esc(pol.oleh || '')}, ${tglPendek(pol.dibuat)}).</div>` : ''}
      <label for="cxnama" class="sub" style="margin:0;font-weight:700">SIMPAN SEBAGAI POLA TO TIM</label>
      <input id="cxnama" maxlength="80" style="height:36px;border:1px solid #D5D9E0;border-radius:8px;padding:0 10px;font:inherit;font-size:13px;width:100%" placeholder="${lay === 'paska' ? 'Jam nyala ≥720 + kode K' : 'Tidak beli 2 bulan + CT berulang'}" value="${esc(s.nama || '')}">
      <button class="btn pri sm" type="button" id="cxsimpan">Simpan sebagai pola TO</button>
      <div id="cxpesan" class="sub" style="margin:0" role="status">${s.pesan || ''}</div>
      <p class="sub" style="margin:0">Pola tersimpan bisa dipakai semua anggota tim sebagai ceklis di Calon TO. Daftar pelanggan mirip saat ini ikut direkam, supaya terlihat berapa yang kemudian diperiksa dan menjadi temuan. Hanya pembuat pola dan admin yang bisa menghapusnya.</p>
    </div>
  </aside>`;
  const kanan = `<div id="cxkanan" style="display:flex;flex-direction:column;gap:14px;min-width:0">
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <span class="chip info" style="font-size:12.5px;padding:5px 10px;white-space:normal">${num(d.n)} pelanggan ${L.nama} aktif cocok ${nCocok === kk ? `semua ${kk}` : `≥${nCocok} dari ${kk}`} ciri</span>
      <span class="chip" style="font-size:12.5px;padding:5px 10px;white-space:normal;line-height:1.4" data-tip="${esc('Aturan yang sama diterapkan ke semua pemeriksaan ' + L.nama + ' yang sudah terjadi (kondisi sebelum diperiksa). Pelanggan contoh sendiri tidak dihitung.')}">Uji mundur: ${esc(ujiTxt)}</span>
    </div>
    <div class="note">Ciri pelanggan dihitung dari kondisi terkini (${esc(L.data)} 6 bulan terakhir), ciri contoh dari kondisi 6 bulan sebelum diperiksa. Persentase = bagian ciri yang dicentang yang cocok. Bentuk pemakaian dianggap cocok bila naik-turunnya mirip ≥70%, tanpa melihat besar kWh; uji 2 Des menunjukkan bentuk hanya membantu bila contohnya punya bulan nol.</div>
    ${card(`${num(Math.min(d.n, 50))} teratas dari ${num(d.n)} pelanggan`, 'Diurutkan menurut persentase cocok, lalu skor Calon TO. Unduh Excel untuk daftar yang lebih panjang (maks. 2.000). Klik baris untuk membuka profil.',
    (d.rows.length ? `<div class="tbox" style="--maxh:640px"><table class="tbl"><thead><tr><th class="r">Cocok</th><th>Pelanggan</th><th>Ciri cocok</th><th>${esc(seriL)}<br><small style="font-weight:500">6 bulan terakhir</small></th><th class="r">Skor</th><th>Periksa<br>terakhir</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
      : empty('Tidak ada pelanggan aktif yang cocok. Kurangi ciri yang dicentang atau turunkan minimal cocok.'))
      + '<div style="display:flex;justify-content:flex-end"><button class="btn sm" type="button" id="cxdl">Unduh Excel</button></div>', 'id="cxdaftar"')}
  </div>`;
  box.innerHTML = `<div id="cxw"><div class="kaktif" style="margin-bottom:12px"><span>Mode contoh pola TO ${L.nama}${pol ? ` · pola <b>${esc(pol.nama)}</b>` : ''} — mencari pelanggan yang cirinya sama dengan kasus ${esc(k.idpel)}</span><button type="button" class="pklink" id="cxbalik">← Kembali ke daftar calon</button></div>
    <div class="cgrid">${kiri}${kanan}</div></div>`;

  // ---- interaksi
  const ulang = () => contohTab(ctx, box, lay, opt);
  box.querySelector('#cxbalik').onclick = () => { tutupContoh(lay); kembali(); };
  box.querySelectorAll('[data-cx]').forEach((c) => {
    c.onchange = () => {
      const pil = [...box.querySelectorAll('[data-cx]:checked')].map((x) => x.dataset.cx);
      if (!pil.length) { c.checked = true; box.querySelector('#cxpesan').innerHTML = '<span class="err">Minimal satu ciri harus dicentang.</span>'; return; }
      const lama = perlu(s.min, s.ciri.length);
      s.ciri = pil; s.min = Math.round(100 * Math.min(lama, pil.length) / pil.length) || 100; s.pesan = ''; ulang();
    };
  });
  const bel = box.querySelector('#cxbel'), bn = box.querySelector('#cxbn');
  const setBel = () => { const v = Math.round(+bn.value); s.belum = bel.checked && v >= 1 ? Math.min(36, v) : null; s.pesan = ''; ulang(); };
  bel.onchange = setBel;
  bn.onclick = (e) => { e.preventDefault(); e.stopPropagation(); bn.focus(); };
  bn.onchange = () => { bel.checked = true; setBel(); };
  box.querySelector('#cxmin').onchange = (e) => { s.min = +e.target.value; s.pesan = ''; ulang(); };
  const nama = box.querySelector('#cxnama');
  nama.oninput = () => { s.nama = nama.value; box.querySelector('#cxpesan').textContent = ''; };
  box.querySelector('#cxsimpan').onclick = async (e) => {
    const bt = e.currentTarget, ps = box.querySelector('#cxpesan');
    const v = nama.value.trim();
    if (!v) { ps.innerHTML = '<span class="err">Beri nama pola dulu.</span>'; nama.focus(); return; }
    bt.disabled = true; bt.textContent = 'Menyimpan…';
    try {
      const r = await ctx.rpc('f_pola_to_simpan', { p: { ...param(lay), nama: v } }, { cache: false });
      s.nama = ''; nama.value = '';
      ps.innerHTML = `<span style="color:var(--good);font-weight:700">Tersimpan.</span> ${num(r.n_anggota)} pelanggan direkam. <button type="button" class="pklink" id="cxpakai">Pakai sebagai ceklis di daftar calon →</button>`;
      s.pesan = ps.innerHTML;
      const pk = box.querySelector('#cxpakai');
      if (pk) pk.onclick = () => { tutupContoh(lay); pakaiPola(r.id); };
    } catch (er) { ps.innerHTML = `<span class="err">${esc(er.message)}</span>`; }
    bt.disabled = false; bt.textContent = 'Simpan sebagai pola TO';
  };
  box.querySelectorAll('#cxdaftar tr.click').forEach((tr) => { tr.onclick = (e) => { if (e.target.closest('[data-maps]')) return; bukaProfil(d.rows[+tr.dataset.i].idpel); }; });
  const dl = box.querySelector('#cxdl');
  dl.onclick = async () => {
    dl.disabled = true; dl.textContent = 'Menyiapkan…';
    try {
      const r = await ctx.rpc('f_contoh_cari', { p: param(lay, { limit: 2000 }) }, { cache: false });
      const nm = Object.fromEntries(L.ciri);
      exportXlsx(`contoh-pola-to-${L.nama}-${k.idpel}-${new Date().toISOString().slice(0, 10)}.xlsx`, [['Pelanggan mirip', r.rows.map((x) => ({
        'Cocok (%)': x.mirip, 'Ciri cocok': x.cocok.map((c) => nm[c]).join(', '), IDPEL: x.idpel, Nama: x.nama, Alamat: x.alamat, Tarif: x.tarif, Daya: x.daya, Gardu: x.gardu,
        Kelurahan: title(x.kelurahan || ''), Kecamatan: title(x.kecamatan || ''), 'Skor Calon TO': x.skor, [`${seriL} 6 bulan`]: (x.seri || []).map((v) => (v === null ? '–' : v)).join(' · '),
        'Periksa terakhir': x.periksa_tgl, 'Hasil terakhir': x.periksa_gol, Lat: x.lat, Lon: x.lon }))],
      ['Contoh', [{ IDPEL: k.idpel, Nama: k.nama, Diperiksa: k.tgl, Golongan: k.gol, ...Object.fromEntries(r.ciri.map((c) => [nm[c], c === 'bentuk' ? 'mirip ≥70%' : nilaiL(lay, c, k.nilai[c])])),
        'Minimal cocok (%)': r.min, 'Belum diperiksa (bulan)': r.belum || '', 'Uji mundur': ujiTxt }]]]);
      dl.textContent = r.n > r.rows.length ? `Terunduh ${num(r.rows.length)} teratas` : 'Unduh Excel';
    } catch (e) { dl.textContent = 'Gagal: ' + e.message; }
    dl.disabled = false;
  };
}

// ---------- Pola TO tim (di tab Calon TO) ----------
export async function ambilPolaTim(ctx, lay) {
  try { return await ctx.rpc('f_pola_to_daftar', { p_layanan: lay }, { cache: false }); }
  catch (e) { return null; } // v1.10b belum terpasang: kartu tidak ditampilkan
}

export function polaTimCard(lay, list, aktif) {
  if (!list) return '';
  const L = LAY[lay];
  const nm = Object.fromEntries(L.ciri);
  const rows = list.map((t) => {
    const uji = t.uji_n ? `uji mundur ${num(t.uji_t)}/${num(t.uji_n)} (${pct(t.uji_t / t.uji_n * 100, 0)})` : 'uji mundur –';
    const ciri = t.ciri.map((c) => `${nm[c] || c}${c === 'bentuk' ? '' : ': ' + nilaiL(lay, c, (t.nilai || {})[c])}`).join(' · ');
    return `<tr>
      <td class="wraps"><label class="ccek" style="border:0;padding:0"><input type="checkbox" data-pt="${t.id}" ${aktif === t.id ? 'checked' : ''}><span>Mirip pola <b>“${esc(t.nama)}”</b><br><small style="color:var(--muted)">${esc(ciri)}${t.ciri.length > 1 && t.min_mirip < 100 ? ` · cocok ≥${num(perlu(t.min_mirip, t.ciri.length))} dari ${num(t.ciri.length)} ciri` : ''}${t.belum ? ` · belum diperiksa ${num(t.belum)} bln` : ''}</small></span></label></td>
      <td class="wraps"><small>contoh <span class="mono">${esc(t.idpel)}</span> ${esc(t.gol || '')}<br>${esc(t.oleh || '')} · ${tglPendek(t.dibuat)}</small></td>
      <td class="wraps"><small><b>${num(t.n_anggota)}</b> pelanggan saat disimpan<br>sejak itu <b>${num(t.diperiksa)}</b> diperiksa → <b style="color:${t.temuan ? 'var(--crit)' : 'inherit'}">${num(t.temuan)}</b> temuan · ${esc(uji)}</small></td>
      <td style="text-align:right;white-space:nowrap"><button class="btn sm" type="button" data-pb="${t.id}">Buka</button>${t.bisa_hapus ? ` <button class="btn sm" type="button" data-ph="${t.id}" title="Hapus pola" aria-label="Hapus pola ${esc(t.nama)}">Hapus</button>` : ''}</td></tr>`;
  }).join('');
  return card('Pola TO tim', `Pola yang disimpan dari tombol "Jadikan contoh" pada kasus temuan (tab Pola temuan atau Profil pelanggan). Centang satu pola untuk memakainya sebagai ceklis: hanya pelanggan yang direkam saat pola disimpan yang lolos.`,
    list.length ? `<div class="tbox"><table class="tbl"><tbody>${rows}</tbody></table></div>` : empty('Belum ada pola tersimpan. Buka kartu kasus temuan di tab Pola temuan, lalu klik "Jadikan contoh".'), 'id="cpola"');
}

// handler: { pilih(id|null), buka(pola), hapus(id) }
export function ikatPolaTim(box, list, h) {
  const el = box.querySelector('#cpola'); if (!el || !list) return;
  el.querySelectorAll('[data-pt]').forEach((c) => { c.onchange = () => h.pilih(c.checked ? +c.dataset.pt : null); });
  el.querySelectorAll('[data-pb]').forEach((b) => { b.onclick = () => h.buka(list.find((t) => t.id === +b.dataset.pb)); });
  el.querySelectorAll('[data-ph]').forEach((b) => {
    b.onclick = async () => {
      const t = list.find((x) => x.id === +b.dataset.ph);
      if (!window.confirm(`Hapus pola "${t.nama}"? Daftar pelanggan yang direkam ikut terhapus.`)) return;
      b.disabled = true; b.textContent = 'Menghapus…';
      try { await h.hapus(t.id); } catch (e) { b.textContent = 'Gagal'; b.title = e.message; }
    };
  });
}
