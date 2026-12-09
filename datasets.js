// Definisi 5 dataset: deteksi dari judul kolom, pemetaan ke kolom database, validasi.
const norm = (s) => String(s ?? '').trim().toUpperCase().replace(/\s+/g, ' ');

export const DATASETS = {
  pemeriksaan: { label: 'Data Pemeriksaan P2TL', table: 'pemeriksaan', key: 'id_p2tl', batch: 800, mode: 'upsert' },
  // v1.8a: DPM & OLAP dikirim ke tabel penampung, lalu digabung ke tabel per tahun oleh f_simpan_bulan
  paska: { label: 'DPM Baca Paskabayar', table: 'stg_paska', key: null, batch: 5000, mode: 'bulanan', cols: ['job', 'idpel', 'blth', 'tarif', 'daya', 'kwh', 'jn', 'kd'] },
  // v1.11a: OLAP pascabayar (THBLREK) = pelengkap DPM; isian DPM tidak ditimpa (lihat f_simpan_bulan)
  paska_olap: { label: 'OLAP Pascabayar', table: 'stg_paska', key: null, batch: 5000, mode: 'bulanan', cols: ['job', 'idpel', 'blth', 'tarif', 'daya', 'kwh', 'jn', 'kd', 'dl', 'gm'] },
  pra: { label: 'OLAP Prabayar', table: 'stg_pra', key: null, batch: 5000, mode: 'bulanan', cols: ['job', 'idpel', 'blth', 'daya', 'kwh'] },
  dil: { label: 'Data Induk Langganan (DIL)', table: 'dil_masuk', key: 'idpel', batch: 2500, mode: 'upsert' },
  ts: { label: 'Laporan TS Terbayar', table: 'ts_bayar', key: null, batch: 1000, mode: 'replace-month' },
  // v1.9a: DLPD Clear Tamper bulanan (satu baris per IDPEL per bulan); bulan yang sama diganti saat unggah ulang
  ct: { label: 'Clear Tamper (DLPD CT)', table: 'clear_tamper', key: 'idpel,blth', batch: 2000, mode: 'replace-month' },
};

export const SENSITIVE = ['NIK_PELANGGAN', 'MSISDN_PELANGGAN', 'NIK', 'NO HP', 'NOHP', 'MSISDN', 'NO_HP', 'TELEPON', 'NO TELP'];

export function detect(header) {
  const h = new Set(header.map(norm));
  if (h.has('ID_P2TL') && h.has('UPDATE_STATUS')) return 'pemeriksaan';
  if (h.has('PEMKWH') && h.has('JAMNYALA') && h.has('BLTH')) return 'paska';
  if (h.has('PEMKWH') && h.has('JAMNYALA') && h.has('THBLREK')) return 'paska_olap';
  if (h.has('PEMKWH') && (h.has('TGLBAYAR') || h.has('KDSWITCHING') || h.has('RPPTL'))) return 'pra';
  if (h.has('IDPEL') && (h.has('KET KDPEMBMETER') || h.has('STATUS DIL') || h.has('KET_KDPEMBMETER') || h.has('STATUS_DIL'))) return 'dil';
  if (h.has('NO AGENDA') && h.has('TOTAL P2TL')) return 'ts';
  // rekap CT format baru memakai judul camelCase (jmlCt, userPetugasCt, ...)
  if (h.has('IDPEL') && (h.has('JML_CT') || h.has('JMLCT'))) return 'ct';
  return null;
}

export const REQUIRED = {
  pemeriksaan: ['ID_P2TL', 'IDPEL', 'UPDATE_STATUS', 'WAKTU_PERIKSA', 'RUPIAH_TS', 'KWH_TS', 'REGU', 'NAMA_PETUGAS'],
  paska: ['IDPEL', 'BLTH', 'PEMKWH', 'JAMNYALA'],
  paska_olap: ['IDPEL', 'THBLREK', 'PEMKWH', 'JAMNYALA'],
  pra: ['IDPEL', 'BULAN', 'PEMKWH'],
  dil: ['IDPEL', 'TARIF', 'DAYA', 'STATUS DIL', 'NAMA GARDU', 'KOORDINAT X', 'KOORDINAT Y'],
  ts: ['NO AGENDA', 'IDPEL', 'GOLONGAN', 'TOTAL P2TL', 'TGL REGISTER'],
  ct: ['THBL', 'IDPEL', 'JML_CT'],
};

// v1.9a: kolom penting yang tidak wajib, tetapi bila tidak ada isinya kosong di dashboard.
// Setiap entri: [nama tampilan, ...nama kolom yang diterima (nama lama dan baru)]
export const PENTING = {
  pemeriksaan: [
    ['Jenis layanan', 'JENISLAYANAN', 'JENIS_LAYANAN'], ['No agenda', 'NO_AGENDA', 'NOAGENDA'], ['TS AP2T', 'TS_AP2T', 'TS_AP2T_ID'],
    ['Tanggal SPH', 'TANGGAL_SPH', 'PENETAPAN_TANGGAL_SPH'],
    ['Koordinat', 'LATITUDE', 'LOKASI_LAT_PTG'], ['Gardu', 'GARDU'], ['Pemutusan', 'PEMUTUSAN'], ['Merk meter', 'MERK_METER'],
  ],
  ct: [['Merk meter', 'MEREK_METER'], ['Petugas CT', 'USER_PETUGAS_CT'], ['Beli token terakhir', 'BELI_TOKEN_AKHIR']],
};

// ---------- konversi nilai ----------
const pad = (n) => String(n).padStart(2, '0');
function excelSerialToParts(v) {
  const ms = Math.round((v - 25569) * 86400000);
  const d = new Date(ms);
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate(), d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds()];
}
export function toTimestamp(v) {
  if (v === undefined || v === null || v === '' || v === '-') return null;
  if (typeof v === 'number') {
    if (v < 1000 || v > 80000) return null;
    const p = excelSerialToParts(v);
    return `${p[0]}-${pad(p[1])}-${pad(p[2])} ${pad(p[3])}:${pad(p[4])}:${pad(p[5])}`;
  }
  if (v instanceof Date) return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())} ${pad(v.getHours())}:${pad(v.getMinutes())}:${pad(v.getSeconds())}`;
  const s = String(v).trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])} ${pad(m[4] || 0)}:${pad(m[5] || 0)}:${pad(m[6] || 0)}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])} ${pad(m[4] || 0)}:${pad(m[5] || 0)}:${pad(m[6] || 0)}`;
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]} 00:00:00`;
  return null;
}
export const toDate = (v) => { const t = toTimestamp(v); return t ? t.slice(0, 10) : null; };
export function toNum(v) {
  if (v === undefined || v === null || v === '' || v === '-') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  let s = String(v).trim().replace(/\s/g, '');
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d+,\d+$/.test(s)) s = s.replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
export const toInt = (v) => { const n = toNum(v); return n === null ? null : Math.round(n); };
export function toText(v) {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === '' ? null : s;
}
export function toIdpel(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'number') return String(Math.round(v));
  const s = String(v).trim();
  if (/^\d+\.0+$/.test(s)) return s.split('.')[0];
  if (/^\d(\.\d+)?e\+\d+$/i.test(s)) return String(Math.round(Number(s)));
  return s;
}
// Koordinat: menerima angka biasa (-6.2495), koma desimal (-6,2495), atau angka tanpa titik desimal
// seperti di DIL baru (-62495022222 → -6.2495022222; 1068333722222 → 106.8333722222).
function toCoord(v, lo, hi, intDigits) {
  const n = toNum(v);
  if (n === null) return null;
  if (n >= lo && n <= hi) return n;
  const digits = String(v).trim().replace(/^[-+]/, '').replace(/[.,\s]/g, '');
  if (!/^\d+$/.test(digits) || digits.length <= intDigits) return null;
  const neg = /^\s*-/.test(String(v)) || n < 0;
  const x = Number(digits.slice(0, intDigits) + '.' + digits.slice(intDigits)) * (neg ? -1 : 1);
  return x >= lo && x <= hi ? x : null;
}
const toLat = (v) => toCoord(v, -11, 6, 1);
const toLon = (v) => toCoord(v, 94, 142, 3);
// bulan rekening → bulan pemakaian (satu bulan sebelumnya)
export function blthMundur(b) { if (!b) return b; const y = Math.floor(b / 100), m = b % 100; return m === 1 ? (y - 1) * 100 + 12 : b - 1; }
function toBlth(v) {
  const n = toInt(v);
  if (n && n > 199000 && n < 210000) return n;
  const d = toDate(v);
  return d ? Number(d.slice(0, 4) + d.slice(5, 7)) : null;
}

export function golOf(status) {
  const s = String(status || '');
  const m = /Temuan\s*-\s*([A-Z]\d)/i.exec(s);
  return m ? m[1].toUpperCase() : 'Sesuai';
}

// ---------- pemetaan baris ----------
export function makeMapper(ds, header) {
  const idx = {};
  header.forEach((h, i) => { const k = norm(h); if (k && idx[k] === undefined) idx[k] = i; });
  // nama kolom boleh memakai spasi atau garis bawah (DIL baru: STATUS_DIL, KOORDINAT_X, ...)
  // ... atau tanpa pemisah sama sekali (rekap CT format baru: jmlCt = JML_CT, userPetugasCt = USER_PETUGAS_CT)
  const rapat = {};
  header.forEach((h, i) => { const k = norm(h).replace(/[ _]/g, ''); if (k && rapat[k] === undefined) rapat[k] = i; });
  const pos = (name) => (idx[name] !== undefined ? idx[name] : idx[name.replace(/ /g, '_')] !== undefined ? idx[name.replace(/ /g, '_')] : rapat[name.replace(/[ _]/g, '')]);
  const has = (name) => pos(name) !== undefined;
  const g = (row, name) => { const i = pos(name); return i === undefined ? undefined : row[i]; };
  const missing = (REQUIRED[ds] || []).filter((c) => !has(c));
  const sensitive = header.map(norm).filter((h) => SENSITIVE.includes(h));
  // nilai kolom pertama yang ada dari beberapa nama (nama kolom bisa berganti antar periode file)
  const g2 = (row, ...names) => { for (const n of names) { if (has(n)) return g(row, n); } return undefined; };
  const warn = (PENTING[ds] || []).filter(([, ...names]) => !names.some((n) => has(n))).map(([label]) => label);

  if (ds === 'pemeriksaan') {
    return { missing, sensitive, warn, map(row) {
      const id = toText(g(row, 'ID_P2TL'));
      if (!id) return null;
      const w = toTimestamp(g(row, 'WAKTU_PERIKSA'));
      const regu = /REGU_?(\d+)/i.exec(String(g(row, 'REGU') || ''));
      const th = toInt(g(row, 'TAHUN_MTR_SDH')) || toInt(g(row, 'TAHUN_MTR_BLM'));
      return {
        id_p2tl: id, idpel: toIdpel(g(row, 'IDPEL')), nama: toText(g(row, 'NAMA')), tarif: toText(g(row, 'TARIF')),
        daya: toInt(g(row, 'DAYA')), gardu: toText(g(row, 'GARDU')), // file sejak Agu 2026 memakai LOKASI_LAT_PTG / LOKASI_LON_PTG (koordinat dari HP petugas)
        lat: toLat(g(row, 'LATITUDE')) ?? toLat(g(row, 'LOKASI_LAT_PTG')), lon: toLon(g(row, 'LONGITUDE')) ?? toLon(g(row, 'LOKASI_LON_PTG')),
        merk_meter: toText(g(row, 'MERK_METER')), update_status: toText(g(row, 'UPDATE_STATUS')),
        gol: golOf(g(row, 'UPDATE_STATUS')), peruntukan: toText(g(row, 'PERUNTUKAN')), catatan: toText(g(row, 'CATATAN')),
        pemutusan: toText(g(row, 'PEMUTUSAN')), kwh_ts: toNum(g(row, 'KWH_TS')) || 0, rupiah_ts: toNum(g(row, 'RUPIAH_TS')) || 0,
        rupiah_kwh: toNum(g(row, 'RUPIAH_KWH')) || 0, waktu_periksa: w, tgl: w ? w.slice(0, 10) : null,
        regu: regu ? Number(regu[1]) : toInt(g(row, 'REGU')), petugas: toText(g(row, 'NAMA_PETUGAS')) || toText(g(row, 'USERNAME')) || toText(g(row, 'PETUGAS')),
        sumber: toText(g(row, 'SUMBER')), dlpd: toText(g(row, 'DLPD')), jenislayanan: layanan(g2(row, 'JENISLAYANAN', 'JENIS_LAYANAN')),
        durasi: toInt(g(row, 'DURASI_PERIKSA')),
        ts_ap2t: toText(g2(row, 'TS_AP2T', 'TS_AP2T_ID')), no_agenda: toText(g2(row, 'NO_AGENDA', 'NOAGENDA')),
        tgl_sph: toDate(g2(row, 'TANGGAL_SPH', 'PENETAPAN_TANGGAL_SPH')),
        tahun_meter: th && th > 1980 && th < 2100 ? th : null,
      };
    } };
  }
  if (ds === 'paska') {
    return { missing, sensitive, warn, map(row) {
      // v1.15: BLTH DPM = bulan rekening; disimpan sebagai bulan PEMAKAIAN (rekening − 1)
      const idpel = toIdpel(g(row, 'IDPEL')); const blth = blthMundur(toBlth(g(row, 'BLTH')));
      if (!idpel || !blth) return null;
      return { idpel, blth, tarif: toText(g(row, 'TARIF')), daya: toInt(g(row, 'DAYA')), kwh: toNum(g(row, 'PEMKWH')),
        jn: toNum(g(row, 'JAMNYALA')), kd: toText(g(row, 'KDBACA2')) || toText(g(row, 'KDBACA')) };
    } };
  }
  if (ds === 'paska_olap') {
    // v1.15: THBLREK = bulan REKENING; disimpan sebagai bulan PEMAKAIAN (rekening − 1). OLAP = sumber utama kWh/jam nyala;
    // ikut disimpan DLPD dan tanggal cabut/pasang meter (TGLCABUTPASANG). Tidak ada kode baca.
    return { missing, sensitive, warn, map(row) {
      const idpel = toIdpel(g(row, 'IDPEL')); const blth = blthMundur(toBlth(g(row, 'THBLREK')));
      if (!idpel || !blth) return null;
      const gm = toInt(g(row, 'TGLCABUTPASANG'));
      return { idpel, blth, tarif: toText(g(row, 'TARIF')), daya: toInt(g(row, 'DAYA')), kwh: toNum(g(row, 'PEMKWH')), jn: toNum(g(row, 'JAMNYALA')), kd: null,
        dl: toText(g(row, 'DLPD')), gm: gm && gm > 19000101 && gm < 21001231 ? gm : null };
    } };
  }
  if (ds === 'pra') {
    // diringkas per IDPEL per bulan
    return { missing, sensitive, warn, aggregate: true, map(row) {
      const idpel = toIdpel(g(row, 'IDPEL')); const blth = toBlth(g(row, 'BULAN')) || toBlth(String(g(row, 'TGLBAYAR') || '').slice(0, 6));
      if (!idpel || !blth) return null;
      return { idpel, blth, daya: toInt(g(row, 'DAYA')), kwh: toNum(g(row, 'PEMKWH')) || 0,
        rp: toNum(g(row, 'RPPENJ')) ?? toNum(g(row, 'RPPTL')) ?? 0 };
    } };
  }
  if (ds === 'dil') {
    return { missing, sensitive, warn, map(row) {
      const idpel = toIdpel(g(row, 'IDPEL'));
      if (!idpel) return null;
      const pemb = toText(g(row, 'KET KDPEMBMETER'));
      const th = toInt(g(row, 'TAHUN TERA METER KWH'));
      const nama = toText(g(row, 'NAMA'));
      const r = { idpel, nama: nama === '0' ? null : nama, alamat: toText(g(row, 'NAMAPNJ')),
        tarif: toText(g(row, 'TARIF')), daya: toInt(g(row, 'DAYA')), layanan: pemb && /PRABAYAR/i.test(pemb) ? 'PRABAYAR' : 'PASKABAYAR',
        status: toText(g(row, 'STATUS DIL')), gardu: toText(g(row, 'NAMA GARDU')),
        kecamatan: toText(g(row, 'NAMA KECAMATAN')), kelurahan: toText(g(row, 'NAMA KELURAHAN')), merk: toText(g(row, 'MERK METER KWH')),
        tahun_tera: th && th > 1950 && th < 2100 ? th : null, lat: toLat(g(row, 'KOORDINAT X')), lon: toLon(g(row, 'KOORDINAT Y')) };
      // kolom yang tidak ada di file tidak dikirim, agar isi lama di database tidak terhapus
      if (has('TGLNYALA PB')) r.tgl_nyala = toDate(g(row, 'TGLNYALA PB'));
      return r;
    } };
  }
  if (ds === 'ts') {
    return { missing, sensitive, warn, map(row) {
      const ag = toText(g(row, 'NO AGENDA'));
      if (!ag) return null;
      return { no_agenda: ag, idpel: toIdpel(g(row, 'IDPEL')), nama: toText(g(row, 'NAMA')), golongan: toText(g(row, 'GOLONGAN')),
        alamat: toText(g(row, 'ALAMAT')), tarif: toText(g(row, 'TARIP')) || toText(g(row, 'TARIF')), daya: toInt(g(row, 'DAYA')),
        kwh: toNum(g(row, 'KWH')), rp_kwh: toNum(g(row, 'RP KWH')), rp_beban: toNum(g(row, 'RP BEBAN')), rp_ts: toNum(g(row, 'RP TS')),
        rp_materai: toNum(g(row, 'RP METERAI')), rp_material: toNum(g(row, 'RP MATERIAL')), total_p2tl: toNum(g(row, 'TOTAL P2TL')),
        tunai: toNum(g(row, 'TUNAI')), angsur: toNum(g(row, 'RP TOTAL ANGSUR')), rp_ppj: toNum(g(row, 'RP PPJ')), rp_ppn: toNum(g(row, 'RP PPN')),
        rp_ujl: toNum(g(row, 'RP UJL')), tgl_register: toDate(g(row, 'TGL REGISTER')), no_sph: toText(g(row, 'NO SPH')), tgl_sph: toDate(g(row, 'TGL SPH')) };
    } };
  }
  if (ds === 'ct') {
    return { missing, sensitive, warn, map(row) {
      const idpel = toIdpel(g(row, 'IDPEL')); const blth = toBlth(g(row, 'THBL'));
      if (!idpel || !blth) return null;
      const th = toInt(g(row, 'THN_BUAT_METER'));
      return { idpel, blth, jml_ct: Math.max(1, toInt(g(row, 'JML_CT')) || 1), user_ct: toText(g(row, 'USER_PETUGAS_CT')),
        merk: toText(g(row, 'MEREK_METER')), thn_meter: th && th > 1980 && th < 2100 ? th : null, nomor_meter: toText(g(row, 'NOMOR_METER')),
        tgl_pasang: toDateX(g(row, 'TGLPASANG_KWH')), jml_p2tl: toInt(g(row, 'JML_P2TL')), beli_akhir: toDateX(g(row, 'BELI_TOKEN_AKHIR')) };
    } };
  }
  throw new Error('dataset tidak dikenal');
}
// Jenis layanan dari file pemeriksaan: hanya PRABAYAR / PASKABAYAR; selain itu dikosongkan (diisi dari DIL di database)
function layanan(v) {
  const s = String(v ?? '').trim().toUpperCase();
  if (/PRA/.test(s)) return 'PRABAYAR';
  if (/PAS[KC]A/.test(s)) return 'PASKABAYAR';
  return null;
}
// Tanggal yang juga bisa berupa angka seri Excel dalam bentuk teks (hasil konversi .xls → CSV)
function toDateX(v) {
  if (typeof v === 'string' && /^\d{5}(\.\d+)?$/.test(v.trim())) return toDate(Number(v));
  return toDate(v);
}

// Kumpulkan statistik untuk layar validasi
export function newStats(ds) {
  return { ds, rows: 0, skipped: 0, dup: 0, minDate: null, maxDate: null, blth: {}, status: {}, extra: {} };
}
export function track(st, rec) {
  st.rows++;
  const d = rec.tgl || rec.tgl_register || null;
  if (d) { if (!st.minDate || d < st.minDate) st.minDate = d; if (!st.maxDate || d > st.maxDate) st.maxDate = d; }
  if (rec.blth) st.blth[rec.blth] = (st.blth[rec.blth] || 0) + 1;
  if (st.ds === 'ts' && rec.tgl_register) { const b = Number(rec.tgl_register.slice(0, 4) + rec.tgl_register.slice(5, 7)); st.blth[b] = (st.blth[b] || 0) + 1; }
  if (st.ds === 'pemeriksaan') st.status[rec.gol] = (st.status[rec.gol] || 0) + 1;
  if (st.ds === 'dil') st.status[rec.status || '-'] = (st.status[rec.status || '-'] || 0) + 1;
  if (st.ds === 'ts') st.status[rec.golongan || '-'] = (st.status[rec.golongan || '-'] || 0) + 1;
  if (st.ds === 'paska') st.status[rec.kd || '-'] = (st.status[rec.kd || '-'] || 0) + 1;
  if (st.ds === 'ct') { const k = String(rec.user_ct || '').toUpperCase() === 'VCC' ? 'VCC' : 'Lainnya'; st.status[k] = (st.status[k] || 0) + 1; st.extra.ct = (st.extra.ct || 0) + rec.jml_ct; }
  if ((st.ds === 'dil' || st.ds === 'pemeriksaan') && rec.lat !== null && rec.lon !== null) st.extra.koord = (st.extra.koord || 0) + 1;
  if (st.ds === 'dil') {
    if (rec.nama && rec.nama.includes('*')) st.extra.masking = (st.extra.masking || 0) + 1;
  }
}
