/**
 * transaksi.js — Modul Transaksi Sewa, Pengembalian, Cetak Struk, dan Notifikasi Telegram
 */

import { getDB, saveDB } from './db.js';
import { showToast as appShowToast } from './app.js';

const state = {
  initialized: false,
  onDataChange: null,
  showToast: appShowToast,
  selectedItems: [], // [{ jaringId, kode, ukuran, tarif }]
  filter: {
    search: '',
    statusSewa: 'all',
    statusBayar: 'all'
  },
  activeReturnTrxId: null
};

function showToast(message, type = 'ok') {
  state.showToast?.(message, type);
}

/* =========================================================
   HELPERS
   ========================================================= */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatRupiah(amount) {
  const num = Number(amount) || 0;
  return `Rp ${num.toLocaleString('id-ID')}`;
}

function getTodayISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getDefaultTarif(db, ukuran) {
  const tarifMap = db?.settings?.tarifDefault || {};
  const val = tarifMap[String(ukuran)];
  return Number.isFinite(Number(val)) ? Number(val) : 0;
}

function generateTransactionId(db, tglSewa) {
  const compactDate = (tglSewa || getTodayISO()).replace(/-/g, '');
  const prefix = `TRX-${compactDate}-`;
  let maxSeq = 0;

  for (const trx of db.transaksi || []) {
    if (typeof trx.id === 'string' && trx.id.startsWith(prefix)) {
      const seqPart = Number.parseInt(trx.id.slice(prefix.length), 10);
      if (Number.isFinite(seqPart) && seqPart > maxSeq) {
        maxSeq = seqPart;
      }
    }
  }

  return `${prefix}${String(maxSeq + 1).padStart(2, '0')}`;
}

function generatePenyewaId(db) {
  let maxSeq = 0;
  for (const p of db.penyewa || []) {
    if (typeof p.id === 'string' && p.id.startsWith('PNY-')) {
      const seq = Number.parseInt(p.id.slice(4), 10);
      if (Number.isFinite(seq) && seq > maxSeq) {
        maxSeq = seq;
      }
    }
  }
  return `PNY-${String(maxSeq + 1).padStart(3, '0')}`;
}

function getCurrentDurasi() {
  const durasiInput = document.getElementById('trx-durasi');
  const val = Number.parseInt(durasiInput?.value || '1', 10);
  return Number.isFinite(val) && val > 0 ? val : 1;
}

/* =========================================================
   TEMPLATE SHELL (#view-transaksi)
   ========================================================= */
function ensureViewMarkup() {
  const container = document.getElementById('view-transaksi');
  if (!container) return null;

  if (container.dataset.trxReady === 'true') {
    return container;
  }

  container.innerHTML = `
    <div class="trx-layout">
      <!-- Form Sewa Jaring Baru -->
      <section class="glass-panel trx-card" aria-label="Form Sewa Jaring">
        <div class="trx-card-header">
          <div>
            <h3 class="trx-card-title">Sewa Jaring Baru</h3>
            <p class="trx-card-subtitle">Tarif terisi otomatis sesuai ukuran dan dapat disesuaikan.</p>
          </div>
        </div>

        <form id="trx-sewa-form" class="trx-form" autocomplete="off">
          <div class="trx-form-grid">
            <div class="form-group">
              <label class="form-label" for="trx-penyewa-select">Penyewa</label>
              <select id="trx-penyewa-select" class="form-control" required></select>
            </div>

            <div class="form-group">
              <label class="form-label" for="trx-tgl-sewa">Tanggal Sewa</label>
              <input id="trx-tgl-sewa" class="form-control" type="date" required />
            </div>

            <div class="form-group">
              <label class="form-label" for="trx-durasi">
                Durasi (<span id="trx-satuan-label">hari</span>)
              </label>
              <input id="trx-durasi" class="form-control" type="number" min="1" step="1" value="1" required />
            </div>

            <div class="form-group">
              <label class="form-label" for="trx-status-bayar">Status Pembayaran</label>
              <select id="trx-status-bayar" class="form-control">
                <option value="Belum Lunas">Belum Lunas</option>
                <option value="Lunas">Lunas</option>
              </select>
            </div>
          </div>

          <!-- Input Cepat Penyewa Baru (jika belum ada / dipilih manual) -->
          <div id="trx-manual-penyewa-box" class="trx-subbox" hidden>
            <div class="trx-subbox-title">Data Penyewa Baru</div>
            <div class="trx-form-grid">
              <div class="form-group">
                <label class="form-label" for="trx-manual-nama">Nama Penyewa *</label>
                <input id="trx-manual-nama" class="form-control" type="text" placeholder="Contoh: Budi Santoso" />
              </div>
              <div class="form-group">
                <label class="form-label" for="trx-manual-hp">No. HP / WhatsApp</label>
                <input id="trx-manual-hp" class="form-control" type="tel" placeholder="08xxxxxxxxxx" />
              </div>
              <div class="form-group trx-span-full">
                <label class="form-label" for="trx-manual-alamat">Alamat / Blok Tambak</label>
                <input id="trx-manual-alamat" class="form-control" type="text" placeholder="Contoh: Tambak Blok Utara" />
              </div>
            </div>
          </div>

          <!-- Pilih Jaring Ready -->
          <div class="trx-jaring-picker">
            <label class="form-label" for="trx-jaring-select">Tambah Jaring (Status Ready)</label>
            <div class="trx-picker-row">
              <select id="trx-jaring-select" class="form-control"></select>
              <button id="btn-add-jaring-item" class="btn btn-secondary" type="button">
                + Tambah
              </button>
            </div>
            <p id="trx-jaring-empty-hint" class="helper-text" hidden>
              Tidak ada jaring berstatus Ready. Tambahkan atau ubah kondisi jaring di menu Master Data.
            </p>
          </div>

          <!-- Daftar Jaring Dipilih -->
          <div id="trx-selected-items-wrapper" class="trx-selected-wrapper">
            <div id="trx-selected-items" class="trx-selected-list"></div>
          </div>

          <!-- Ringkasan Biaya -->
          <div class="trx-total-bar">
            <div class="trx-total-meta">
              <span id="trx-summary-count">0 jaring</span>
              <span>&bull;</span>
              <span id="trx-summary-daily">Rp 0 / hari</span>
            </div>
            <div class="trx-total-value">
              <small>Total Biaya</small>
              <strong id="trx-total-biaya">Rp 0</strong>
            </div>
          </div>

          <div class="trx-form-actions">
            <button id="btn-reset-sewa" class="btn btn-ghost" type="button">Reset</button>
            <button id="btn-submit-sewa" class="btn btn-accent" type="submit">Simpan Transaksi Sewa</button>
          </div>
        </form>
      </section>

      <!-- Daftar Transaksi -->
      <section class="glass-panel trx-card" aria-label="Daftar Transaksi">
        <div class="trx-card-header trx-list-header">
          <div>
            <h3 class="trx-card-title">Riwayat &amp; Sewa Aktif</h3>
            <p class="trx-card-subtitle">Kelola pengembalian, pelunasan, cetak struk, dan kirim nota Telegram.</p>
          </div>
          <div class="trx-filters">
            <input
              id="trx-search"
              class="form-control form-control-sm"
              type="search"
              placeholder="Cari ID, penyewa, kode jaring..."
              aria-label="Cari transaksi"
            />
            <select id="trx-filter-sewa" class="form-control form-control-sm" aria-label="Filter status sewa">
              <option value="all">Semua Sewa</option>
              <option value="Disewa">Disewa</option>
              <option value="Selesai">Selesai</option>
            </select>
            <select id="trx-filter-bayar" class="form-control form-control-sm" aria-label="Filter status bayar">
              <option value="all">Semua Bayar</option>
              <option value="Belum Lunas">Belum Lunas</option>
              <option value="Lunas">Lunas</option>
            </select>
          </div>
        </div>

        <div id="trx-list-container" class="trx-list-container"></div>
      </section>
    </div>

    <!-- Modal Pengembalian Jaring -->
    <div id="trx-return-modal" class="trx-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="trx-return-title" hidden>
      <div class="trx-modal glass-panel">
        <div class="trx-modal-header">
          <div>
            <h3 id="trx-return-title" class="trx-card-title">Pengembalian Jaring</h3>
            <p id="trx-return-subtitle" class="trx-card-subtitle"></p>
          </div>
          <button id="btn-close-return-modal" class="icon-btn" type="button" aria-label="Tutup modal">&times;</button>
        </div>

        <form id="trx-return-form" class="trx-form">
          <div class="trx-form-grid">
            <div class="form-group">
              <label class="form-label" for="trx-return-date">Tanggal Kembali</label>
              <input id="trx-return-date" class="form-control" type="date" required />
            </div>
            <div class="form-group">
              <label class="form-label" for="trx-return-bayar">Pelunasan Pembayaran</label>
              <select id="trx-return-bayar" class="form-control">
                <option value="Lunas">Lunas</option>
                <option value="Belum Lunas">Belum Lunas</option>
              </select>
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">Kondisi Jaring Saat Kembali</label>
            <div id="trx-return-items" class="trx-return-items"></div>
          </div>

          <div class="trx-form-actions">
            <button id="btn-cancel-return" class="btn btn-ghost" type="button">Batal</button>
            <button id="btn-confirm-return" class="btn btn-primary" type="submit">Simpan Pengembalian</button>
          </div>
        </form>
      </div>
    </div>
  `;

  container.dataset.trxReady = 'true';
  return container;
}

/* =========================================================
   RENDERING FORM CONTROLS
   ========================================================= */
function renderPenyewaOptions(db) {
  const select = document.getElementById('trx-penyewa-select');
  const manualBox = document.getElementById('trx-manual-penyewa-box');
  if (!select || !manualBox) return;

  const prevValue = select.value;
  const penyewaList = db.penyewa || [];

  const options = penyewaList.map((p) => {
    const label = p.noHp ? `${p.nama} (${p.noHp})` : p.nama;
    return `<option value="${escapeHtml(p.id)}">${escapeHtml(label)}</option>`;
  });
  options.push('<option value="__manual__">+ Tambah Penyewa Baru (Cepat)</option>');

  select.innerHTML = options.join('');

  if (prevValue && (prevValue === '__manual__' || penyewaList.some((p) => p.id === prevValue))) {
    select.value = prevValue;
  } else if (penyewaList.length > 0) {
    select.value = penyewaList[0].id;
  } else {
    select.value = '__manual__';
  }

  toggleManualPenyewaBox();
}

function toggleManualPenyewaBox() {
  const select = document.getElementById('trx-penyewa-select');
  const manualBox = document.getElementById('trx-manual-penyewa-box');
  const namaInput = document.getElementById('trx-manual-nama');
  if (!select || !manualBox || !namaInput) return;

  const isManual = select.value === '__manual__';
  manualBox.hidden = !isManual;
  namaInput.required = isManual;
}

function renderJaringOptions(db) {
  const select = document.getElementById('trx-jaring-select');
  const addBtn = document.getElementById('btn-add-jaring-item');
  const emptyHint = document.getElementById('trx-jaring-empty-hint');
  if (!select || !addBtn || !emptyHint) return;

  const selectedIds = new Set(state.selectedItems.map((item) => item.jaringId));
  const available = (db.masterJaring || []).filter(
    (j) => j.kondisi === 'Ready' && !selectedIds.has(j.id)
  );

  if (available.length === 0) {
    select.innerHTML = '<option value="">-- Tidak ada jaring tersedia --</option>';
    select.disabled = true;
    addBtn.disabled = true;
    emptyHint.hidden = false;
    return;
  }

  select.disabled = false;
  addBtn.disabled = false;
  emptyHint.hidden = true;

  select.innerHTML = available
    .map((j) => {
      const tarif = getDefaultTarif(db, j.ukuran);
      return `<option value="${escapeHtml(j.id)}">Kode ${escapeHtml(j.kode)} &bull; Ukuran ${escapeHtml(j.ukuran)} (${formatRupiah(tarif)}/hr)</option>`;
    })
    .join('');
}

function updateTotalSummary() {
  const db = getDB();
  const satuan = db?.settings?.satuanWaktu || 'hari';
  const durasi = getCurrentDurasi();

  const dailyTotal = state.selectedItems.reduce((sum, item) => sum + (Number(item.tarif) || 0), 0);
  const grandTotal = dailyTotal * durasi;

  const countEl = document.getElementById('trx-summary-count');
  const dailyEl = document.getElementById('trx-summary-daily');
  const totalEl = document.getElementById('trx-total-biaya');
  const satuanLabel = document.getElementById('trx-satuan-label');

  if (satuanLabel) satuanLabel.textContent = satuan;
  if (countEl) countEl.textContent = `${state.selectedItems.length} jaring`;
  if (dailyEl) dailyEl.textContent = `${formatRupiah(dailyTotal)} / ${satuan}`;
  if (totalEl) totalEl.textContent = formatRupiah(grandTotal);
}

function renderSelectedItems() {
  const container = document.getElementById('trx-selected-items');
  if (!container) return;

  const durasi = getCurrentDurasi();

  if (state.selectedItems.length === 0) {
    container.innerHTML = '<div class="trx-empty-items">Belum ada jaring dipilih. Pilih jaring Ready di atas lalu klik Tambah.</div>';
    updateTotalSummary();
    return;
  }

  container.innerHTML = state.selectedItems
    .map((item, idx) => {
      const subtotal = (Number(item.tarif) || 0) * durasi;
      return `
        <div class="trx-item-row" data-index="${idx}">
          <div class="trx-item-info">
            <strong>Kode ${escapeHtml(item.kode)}</strong>
            <span class="badge badge-info">Uk. ${escapeHtml(item.ukuran)}</span>
          </div>
          <div class="trx-item-tarif">
            <label class="sr-only" for="trx-tarif-${idx}">Tarif per hari</label>
            <span class="trx-currency-prefix">Rp</span>
            <input
              id="trx-tarif-${idx}"
              class="form-control form-control-sm trx-tarif-input"
              type="number"
              min="0"
              step="500"
              data-index="${idx}"
              value="${Number(item.tarif) || 0}"
            />
          </div>
          <div class="trx-item-subtotal">${formatRupiah(subtotal)}</div>
          <button
            class="icon-btn trx-remove-item"
            type="button"
            data-index="${idx}"
            title="Hapus jaring"
            aria-label="Hapus jaring kode ${escapeHtml(item.kode)}"
          >&times;</button>
        </div>
      `;
    })
    .join('');

  updateTotalSummary();
}

/* =========================================================
   RENDERING DAFTAR TRANSAKSI
   ========================================================= */
function getFilteredTransaksi(db) {
  const list = [...(db.transaksi || [])].reverse();
  const q = state.filter.search.trim().toLowerCase();

  return list.filter((trx) => {
    if (state.filter.statusSewa !== 'all' && trx.statusSewa !== state.filter.statusSewa) {
      return false;
    }
    if (state.filter.statusBayar !== 'all' && trx.statusBayar !== state.filter.statusBayar) {
      return false;
    }
    if (!q) return true;

    const itemCodes = (trx.items || []).map((it) => `${it.kode} ${it.ukuran}`).join(' ').toLowerCase();
    return (
      String(trx.id || '').toLowerCase().includes(q) ||
      String(trx.namaPenyewa || '').toLowerCase().includes(q) ||
      itemCodes.includes(q)
    );
  });
}

function renderTransaksiList(db) {
  const container = document.getElementById('trx-list-container');
  if (!container) return;

  const filtered = getFilteredTransaksi(db);
  const satuan = db?.settings?.satuanWaktu || 'hari';

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="trx-empty-state">
        <p>Belum ada transaksi yang sesuai filter.</p>
      </div>
    `;
    return;
  }

  const rowsHtml = filtered
    .map((trx) => {
      const isDisewa = trx.statusSewa === 'Disewa';
      const isLunas = trx.statusBayar === 'Lunas';
      const itemsText = (trx.items || [])
        .map((it) => `${escapeHtml(it.kode)} (${escapeHtml(it.ukuran)})`)
        .join(', ');

      const sewaBadgeClass = isDisewa ? 'badge-warn' : 'badge-ok';
      const bayarBadgeClass = isLunas ? 'badge-ok' : 'badge-err';

      return `
        <article class="trx-row-card">
          <div class="trx-row-main">
            <div class="trx-row-top">
              <code class="trx-id-code">${escapeHtml(trx.id)}</code>
              <span class="trx-date">${escapeHtml(trx.tglSewa)}${trx.tglKembali ? ` &rarr; ${escapeHtml(trx.tglKembali)}` : ''}</span>
            </div>
            <div class="trx-row-customer">${escapeHtml(trx.namaPenyewa)}</div>
            <div class="trx-row-items">
              <span>${(trx.items || []).length} jaring: ${itemsText || '-'}</span>
              <span>&bull;</span>
              <span>${Number(trx.durasi) || 1} ${escapeHtml(satuan)}</span>
            </div>
          </div>

          <div class="trx-row-right">
            <div class="trx-row-amount">${formatRupiah(trx.totalBiaya)}</div>
            <div class="trx-row-badges">
              <span class="badge ${sewaBadgeClass}">${escapeHtml(trx.statusSewa)}</span>
              <span class="badge ${bayarBadgeClass}">${escapeHtml(trx.statusBayar)}</span>
            </div>
            <div class="trx-row-actions">
              ${isDisewa
                ? `<button class="btn btn-primary btn-sm" type="button" data-action="return" data-id="${escapeHtml(trx.id)}">Pengembalian</button>`
                : ''
              }
              ${!isDisewa && !isLunas
                ? `<button class="btn btn-accent btn-sm" type="button" data-action="pay" data-id="${escapeHtml(trx.id)}">Lunasi</button>`
                : ''
              }
              <button class="btn btn-secondary btn-sm" type="button" data-action="print" data-id="${escapeHtml(trx.id)}">Cetak Struk</button>
              <button class="btn btn-ghost btn-sm" type="button" data-action="telegram" data-id="${escapeHtml(trx.id)}">Telegram</button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  container.innerHTML = `<div class="trx-cards-list">${rowsHtml}</div>`;
}

/* =========================================================
   CRUD SEWA, PENGEMBALIAN & PELUNASAN
   ========================================================= */
function handleAddJaringItem() {
  const db = getDB();
  const select = document.getElementById('trx-jaring-select');
  if (!db || !select || !select.value) return;

  const jaring = (db.masterJaring || []).find((j) => j.id === select.value);
  if (!jaring) return;

  if (state.selectedItems.some((item) => item.jaringId === jaring.id)) {
    showToast('Jaring sudah ada dalam daftar.', 'warn');
    return;
  }

  state.selectedItems.push({
    jaringId: jaring.id,
    kode: jaring.kode,
    ukuran: jaring.ukuran,
    tarif: getDefaultTarif(db, jaring.ukuran)
  });

  renderJaringOptions(db);
  renderSelectedItems();
}

async function handleSubmitSewa(e) {
  e.preventDefault();
  const db = getDB();
  if (!db) return;

  if (state.selectedItems.length === 0) {
    showToast('Pilih minimal 1 jaring untuk disewa.', 'warn');
    return;
  }

  const penyewaSelect = document.getElementById('trx-penyewa-select');
  const tglSewa = document.getElementById('trx-tgl-sewa').value || getTodayISO();
  const durasi = getCurrentDurasi();
  const statusBayar = document.getElementById('trx-status-bayar').value || 'Belum Lunas';

  let penyewaId = '';
  let namaPenyewa = '';

  if (penyewaSelect.value === '__manual__') {
    const nama = document.getElementById('trx-manual-nama').value.trim();
    const noHp = document.getElementById('trx-manual-hp').value.trim();
    const alamat = document.getElementById('trx-manual-alamat').value.trim();

    if (!nama) {
      showToast('Nama penyewa wajib diisi.', 'warn');
      return;
    }

    penyewaId = generatePenyewaId(db);
    namaPenyewa = nama;
    db.penyewa.push({ id: penyewaId, nama, noHp, alamat });
  } else {
    const found = (db.penyewa || []).find((p) => p.id === penyewaSelect.value);
    if (!found) {
      showToast('Data penyewa tidak ditemukan.', 'err');
      return;
    }
    penyewaId = found.id;
    namaPenyewa = found.nama;
  }

  const items = state.selectedItems.map((it) => ({
    jaringId: it.jaringId,
    kode: it.kode,
    ukuran: it.ukuran,
    tarif: Math.max(0, Number(it.tarif) || 0)
  }));

  const dailyTotal = items.reduce((sum, it) => sum + it.tarif, 0);
  const totalBiaya = dailyTotal * durasi;

  const newTrx = {
    id: generateTransactionId(db, tglSewa),
    penyewaId,
    namaPenyewa,
    items,
    tglSewa,
    durasi,
    totalBiaya,
    statusBayar,
    statusSewa: 'Disewa'
  };

  // Tandai setiap jaring yang disewa menjadi 'Disewa'
  for (const item of items) {
    const master = (db.masterJaring || []).find((j) => j.id === item.jaringId);
    if (master) {
      master.kondisi = 'Disewa';
    }
  }

  db.transaksi.push(newTrx);
  await saveDB();
  state.onDataChange?.();

  // Reset form
  state.selectedItems = [];
  document.getElementById('trx-manual-nama').value = '';
  document.getElementById('trx-manual-hp').value = '';
  document.getElementById('trx-manual-alamat').value = '';
  document.getElementById('trx-durasi').value = '1';
  document.getElementById('trx-status-bayar').value = 'Belum Lunas';

  renderTransaksi();
  showToast(`Transaksi ${newTrx.id} berhasil disimpan.`, 'ok');
}

function resetSewaForm() {
  state.selectedItems = [];
  const tglInput = document.getElementById('trx-tgl-sewa');
  const durasiInput = document.getElementById('trx-durasi');
  const bayarSelect = document.getElementById('trx-status-bayar');
  if (tglInput) tglInput.value = getTodayISO();
  if (durasiInput) durasiInput.value = '1';
  if (bayarSelect) bayarSelect.value = 'Belum Lunas';
  renderTransaksi();
}

function openReturnModal(trxId) {
  const db = getDB();
  if (!db) return;
  const trx = (db.transaksi || []).find((t) => t.id === trxId);
  if (!trx) return;

  state.activeReturnTrxId = trxId;

  const modal = document.getElementById('trx-return-modal');
  const subtitle = document.getElementById('trx-return-subtitle');
  const dateInput = document.getElementById('trx-return-date');
  const bayarSelect = document.getElementById('trx-return-bayar');
  const itemsContainer = document.getElementById('trx-return-items');

  subtitle.textContent = `${trx.id} • ${trx.namaPenyewa} • ${formatRupiah(trx.totalBiaya)}`;
  dateInput.value = getTodayISO();
  bayarSelect.value = trx.statusBayar === 'Lunas' ? 'Lunas' : 'Lunas';

  itemsContainer.innerHTML = (trx.items || [])
    .map((item) => {
      const master = (db.masterJaring || []).find((j) => j.id === item.jaringId);
      const existingNote = master?.catatan || '';
      return `
        <div class="trx-return-item-row" data-jaring-id="${escapeHtml(item.jaringId)}">
          <div class="trx-return-item-label">
            <strong>Kode ${escapeHtml(item.kode)}</strong>
            <span class="badge badge-info">Uk. ${escapeHtml(item.ukuran)}</span>
          </div>
          <select class="form-control form-control-sm trx-return-kondisi" aria-label="Kondisi jaring ${escapeHtml(item.kode)}">
            <option value="Ready" selected>Ready (Baik)</option>
            <option value="Rusak">Rusak</option>
          </select>
          <input
            class="form-control form-control-sm trx-return-catatan"
            type="text"
            placeholder="Catatan kondisi (opsional)"
            value="${escapeHtml(existingNote)}"
          />
        </div>
      `;
    })
    .join('');

  modal.hidden = false;
}

function closeReturnModal() {
  const modal = document.getElementById('trx-return-modal');
  if (modal) modal.hidden = true;
  state.activeReturnTrxId = null;
}

async function handleConfirmReturn(e) {
  e.preventDefault();
  const db = getDB();
  if (!db || !state.activeReturnTrxId) return;

  const trx = (db.transaksi || []).find((t) => t.id === state.activeReturnTrxId);
  if (!trx) return;

  const tglKembali = document.getElementById('trx-return-date').value || getTodayISO();
  const statusBayar = document.getElementById('trx-return-bayar').value || 'Lunas';

  const itemRows = document.querySelectorAll('#trx-return-items .trx-return-item-row');
  itemRows.forEach((row) => {
    const jaringId = row.dataset.jaringId;
    const kondisi = row.querySelector('.trx-return-kondisi')?.value || 'Ready';
    const catatan = row.querySelector('.trx-return-catatan')?.value.trim() || '';

    const master = (db.masterJaring || []).find((j) => j.id === jaringId);
    if (master) {
      master.kondisi = kondisi === 'Rusak' ? 'Rusak' : 'Ready';
      master.catatan = catatan;
    }
  });

  trx.statusSewa = 'Selesai';
  trx.statusBayar = statusBayar;
  trx.tglKembali = tglKembali;

  await saveDB();
  state.onDataChange?.();
  closeReturnModal();
  renderTransaksi();
  showToast(`Pengembalian ${trx.id} berhasil diproses.`, 'ok');
}

async function handleQuickPay(trxId) {
  const db = getDB();
  if (!db) return;
  const trx = (db.transaksi || []).find((t) => t.id === trxId);
  if (!trx) return;

  trx.statusBayar = 'Lunas';
  await saveDB();
  state.onDataChange?.();
  renderTransaksi();
  showToast(`Transaksi ${trx.id} ditandai Lunas.`, 'ok');
}

/* =========================================================
   CETAK STRUK (window.print) & TELEGRAM BOT API
   ========================================================= */
function printReceipt(trxId) {
  const db = getDB();
  const printArea = document.getElementById('print-area');
  if (!db || !printArea) return;

  const trx = (db.transaksi || []).find((t) => t.id === trxId);
  if (!trx) return;

  const satuan = db?.settings?.satuanWaktu || 'hari';
  const itemsRows = (trx.items || [])
    .map((it) => `
      <tr>
        <td>${escapeHtml(it.kode)} (Uk. ${escapeHtml(it.ukuran)})</td>
        <td>${formatRupiah(it.tarif)}/${escapeHtml(satuan)}</td>
      </tr>
    `)
    .join('');

  printArea.innerHTML = `
    <div class="receipt-header">
      <h1 class="receipt-title">${escapeHtml(db.meta?.appName || 'Sewa Jaring Tambak')}</h1>
      <p class="receipt-subtitle">Nota Transaksi Sewa Jaring</p>
    </div>

    <div class="receipt-meta">
      <div class="receipt-row"><span>No. Nota</span><strong>${escapeHtml(trx.id)}</strong></div>
      <div class="receipt-row"><span>Penyewa</span><strong>${escapeHtml(trx.namaPenyewa)}</strong></div>
      <div class="receipt-row"><span>Tgl Sewa</span><strong>${escapeHtml(trx.tglSewa)}</strong></div>
      ${trx.tglKembali ? `<div class="receipt-row"><span>Tgl Kembali</span><strong>${escapeHtml(trx.tglKembali)}</strong></div>` : ''}
      <div class="receipt-row"><span>Durasi</span><strong>${Number(trx.durasi) || 1} ${escapeHtml(satuan)}</strong></div>
    </div>

    <table class="receipt-items">
      <thead>
        <tr>
          <th>Jaring</th>
          <th>Tarif</th>
        </tr>
      </thead>
      <tbody>
        ${itemsRows}
      </tbody>
    </table>

    <div class="receipt-summary">
      <div class="receipt-row"><span>Status Sewa</span><strong>${escapeHtml(trx.statusSewa)}</strong></div>
      <div class="receipt-row"><span>Status Bayar</span><strong>${escapeHtml(trx.statusBayar)}</strong></div>
      <div class="receipt-row receipt-total"><span>TOTAL</span><strong>${formatRupiah(trx.totalBiaya)}</strong></div>
    </div>

    <div class="receipt-footer">
      <p>Terima kasih atas kepercayaan Anda.</p>
    </div>
  `;

  window.print();
}

async function sendTelegramReceipt(trxId, buttonEl) {
  const db = getDB();
  if (!db) return;

  const botToken = String(db.settings?.telegram?.botToken || '').trim();
  const chatId = String(db.settings?.telegram?.chatId || '').trim();

  if (!botToken || !chatId) {
    showToast('Atur Bot Token dan Chat ID Telegram di menu Pengaturan terlebih dahulu.', 'warn');
    return;
  }

  const trx = (db.transaksi || []).find((t) => t.id === trxId);
  if (!trx) return;

  const satuan = db?.settings?.satuanWaktu || 'hari';
  const itemLines = (trx.items || [])
    .map((it) => `• Kode <b>${escapeHtml(it.kode)}</b> (Uk. ${escapeHtml(it.ukuran)}) — ${escapeHtml(formatRupiah(it.tarif))}/${escapeHtml(satuan)}`)
    .join('\n');

  const lines = [
    `<b>NOTA ${escapeHtml((db.meta?.appName || 'SEWA JARING TAMBAK').toUpperCase())}</b>`,
    `ID: <code>${escapeHtml(trx.id)}</code>`,
    `Penyewa: <b>${escapeHtml(trx.namaPenyewa)}</b>`,
    `Tgl Sewa: ${escapeHtml(trx.tglSewa)}`,
    trx.tglKembali ? `Tgl Kembali: ${escapeHtml(trx.tglKembali)}` : null,
    `Durasi: ${Number(trx.durasi) || 1} ${escapeHtml(satuan)}`,
    '',
    '<b>Daftar Jaring:</b>',
    itemLines,
    '',
    `Total Biaya: <b>${escapeHtml(formatRupiah(trx.totalBiaya))}</b>`,
    `Status Sewa: ${escapeHtml(trx.statusSewa)}`,
    `Status Bayar: <b>${escapeHtml(trx.statusBayar)}</b>`
  ].filter((line) => line !== null);

  const originalLabel = buttonEl ? buttonEl.textContent : 'Telegram';
  if (buttonEl) {
    buttonEl.disabled = true;
    buttonEl.textContent = 'Mengirim...';
  }

  try {
    const endpoint = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text: lines.join('\n'),
        parse_mode: 'HTML'
      })
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.ok) {
      throw new Error(data.description || `HTTP ${response.status}`);
    }

    showToast(`Nota ${trx.id} berhasil dikirim ke Telegram.`, 'ok');
  } catch (err) {
    showToast(`Gagal mengirim ke Telegram: ${err.message}`, 'err');
  } finally {
    if (buttonEl) {
      buttonEl.disabled = false;
      buttonEl.textContent = originalLabel;
    }
  }
}

/* =========================================================
   EVENT BINDING & PUBLIC API
   ========================================================= */
function bindTransaksiEvents() {
  const penyewaSelect = document.getElementById('trx-penyewa-select');
  const durasiInput = document.getElementById('trx-durasi');
  const addJaringBtn = document.getElementById('btn-add-jaring-item');
  const selectedContainer = document.getElementById('trx-selected-items');
  const sewaForm = document.getElementById('trx-sewa-form');
  const resetBtn = document.getElementById('btn-reset-sewa');

  const searchInput = document.getElementById('trx-search');
  const filterSewa = document.getElementById('trx-filter-sewa');
  const filterBayar = document.getElementById('trx-filter-bayar');
  const listContainer = document.getElementById('trx-list-container');

  const returnForm = document.getElementById('trx-return-form');
  const closeReturnBtn = document.getElementById('btn-close-return-modal');
  const cancelReturnBtn = document.getElementById('btn-cancel-return');
  const returnModal = document.getElementById('trx-return-modal');

  penyewaSelect?.addEventListener('change', toggleManualPenyewaBox);

  durasiInput?.addEventListener('input', () => {
    renderSelectedItems();
  });

  addJaringBtn?.addEventListener('click', handleAddJaringItem);

  selectedContainer?.addEventListener('input', (e) => {
    const target = e.target;
    if (!target.classList.contains('trx-tarif-input')) return;
    const idx = Number.parseInt(target.dataset.index, 10);
    if (!Number.isFinite(idx) || !state.selectedItems[idx]) return;

    state.selectedItems[idx].tarif = Math.max(0, Number(target.value) || 0);
    const row = target.closest('.trx-item-row');
    const subtotalEl = row?.querySelector('.trx-item-subtotal');
    if (subtotalEl) {
      subtotalEl.textContent = formatRupiah(state.selectedItems[idx].tarif * getCurrentDurasi());
    }
    updateTotalSummary();
  });

  selectedContainer?.addEventListener('click', (e) => {
    const btn = e.target.closest('.trx-remove-item');
    if (!btn) return;
    const idx = Number.parseInt(btn.dataset.index, 10);
    if (!Number.isFinite(idx)) return;

    state.selectedItems.splice(idx, 1);
    const db = getDB();
    if (db) renderJaringOptions(db);
    renderSelectedItems();
  });

  sewaForm?.addEventListener('submit', handleSubmitSewa);
  resetBtn?.addEventListener('click', resetSewaForm);

  searchInput?.addEventListener('input', (e) => {
    state.filter.search = e.target.value;
    const db = getDB();
    if (db) renderTransaksiList(db);
  });

  filterSewa?.addEventListener('change', (e) => {
    state.filter.statusSewa = e.target.value;
    const db = getDB();
    if (db) renderTransaksiList(db);
  });

  filterBayar?.addEventListener('change', (e) => {
    state.filter.statusBayar = e.target.value;
    const db = getDB();
    if (db) renderTransaksiList(db);
  });

  listContainer?.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const { action, id } = btn.dataset;
    if (!id) return;

    if (action === 'return') openReturnModal(id);
    else if (action === 'pay') handleQuickPay(id);
    else if (action === 'print') printReceipt(id);
    else if (action === 'telegram') sendTelegramReceipt(id, btn);
  });

  returnForm?.addEventListener('submit', handleConfirmReturn);
  closeReturnBtn?.addEventListener('click', closeReturnModal);
  cancelReturnBtn?.addEventListener('click', closeReturnModal);
  returnModal?.addEventListener('click', (e) => {
    if (e.target === returnModal) closeReturnModal();
  });
}

export function initTransaksi(options = {}) {
  if (typeof options.onDataChange === 'function') {
    state.onDataChange = options.onDataChange;
  }
  if (typeof options.showToast === 'function') {
    state.showToast = options.showToast;
  }

  if (state.initialized) return;
  const view = ensureViewMarkup();
  if (!view) return;

  const tglInput = document.getElementById('trx-tgl-sewa');
  if (tglInput && !tglInput.value) {
    tglInput.value = getTodayISO();
  }

  bindTransaksiEvents();
  state.initialized = true;
}

export function renderTransaksi() {
  initTransaksi();
  const db = getDB();
  if (!db) return;

  const tglInput = document.getElementById('trx-tgl-sewa');
  if (tglInput && !tglInput.value) {
    tglInput.value = getTodayISO();
  }

  renderPenyewaOptions(db);
  renderJaringOptions(db);
  renderSelectedItems();
  renderTransaksiList(db);
}
