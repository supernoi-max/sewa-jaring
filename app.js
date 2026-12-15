/**
 * app.js — Entry point, Gatekeeper (koneksi folder/file & PIN 6-digit),
 * router tab, tema Dark/Light, dan integrasi modul.
 */

import {
  isFileSystemSupported,
  connectLocalFolder,
  importJSONFile,
  initFallbackDatabase,
  getDB,
  getStorageInfo,
  downloadJSON,
  verifyPin
} from './db.js';
import { initMaster, renderMaster } from './master.js';
import { initSettings, renderSettings } from './settings.js';
import { initDashboard, renderDashboard } from './dashboard.js';
import { initTransaksi, renderTransaksi } from './transaksi.js';

const THEME_KEY = 'sewa_jaring_theme';
const TAB_TITLES = {
  dashboard: 'Dashboard',
  transaksi: 'Transaksi Sewa',
  master: 'Master Data',
  settings: 'Pengaturan'
};

let activeTab = 'dashboard';

export function showToast(message, type = 'ok') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 3400);
}

function applyTheme(theme) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // Ignore storage errors in restricted environments
  }
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'dark';
  applyTheme(current === 'dark' ? 'light' : 'dark');
}

function enablePinControls(enabled) {
  const pinInput = document.getElementById('pin-input');
  const toggleBtn = document.getElementById('btn-toggle-pin');
  const submitBtn = document.getElementById('btn-verify-pin');

  if (pinInput) pinInput.disabled = !enabled;
  if (toggleBtn) toggleBtn.disabled = !enabled;
  if (submitBtn) submitBtn.disabled = !enabled;
  if (enabled && pinInput) pinInput.focus();
}

function updateDbStatusUI() {
  const info = getStorageInfo();
  const statusBox = document.getElementById('db-status-box');
  const statusText = document.getElementById('db-status-text');
  const syncPill = document.getElementById('sidebar-sync-pill');
  const syncText = document.getElementById('sidebar-sync-text');
  const topbarBadge = document.getElementById('topbar-db-badge');

  if (statusBox && statusText) {
    statusBox.classList.remove('status-disconnected', 'status-connected', 'status-fallback');
    if (!info.connected) {
      statusBox.classList.add('status-disconnected');
      statusText.textContent = 'Belum terhubung ke folder atau file database.';
    } else if (info.mode === 'fsa') {
      statusBox.classList.add('status-connected');
      statusText.textContent = `Terhubung: ${info.folderName}/${info.fileName} (Auto-Save)`;
    } else {
      statusBox.classList.add('status-fallback');
      statusText.textContent = `Mode Fallback: ${info.fileName} (Memori Lokal)`;
    }
  }

  if (syncPill && syncText) {
    syncPill.classList.remove('status-connected', 'status-fallback');
    if (info.mode === 'fsa') {
      syncPill.classList.add('status-connected');
      syncText.textContent = `Auto-Save (${info.folderName})`;
    } else {
      syncPill.classList.add('status-fallback');
      syncText.textContent = 'Fallback (Memori)';
    }
  }

  if (topbarBadge) {
    topbarBadge.classList.remove('badge-info', 'badge-ok', 'badge-warn');
    if (info.mode === 'fsa') {
      topbarBadge.classList.add('badge-ok');
      topbarBadge.textContent = `Auto-Save: ${info.folderName}`;
    } else {
      topbarBadge.classList.add('badge-warn');
      topbarBadge.textContent = 'Mode Fallback';
    }
  }
}

function updatePinDots(value) {
  const dots = document.querySelectorAll('#pin-dots span');
  dots.forEach((dot, idx) => {
    dot.classList.toggle('filled', idx < value.length);
  });
}

function updateFoundationSummary() {
  const summaryEl = document.getElementById('foundation-summary');
  const db = getDB();
  if (!summaryEl || !db) return;

  const jaring = Array.isArray(db.masterJaring) ? db.masterJaring : [];
  const penyewa = Array.isArray(db.penyewa) ? db.penyewa : [];
  const transaksi = Array.isArray(db.transaksi) ? db.transaksi : [];
  const readyCount = jaring.filter((j) => j.kondisi === 'Ready').length;

  summaryEl.innerHTML = `
    <div class="summary-tile">
      <small>Total Jaring</small>
      <strong>${jaring.length}</strong>
    </div>
    <div class="summary-tile">
      <small>Jaring Ready</small>
      <strong>${readyCount}</strong>
    </div>
    <div class="summary-tile">
      <small>Total Penyewa</small>
      <strong>${penyewa.length}</strong>
    </div>
    <div class="summary-tile">
      <small>Total Transaksi</small>
      <strong>${transaksi.length}</strong>
    </div>
  `;
}

function switchTab(tabName) {
  if (!TAB_TITLES[tabName]) return;
  activeTab = tabName;

  document.querySelectorAll('.nav-item[data-tab]').forEach((btn) => {
    const isActive = btn.dataset.tab === tabName;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });

  document.querySelectorAll('.tab-view').forEach((view) => {
    const isTarget = view.id === `view-${tabName}`;
    view.classList.toggle('active', isTarget);
    view.hidden = !isTarget;
  });

  const pageTitle = document.getElementById('page-title');
  if (pageTitle) {
    pageTitle.textContent = TAB_TITLES[tabName];
  }

  if (tabName === 'master') renderMaster();
  if (tabName === 'settings') renderSettings();
  if (tabName === 'dashboard') renderDashboard();
  if (tabName === 'transaksi') renderTransaksi();
}

function handleDataChange() {
  updateFoundationSummary();
  renderDashboard();
}

function unlockApplication() {
  const gatekeeper = document.getElementById('gatekeeper-screen');
  const appShell = document.getElementById('app-shell');

  if (gatekeeper) gatekeeper.hidden = true;
  if (appShell) appShell.hidden = false;

  updateDbStatusUI();
  updateFoundationSummary();

  initDashboard({
    onNavigateTab: (tab) => switchTab(tab)
  });
  initMaster({
    onDataChange: handleDataChange,
    showToast
  });
  initSettings({
    onDataChange: handleDataChange,
    showToast
  });
  initTransaksi({
    onDataChange: handleDataChange,
    showToast
  });

  switchTab(activeTab);
}

function lockApplication() {
  const gatekeeper = document.getElementById('gatekeeper-screen');
  const appShell = document.getElementById('app-shell');
  const pinInput = document.getElementById('pin-input');
  const pinError = document.getElementById('pin-error');

  if (appShell) appShell.hidden = true;
  if (gatekeeper) gatekeeper.hidden = false;
  if (pinInput) {
    pinInput.value = '';
    pinInput.focus();
  }
  if (pinError) pinError.hidden = true;
  updatePinDots('');
}

function initGatekeeper() {
  const btnConnect = document.getElementById('btn-connect-folder');
  const fsNote = document.getElementById('fs-support-note');
  const inputImport = document.getElementById('input-import-json');
  const btnFallback = document.getElementById('btn-new-fallback');
  const pinForm = document.getElementById('pin-form');
  const pinInput = document.getElementById('pin-input');
  const btnTogglePin = document.getElementById('btn-toggle-pin');
  const pinError = document.getElementById('pin-error');

  if (!isFileSystemSupported()) {
    if (btnConnect) btnConnect.disabled = true;
    if (fsNote) {
      fsNote.textContent =
        'Browser ini tidak mendukung akses folder langsung. Gunakan "Muat File JSON" atau "Buat Data Baru".';
    }
  }

  if (btnConnect) {
    btnConnect.addEventListener('click', async () => {
      try {
        const { createdNew } = await connectLocalFolder();
        updateDbStatusUI();
        enablePinControls(true);
        showToast(
          createdNew
            ? 'File db_sewa_jaring.json baru berhasil dibuat.'
            : 'Database db_sewa_jaring.json berhasil dimuat.',
          'ok'
        );
      } catch (err) {
        if (err.name !== 'AbortError') {
          showToast(`Gagal menghubungkan folder: ${err.message}`, 'err');
        }
      }
    });
  }

  if (inputImport) {
    inputImport.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        await importJSONFile(file);
        updateDbStatusUI();
        enablePinControls(true);
        showToast(`File "${file.name}" berhasil dimuat.`, 'ok');
      } catch (err) {
        showToast(`Gagal membaca JSON: ${err.message}`, 'err');
      } finally {
        inputImport.value = '';
      }
    });
  }

  if (btnFallback) {
    btnFallback.addEventListener('click', () => {
      initFallbackDatabase();
      updateDbStatusUI();
      enablePinControls(true);
      showToast('Database baru dibuat di memori lokal.', 'warn');
    });
  }

  if (btnTogglePin && pinInput) {
    btnTogglePin.addEventListener('click', () => {
      pinInput.type = pinInput.type === 'password' ? 'text' : 'password';
    });
  }

  if (pinInput) {
    pinInput.addEventListener('input', () => {
      pinInput.value = pinInput.value.replace(/\D/g, '').slice(0, 6);
      updatePinDots(pinInput.value);
      if (pinError) pinError.hidden = true;
    });
  }

  if (pinForm) {
    pinForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const pinVal = pinInput ? pinInput.value.trim() : '';
      if (!/^\d{6}$/.test(pinVal)) {
        if (pinError) {
          pinError.textContent = 'Masukkan tepat 6 digit angka PIN.';
          pinError.hidden = false;
        }
        return;
      }

      if (!verifyPin(pinVal)) {
        if (pinError) {
          pinError.textContent = 'PIN salah. Silakan coba lagi.';
          pinError.hidden = false;
        }
        if (pinInput) {
          pinInput.select();
        }
        return;
      }

      if (pinError) pinError.hidden = true;
      unlockApplication();
      showToast('Selamat datang di Sewa Jaring Tambak!', 'ok');
    });
  }
}

function initAppShell() {
  document.querySelectorAll('.nav-item[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTab(btn.dataset.tab);
    });
  });

  const btnLock = document.getElementById('btn-lock-app');
  if (btnLock) {
    btnLock.addEventListener('click', lockApplication);
  }

  const handleDownload = () => {
    try {
      downloadJSON();
      showToast('Backup db_sewa_jaring.json berhasil diunduh.', 'ok');
    } catch (err) {
      showToast(`Gagal mengunduh JSON: ${err.message}`, 'err');
    }
  };

  document.getElementById('btn-download-json')?.addEventListener('click', handleDownload);
  document.getElementById('btn-download-json-sidebar')?.addEventListener('click', handleDownload);
}

function bootstrap() {
  let savedTheme = 'dark';
  try {
    savedTheme = localStorage.getItem(THEME_KEY) || 'dark';
  } catch {
    savedTheme = 'dark';
  }
  applyTheme(savedTheme);

  document.getElementById('btn-gatekeeper-theme')?.addEventListener('click', toggleTheme);
  document.getElementById('btn-theme-toggle')?.addEventListener('click', toggleTheme);

  initGatekeeper();
  initAppShell();
}

document.addEventListener('DOMContentLoaded', bootstrap);
