/**
 * settings.js — Pengaturan Tarif Sewa per Ukuran, Ubah PIN 6-Digit,
 * dan Konfigurasi Bot Token + Chat ID Telegram.
 */

import { getDB, saveDB, getStorageInfo } from './db.js';

const UKURAN_OPTIONS = ['1.75', '2', '2.5', '3', '4'];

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

async function persistSettings(successMessage) {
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

export function renderSettings() {
  const container = document.getElementById('view-settings');
  const db = getDB();
  if (!container || !db) return;

  const tarifDefault = db.settings?.tarifDefault || {};
  const satuanWaktu = db.settings?.satuanWaktu || 'hari';
  const telegram = db.settings?.telegram || { botToken: '', chatId: '' };

  container.innerHTML = `
    <div class="settings-grid">
      <!-- 1. Pengaturan Tarif Sewa -->
      <form id="settings-tarif-form" class="glass-panel module-card" autocomplete="off">
        <div class="card-header-inline">
          <div>
            <h4>Tarif Sewa per Ukuran</h4>
            <p class="card-subtitle">Atur harga sewa default per ukuran jaring (Rp / ${escapeHtml(satuanWaktu)}).</p>
          </div>
        </div>

        <div class="tarif-list">
          ${UKURAN_OPTIONS.map((uk) => `
            <div class="tarif-row">
              <label for="tarif-${uk.replace('.', '_')}">Ukuran <strong>${uk} inci</strong></label>
              <div class="input-prefix-wrap">
                <span class="input-prefix">Rp</span>
                <input
                  id="tarif-${uk.replace('.', '_')}"
                  data-ukuran="${uk}"
                  class="form-control tarif-input"
                  type="number"
                  min="0"
                  step="500"
                  value="${Number(tarifDefault[uk] ?? 0)}"
                  required
                />
              </div>
            </div>
          `).join('')}
        </div>

        <div class="form-group" style="margin-top: 12px;">
          <label for="settings-satuan-waktu">Satuan Waktu Sewa</label>
          <input
            id="settings-satuan-waktu"
            class="form-control"
            type="text"
            value="${escapeHtml(satuanWaktu)}"
            placeholder="hari"
            required
          />
        </div>

        <div class="form-actions">
          <button type="submit" class="btn btn-primary">Simpan Tarif</button>
        </div>
      </form>

      <!-- 2. Ubah PIN 6-Digit -->
      <form id="settings-pin-form" class="glass-panel module-card" autocomplete="off">
        <div class="card-header-inline">
          <div>
            <h4>Keamanan PIN (6-Digit)</h4>
            <p class="card-subtitle">PIN digunakan untuk membuka aplikasi pada layar awal.</p>
          </div>
        </div>

        <div class="form-stack">
          <div class="form-group">
            <label for="pin-lama">PIN Lama</label>
            <input
              id="pin-lama"
              class="form-control"
              type="password"
              inputmode="numeric"
              pattern="[0-9]{6}"
              maxlength="6"
              placeholder="••••••"
              required
            />
          </div>
          <div class="form-group">
            <label for="pin-baru">PIN Baru (6 angka)</label>
            <input
              id="pin-baru"
              class="form-control"
              type="password"
              inputmode="numeric"
              pattern="[0-9]{6}"
              maxlength="6"
              placeholder="••••••"
              required
            />
          </div>
          <div class="form-group">
            <label for="pin-konfirmasi">Konfirmasi PIN Baru</label>
            <input
              id="pin-konfirmasi"
              class="form-control"
              type="password"
              inputmode="numeric"
              pattern="[0-9]{6}"
              maxlength="6"
              placeholder="••••••"
              required
            />
          </div>
        </div>

        <div class="form-actions">
          <button type="submit" class="btn btn-accent">Ubah PIN</button>
        </div>
      </form>

      <!-- 3. Konfigurasi Bot Telegram -->
      <form id="settings-telegram-form" class="glass-panel module-card settings-card-wide" autocomplete="off">
        <div class="card-header-inline">
          <div>
            <h4>Integrasi Bot Telegram</h4>
            <p class="card-subtitle">Koneksi internet hanya dipanggil saat Anda menekan tombol kirim notifikasi secara manual.</p>
          </div>
        </div>

        <div class="form-grid">
          <div class="form-group">
            <label for="telegram-bot-token">Bot Token</label>
            <div class="input-action-wrap">
              <input
                id="telegram-bot-token"
                class="form-control"
                type="password"
                placeholder="123456789:ABCdefGHIjklMNO..."
                value="${escapeHtml(telegram.botToken || '')}"
              />
              <button id="btn-toggle-tg-token" class="btn btn-ghost btn-sm" type="button">Lihat</button>
            </div>
          </div>

          <div class="form-group">
            <label for="telegram-chat-id">Chat ID</label>
            <input
              id="telegram-chat-id"
              class="form-control"
              type="text"
              placeholder="Contoh: -1001234567890 atau 123456789"
              value="${escapeHtml(telegram.chatId || '')}"
            />
          </div>
        </div>

        <div class="form-actions">
          <button type="submit" class="btn btn-primary">Simpan Konfigurasi Telegram</button>
          <button id="btn-test-telegram" type="button" class="btn btn-secondary">Tes Kirim Pesan</button>
        </div>
      </form>
    </div>
  `;

  bindSettingsEvents(container);
}

function bindSettingsEvents(container) {
  // 1. Simpan Tarif
  const tarifForm = container.querySelector('#settings-tarif-form');
  if (tarifForm) {
    tarifForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const db = getDB();
      if (!db) return;

      const updatedTarif = {};
      const inputs = tarifForm.querySelectorAll('.tarif-input');
      for (const input of inputs) {
        const ukuran = input.dataset.ukuran;
        const val = Number(input.value);
        if (!Number.isFinite(val) || val < 0) {
          callbacks.showToast(`Tarif untuk ukuran ${ukuran} inci tidak valid.`, 'err');
          return;
        }
        updatedTarif[ukuran] = Math.round(val);
      }

      const satuanWaktu = container.querySelector('#settings-satuan-waktu').value.trim() || 'hari';

      db.settings.tarifDefault = {
        ...db.settings.tarifDefault,
        ...updatedTarif
      };
      db.settings.satuanWaktu = satuanWaktu;

      await persistSettings('Tarif sewa berhasil disimpan.');
      renderSettings();
    });
  }

  // 2. Ubah PIN
  const pinForm = container.querySelector('#settings-pin-form');
  if (pinForm) {
    pinForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const db = getDB();
      if (!db) return;

      const pinLama = container.querySelector('#pin-lama').value.trim();
      const pinBaru = container.querySelector('#pin-baru').value.trim();
      const pinKonfirmasi = container.querySelector('#pin-konfirmasi').value.trim();

      if (pinLama !== String(db.settings.pin || '123456')) {
        callbacks.showToast('PIN lama tidak sesuai.', 'err');
        return;
      }

      if (!/^\d{6}$/.test(pinBaru)) {
        callbacks.showToast('PIN baru harus terdiri dari 6 digit angka.', 'err');
        return;
      }

      if (pinBaru !== pinKonfirmasi) {
        callbacks.showToast('Konfirmasi PIN baru tidak cocok.', 'err');
        return;
      }

      db.settings.pin = pinBaru;
      await persistSettings('PIN keamanan 6-digit berhasil diperbarui.');
      pinForm.reset();
    });
  }

  // 3. Telegram Config
  const toggleTokenBtn = container.querySelector('#btn-toggle-tg-token');
  const tokenInput = container.querySelector('#telegram-bot-token');
  if (toggleTokenBtn && tokenInput) {
    toggleTokenBtn.addEventListener('click', () => {
      const isHidden = tokenInput.type === 'password';
      tokenInput.type = isHidden ? 'text' : 'password';
      toggleTokenBtn.textContent = isHidden ? 'Sembunyi' : 'Lihat';
    });
  }

  const tgForm = container.querySelector('#settings-telegram-form');
  if (tgForm) {
    tgForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const db = getDB();
      if (!db) return;

      const botToken = container.querySelector('#telegram-bot-token').value.trim();
      const chatId = container.querySelector('#telegram-chat-id').value.trim();

      db.settings.telegram = {
        botToken,
        chatId
      };

      await persistSettings('Konfigurasi Bot Telegram berhasil disimpan.');
    });
  }

  const testTgBtn = container.querySelector('#btn-test-telegram');
  if (testTgBtn) {
    testTgBtn.addEventListener('click', async () => {
      const botToken = container.querySelector('#telegram-bot-token').value.trim();
      const chatId = container.querySelector('#telegram-chat-id').value.trim();

      if (!botToken || !chatId) {
        callbacks.showToast('Isi Bot Token dan Chat ID terlebih dahulu.', 'err');
        return;
      }

      testTgBtn.disabled = true;
      testTgBtn.textContent = 'Mengirim...';

      try {
        const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: chatId,
            text: '✅ Tes koneksi Sewa Jaring Tambak berhasil!'
          })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.description || `HTTP ${res.status}`);
        }
        callbacks.showToast('Pesan tes Telegram berhasil terkirim!', 'ok');
      } catch (err) {
        callbacks.showToast(`Gagal mengirim ke Telegram: ${err.message}`, 'err');
      } finally {
        testTgBtn.disabled = false;
        testTgBtn.textContent = 'Tes Kirim Pesan';
      }
    });
  }
}

export function initSettings(options = {}) {
  callbacks = {
    onDataChange: options.onDataChange || (() => {}),
    showToast: options.showToast || (() => {})
  };
  renderSettings();
}
