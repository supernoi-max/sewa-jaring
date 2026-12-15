/**
 * master.js — CRUD Master Jaring (ukuran 1.75 - 4 inci, status Ready/Disewa/Rusak)
 * dan CRUD Data Penyewa.
 */

import { getDB, saveDB, getStorageInfo } from './db.js';

const UKURAN_OPTIONS = ['1.75', '2', '2.5', '3', '4'];
const KONDISI_OPTIONS = ['Ready', 'Disewa', 'Rusak'];

const state = {
  activeSubTab: 'jaring', // 'jaring' | 'penyewa'
  editingJaringId: null,
  editingPenyewaId: null,
  filterJaring: {
    search: '',
    ukuran: 'all',
    kondisi: 'all'
  },
  filterPenyewa: {
    search: ''
  },
  showJaringForm: false,
  showPenyewaForm: false
};

let callbacks = {
  onDataChange: () => {},
  showToast: () => {}
};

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
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(num);
}

function generateNextId(list, prefix) {
  let maxNum = 0;
  const pattern = new RegExp(`^${prefix}-(\\d+)$`);
  for (const item of list) {
    const match = String(item.id || '').match(pattern);
    if (match) {
      const n = parseInt(match[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  return `${prefix}-${String(maxNum + 1).padStart(3, '0')}`;
}

async function persistChanges(successMessage) {
  const savedToFile = await saveDB();
  const { mode } = getStorageInfo();
  if (savedToFile) {
    callbacks.showToast(successMessage, 'ok');
  } else if (mode === 'fallback') {
    callbacks.showToast(`${successMessage} (tersimpan di memori — klik Simpan JSON untuk backup)`, 'warn');
  } else {
    callbacks.showToast(successMessage, 'ok');
  }
  callbacks.onDataChange();
}

function getKondisiBadgeClass(kondisi) {
  if (kondisi === 'Ready') return 'badge-ok';
  if (kondisi === 'Disewa') return 'badge-warn';
  return 'badge-err';
}

function renderJaringSection(db) {
  const list = Array.isArray(db.masterJaring) ? db.masterJaring : [];
  const tarifDefault = db.settings?.tarifDefault || {};

  const total = list.length;
  const countReady = list.filter((j) => j.kondisi === 'Ready').length;
  const countDisewa = list.filter((j) => j.kondisi === 'Disewa').length;
  const countRusak = list.filter((j) => j.kondisi === 'Rusak').length;

  const searchLower = state.filterJaring.search.trim().toLowerCase();
  const filtered = list.filter((item) => {
    const matchUkuran = state.filterJaring.ukuran === 'all' || String(item.ukuran) === state.filterJaring.ukuran;
    const matchKondisi = state.filterJaring.kondisi === 'all' || item.kondisi === state.filterJaring.kondisi;
    const matchSearch =
      !searchLower ||
      String(item.kode || '').toLowerCase().includes(searchLower) ||
      String(item.id || '').toLowerCase().includes(searchLower) ||
      String(item.catatan || '').toLowerCase().includes(searchLower);
    return matchUkuran && matchKondisi && matchSearch;
  });

  const editingItem = state.editingJaringId
    ? list.find((j) => j.id === state.editingJaringId) || null
    : null;

  const formVisible = state.showJaringForm || Boolean(editingItem);

  return `
    <div class="stats-row">
      <div class="summary-tile">
        <small>Total Jaring</small>
        <strong>${total}</strong>
      </div>
      <div class="summary-tile">
        <small>Ready</small>
        <strong class="text-ok">${countReady}</strong>
      </div>
      <div class="summary-tile">
        <small>Disewa</small>
        <strong class="text-warn">${countDisewa}</strong>
      </div>
      <div class="summary-tile">
        <small>Rusak</small>
        <strong class="text-err">${countRusak}</strong>
      </div>
    </div>

    <div class="toolbar-row">
      <div class="toolbar-filters">
        <input
          id="jaring-search"
          class="form-control"
          type="search"
          placeholder="Cari kode, ID, atau catatan..."
          value="${escapeHtml(state.filterJaring.search)}"
        />
        <select id="jaring-filter-ukuran" class="form-control" aria-label="Filter Ukuran">
          <option value="all"${state.filterJaring.ukuran === 'all' ? ' selected' : ''}>Semua Ukuran</option>
          ${UKURAN_OPTIONS.map((uk) => `<option value="${uk}"${state.filterJaring.ukuran === uk ? ' selected' : ''}>${uk} inci</option>`).join('')}
        </select>
        <select id="jaring-filter-kondisi" class="form-control" aria-label="Filter Kondisi">
          <option value="all"${state.filterJaring.kondisi === 'all' ? ' selected' : ''}>Semua Kondisi</option>
          ${KONDISI_OPTIONS.map((k) => `<option value="${k}"${state.filterJaring.kondisi === k ? ' selected' : ''}>${k}</option>`).join('')}
        </select>
      </div>
      <button id="btn-toggle-jaring-form" class="btn btn-primary" type="button">
        ${formVisible ? 'Tutup Form' : '+ Tambah Jaring'}
      </button>
    </div>

    ${formVisible ? `
      <form id="jaring-form" class="glass-panel module-card form-card" autocomplete="off">
        <div class="card-header-inline">
          <h4>${editingItem ? `Edit Jaring (${escapeHtml(editingItem.id)})` : 'Tambah Master Jaring Baru'}</h4>
          ${editingItem ? '<span class="badge badge-warn">Mode Edit</span>' : ''}
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label for="jaring-kode">Kode Jaring <span class="req">*</span></label>
            <input
              id="jaring-kode"
              class="form-control"
              type="text"
              placeholder="Contoh: 101"
              value="${escapeHtml(editingItem ? editingItem.kode : '')}"
              required
            />
          </div>
          <div class="form-group">
            <label for="jaring-ukuran">Ukuran (Inci) <span class="req">*</span></label>
            <select id="jaring-ukuran" class="form-control" required>
              ${UKURAN_OPTIONS.map((uk) => {
                const selected = (editingItem ? String(editingItem.ukuran) : '1.75') === uk ? ' selected' : '';
                return `<option value="${uk}"${selected}>${uk} inci (${formatRupiah(tarifDefault[uk] || 0)}/hari)</option>`;
              }).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="jaring-kondisi">Status / Kondisi <span class="req">*</span></label>
            <select id="jaring-kondisi" class="form-control" required>
              ${KONDISI_OPTIONS.map((k) => {
                const selected = (editingItem ? editingItem.kondisi : 'Ready') === k ? ' selected' : '';
                return `<option value="${k}"${selected}>${k}</option>`;
              }).join('')}
            </select>
          </div>
          <div class="form-group">
            <label for="jaring-catatan">Catatan</label>
            <input
              id="jaring-catatan"
              class="form-control"
              type="text"
              placeholder="Opsional, misal: baru dijahit / robek ringan"
              value="${escapeHtml(editingItem ? editingItem.catatan : '')}"
            />
          </div>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn btn-accent">
            ${editingItem ? 'Simpan Perubahan' : 'Simpan Jaring'}
          </button>
          <button id="btn-cancel-jaring" type="button" class="btn btn-ghost">Batal</button>
        </div>
      </form>
    ` : ''}

    <div class="glass-panel module-card table-card">
      ${filtered.length === 0 ? `
        <div class="empty-state">
          <p>${list.length === 0 ? 'Belum ada data Master Jaring. Klik "+ Tambah Jaring" untuk memulai.' : 'Tidak ada jaring yang cocok dengan filter.'}</p>
        </div>
      ` : `
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Kode</th>
                <th>Ukuran</th>
                <th>Tarif/Hari</th>
                <th>Status</th>
                <th>Catatan</th>
                <th class="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map((item) => `
                <tr>
                  <td><code>${escapeHtml(item.id)}</code></td>
                  <td><strong>${escapeHtml(item.kode)}</strong></td>
                  <td>${escapeHtml(item.ukuran)} inci</td>
                  <td>${formatRupiah(tarifDefault[String(item.ukuran)] || 0)}</td>
                  <td><span class="badge ${getKondisiBadgeClass(item.kondisi)}">${escapeHtml(item.kondisi)}</span></td>
                  <td class="text-muted-cell">${escapeHtml(item.catatan || '—')}</td>
                  <td class="text-right">
                    <div class="row-actions">
                      <button class="btn btn-secondary btn-xs" type="button" data-action="edit-jaring" data-id="${escapeHtml(item.id)}">Edit</button>
                      ${item.kondisi !== 'Disewa' ? `
                        <button
                          class="btn btn-ghost btn-xs"
                          type="button"
                          data-action="toggle-rusak"
                          data-id="${escapeHtml(item.id)}"
                          title="${item.kondisi === 'Rusak' ? 'Tandai Ready' : 'Tandai Rusak'}"
                        >
                          ${item.kondisi === 'Rusak' ? 'Pulihkan' : 'Rusak'}
                        </button>
                      ` : ''}
                      <button class="btn btn-danger btn-xs" type="button" data-action="delete-jaring" data-id="${escapeHtml(item.id)}">Hapus</button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

function renderPenyewaSection(db) {
  const list = Array.isArray(db.penyewa) ? db.penyewa : [];
  const searchLower = state.filterPenyewa.search.trim().toLowerCase();

  const filtered = list.filter((item) => {
    if (!searchLower) return true;
    return (
      String(item.nama || '').toLowerCase().includes(searchLower) ||
      String(item.noHp || '').toLowerCase().includes(searchLower) ||
      String(item.alamat || '').toLowerCase().includes(searchLower) ||
      String(item.id || '').toLowerCase().includes(searchLower)
    );
  });

  const editingItem = state.editingPenyewaId
    ? list.find((p) => p.id === state.editingPenyewaId) || null
    : null;

  const formVisible = state.showPenyewaForm || Boolean(editingItem);

  return `
    <div class="toolbar-row">
      <div class="toolbar-filters">
        <input
          id="penyewa-search"
          class="form-control"
          type="search"
          placeholder="Cari nama, no. HP, atau alamat penyewa..."
          value="${escapeHtml(state.filterPenyewa.search)}"
        />
      </div>
      <button id="btn-toggle-penyewa-form" class="btn btn-primary" type="button">
        ${formVisible ? 'Tutup Form' : '+ Tambah Penyewa'}
      </button>
    </div>

    ${formVisible ? `
      <form id="penyewa-form" class="glass-panel module-card form-card" autocomplete="off">
        <div class="card-header-inline">
          <h4>${editingItem ? `Edit Penyewa (${escapeHtml(editingItem.id)})` : 'Tambah Data Penyewa Baru'}</h4>
          ${editingItem ? '<span class="badge badge-warn">Mode Edit</span>' : ''}
        </div>
        <div class="form-grid">
          <div class="form-group">
            <label for="penyewa-nama">Nama Lengkap <span class="req">*</span></label>
            <input
              id="penyewa-nama"
              class="form-control"
              type="text"
              placeholder="Contoh: Budi Santoso"
              value="${escapeHtml(editingItem ? editingItem.nama : '')}"
              required
            />
          </div>
          <div class="form-group">
            <label for="penyewa-hp">Nomor HP / WhatsApp</label>
            <input
              id="penyewa-hp"
              class="form-control"
              type="tel"
              placeholder="Contoh: 08123456789"
              value="${escapeHtml(editingItem ? editingItem.noHp : '')}"
            />
          </div>
          <div class="form-group form-group-wide">
            <label for="penyewa-alamat">Alamat / Blok Tambak</label>
            <input
              id="penyewa-alamat"
              class="form-control"
              type="text"
              placeholder="Contoh: Tambak Blok Utara"
              value="${escapeHtml(editingItem ? editingItem.alamat : '')}"
            />
          </div>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn btn-accent">
            ${editingItem ? 'Simpan Perubahan' : 'Simpan Penyewa'}
          </button>
          <button id="btn-cancel-penyewa" type="button" class="btn btn-ghost">Batal</button>
        </div>
      </form>
    ` : ''}

    <div class="glass-panel module-card table-card">
      ${filtered.length === 0 ? `
        <div class="empty-state">
          <p>${list.length === 0 ? 'Belum ada data penyewa. Klik "+ Tambah Penyewa" untuk menambahkan.' : 'Tidak ada penyewa yang cocok dengan pencarian.'}</p>
        </div>
      ` : `
        <div class="table-responsive">
          <table class="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Nama Penyewa</th>
                <th>No. HP</th>
                <th>Alamat / Blok</th>
                <th class="text-right">Aksi</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map((item) => `
                <tr>
                  <td><code>${escapeHtml(item.id)}</code></td>
                  <td><strong>${escapeHtml(item.nama)}</strong></td>
                  <td>${escapeHtml(item.noHp || '—')}</td>
                  <td class="text-muted-cell">${escapeHtml(item.alamat || '—')}</td>
                  <td class="text-right">
                    <div class="row-actions">
                      <button class="btn btn-secondary btn-xs" type="button" data-action="edit-penyewa" data-id="${escapeHtml(item.id)}">Edit</button>
                      <button class="btn btn-danger btn-xs" type="button" data-action="delete-penyewa" data-id="${escapeHtml(item.id)}">Hapus</button>
                    </div>
                  </td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `}
    </div>
  `;
}

export function renderMaster() {
  const container = document.getElementById('view-master');
  const db = getDB();
  if (!container || !db) return;

  const jaringCount = Array.isArray(db.masterJaring) ? db.masterJaring.length : 0;
  const penyewaCount = Array.isArray(db.penyewa) ? db.penyewa.length : 0;

  container.innerHTML = `
    <div class="module-shell">
      <div class="subtab-bar glass-panel" role="tablist" aria-label="Kategori Master Data">
        <button
          class="subtab-btn ${state.activeSubTab === 'jaring' ? 'active' : ''}"
          type="button"
          data-subtab="jaring"
          role="tab"
          aria-selected="${state.activeSubTab === 'jaring'}"
        >
          Master Jaring <span class="pill-count">${jaringCount}</span>
        </button>
        <button
          class="subtab-btn ${state.activeSubTab === 'penyewa' ? 'active' : ''}"
          type="button"
          data-subtab="penyewa"
          role="tab"
          aria-selected="${state.activeSubTab === 'penyewa'}"
        >
          Data Penyewa <span class="pill-count">${penyewaCount}</span>
        </button>
      </div>

      <div class="module-content">
        ${state.activeSubTab === 'jaring' ? renderJaringSection(db) : renderPenyewaSection(db)}
      </div>
    </div>
  `;

  bindMasterEvents(container);
}

function bindMasterEvents(container) {
  // Subtab switcher
  container.querySelectorAll('[data-subtab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeSubTab = btn.dataset.subtab;
      renderMaster();
    });
  });

  if (state.activeSubTab === 'jaring') {
    bindJaringEvents(container);
  } else {
    bindPenyewaEvents(container);
  }
}

function bindJaringEvents(container) {
  const searchInput = container.querySelector('#jaring-search');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      state.filterJaring.search = e.target.value;
      renderMaster();
      const restored = document.getElementById('jaring-search');
      if (restored) {
        restored.focus();
        restored.setSelectionRange(restored.value.length, restored.value.length);
      }
    });
  }

  const ukuranSelect = container.querySelector('#jaring-filter-ukuran');
  if (ukuranSelect) {
    ukuranSelect.addEventListener('change', (e) => {
      state.filterJaring.ukuran = e.target.value;
      renderMaster();
    });
  }

  const kondisiSelect = container.querySelector('#jaring-filter-kondisi');
  if (kondisiSelect) {
    kondisiSelect.addEventListener('change', (e) => {
      state.filterJaring.kondisi = e.target.value;
      renderMaster();
    });
  }

  const toggleBtn = container.querySelector('#btn-toggle-jaring-form');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      if (state.editingJaringId || state.showJaringForm) {
        state.editingJaringId = null;
        state.showJaringForm = false;
      } else {
        state.showJaringForm = true;
      }
      renderMaster();
    });
  }

  const cancelBtn = container.querySelector('#btn-cancel-jaring');
  if (cancelBtn) {
    cancelBtn.addEventListener('click', () => {
      state.editingJaringId = null;
      state.showJaringForm = false;
      renderMaster();
    });
  }

  const form = container.querySelector('#jaring-form');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const db = getDB();
      if (!db) return;

      const kode = container.querySelector('#jaring-kode').value.trim();
      const ukuran = container.querySelector('#jaring-ukuran').value;
      const kondisi = container.querySelector('#jaring-kondisi').value;
      const catatan = container.querySelector('#jaring-catatan').value.trim();

      if (!kode) {
        callbacks.showToast('Kode jaring wajib diisi.', 'err');
        return;
      }

      const duplicate = db.masterJaring.find(
        (j) => String(j.kode).toLowerCase() === kode.toLowerCase() && j.id !== state.editingJaringId
      );
      if (duplicate) {
        callbacks.showToast(`Kode jaring "${kode}" sudah digunakan (${duplicate.id}).`, 'err');
        return;
      }

      if (state.editingJaringId) {
        const idx = db.masterJaring.findIndex((j) => j.id === state.editingJaringId);
        if (idx !== -1) {
          db.masterJaring[idx] = {
            ...db.masterJaring[idx],
            kode,
            ukuran,
            kondisi,
            catatan
          };
          state.editingJaringId = null;
          state.showJaringForm = false;
          await persistChanges(`Jaring ${kode} berhasil diperbarui.`);
          renderMaster();
        }
      } else {
        const newItem = {
          id: generateNextId(db.masterJaring, 'JRG'),
          kode,
          ukuran,
          kondisi,
          catatan
        };
        db.masterJaring.push(newItem);
        state.showJaringForm = false;
        await persistChanges(`Jaring ${kode} (${newItem.id}) berhasil ditambahkan.`);
        renderMaster();
      }
    });
  }

  container.querySelectorAll('[data-action="edit-jaring"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.editingJaringId = btn.dataset.id;
      state.showJaringForm = true;
      renderMaster();
    });
  });

  container.querySelectorAll('[data-action="toggle-rusak"]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const db = getDB();
      const item = db?.masterJaring.find((j) => j.id === btn.dataset.id);
      if (!item || item.kondisi === 'Disewa') return;

      item.kondisi = item.kondisi === 'Rusak' ? 'Ready' : 'Rusak';
      await persistChanges(`Status jaring ${item.kode} diubah menjadi ${item.kondisi}.`);
      renderMaster();
    });
  });

  container.querySelectorAll('[data-action="delete-jaring"]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const db = getDB();
      if (!db) return;
      const item = db.masterJaring.find((j) => j.id === btn.dataset.id);
      if (!item) return;

      if (item.kondisi === 'Disewa') {
        callbacks.showToast(`Jaring ${item.kode} sedang disewa dan tidak dapat dihapus.`, 'err');
        return;
      }

      if (!window.confirm(`Hapus jaring kode "${item.kode}" (${item.id})?`)) return;

      db.masterJaring = db.masterJaring.filter((j) => j.id !== item.id);
      if (state.editingJaringId === item.id) {
        state.editingJaringId = null;
        state.showJaringForm = false;
      }
      await persistChanges(`Jaring ${item.kode} berhasil dihapus.`);
      renderMaster();
    });
  });
}

function bindPenyewaEvents(container) {
  const searchInput = container.querySelector('#penyewa-search');
  if (searchInput) {
    searchInput.addEventListener('input', (e) => {
      state.filterPenyewa.search = e.target.value;
      renderMaster();
      const restored = document.getElementById('penyewa-search');
      if (restored) {
        restored.focus();
        restored.setSelectionRange(restored.value.length, restored.value.length);
      }
    });
  }

  const toggleBtn = container.querySelector('#btn-toggle-penyewa-form');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      if (state.editingPenyewaId || state.showPenyewaForm) {
        state.editingPenyewaId = null;
        state.showPenyewaForm = false;
      } else {
        state.showPenyewaForm = true;
      }
      renderMaster();
    });
  }

  const cancelBtn = container.querySelector('#btn-cancel-penyewa');
  if (cancelBtn) {
    cancelBtn.addEventListener('click', () => {
      state.editingPenyewaId = null;
      state.showPenyewaForm = false;
      renderMaster();
    });
  }

  const form = container.querySelector('#penyewa-form');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const db = getDB();
      if (!db) return;

      const nama = container.querySelector('#penyewa-nama').value.trim();
      const noHp = container.querySelector('#penyewa-hp').value.trim();
      const alamat = container.querySelector('#penyewa-alamat').value.trim();

      if (!nama) {
        callbacks.showToast('Nama penyewa wajib diisi.', 'err');
        return;
      }

      if (state.editingPenyewaId) {
        const idx = db.penyewa.findIndex((p) => p.id === state.editingPenyewaId);
        if (idx !== -1) {
          db.penyewa[idx] = {
            ...db.penyewa[idx],
            nama,
            noHp,
            alamat
          };
          state.editingPenyewaId = null;
          state.showPenyewaForm = false;
          await persistChanges(`Data penyewa "${nama}" berhasil diperbarui.`);
          renderMaster();
        }
      } else {
        const newPenyewa = {
          id: generateNextId(db.penyewa, 'PNY'),
          nama,
          noHp,
          alamat
        };
        db.penyewa.push(newPenyewa);
        state.showPenyewaForm = false;
        await persistChanges(`Penyewa "${nama}" (${newPenyewa.id}) berhasil ditambahkan.`);
        renderMaster();
      }
    });
  }

  container.querySelectorAll('[data-action="edit-penyewa"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.editingPenyewaId = btn.dataset.id;
      state.showPenyewaForm = true;
      renderMaster();
    });
  });

  container.querySelectorAll('[data-action="delete-penyewa"]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const db = getDB();
      if (!db) return;
      const item = db.penyewa.find((p) => p.id === btn.dataset.id);
      if (!item) return;

      const hasActiveRental = Array.isArray(db.transaksi) && db.transaksi.some(
        (trx) => trx.penyewaId === item.id && trx.statusSewa === 'Disewa'
      );
      if (hasActiveRental) {
        callbacks.showToast(`Penyewa "${item.nama}" masih memiliki sewa aktif.`, 'err');
        return;
      }

      if (!window.confirm(`Hapus penyewa "${item.nama}" (${item.id})?`)) return;

      db.penyewa = db.penyewa.filter((p) => p.id !== item.id);
      if (state.editingPenyewaId === item.id) {
        state.editingPenyewaId = null;
        state.showPenyewaForm = false;
      }
      await persistChanges(`Penyewa "${item.nama}" berhasil dihapus.`);
      renderMaster();
    });
  });
}

export function initMaster(options = {}) {
  callbacks = {
    onDataChange: options.onDataChange || (() => {}),
    showToast: options.showToast || (() => {})
  };
  renderMaster();
}
