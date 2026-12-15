/**
 * db.js — Penyimpanan Lokal JSON (File System Access API + Fallback Upload/Download)
 * Mengelola state memory dan sinkronisasi otomatis ke db_sewa_jaring.json.
 */

export const DB_FILENAME = 'db_sewa_jaring.json';

function createDefaultDatabase() {
  return {
    meta: {
      appName: 'Sewa Jaring Tambak',
      lastUpdated: new Date().toISOString()
    },
    settings: {
      pin: '123456',
      tarifDefault: {
        '1.75': 15000,
        '2': 15000,
        '2.5': 20000,
        '3': 25000,
        '4': 30000
      },
      satuanWaktu: 'hari',
      telegram: {
        botToken: '',
        chatId: ''
      }
    },
    masterJaring: [],
    penyewa: [],
    transaksi: []
  };
}

const state = {
  db: null,
  mode: 'none', // 'none' | 'fsa' | 'fallback'
  dirHandle: null,
  fileHandle: null,
  folderName: '',
  fileName: DB_FILENAME
};

/**
 * Cek apakah browser mendukung File System Access API (showDirectoryPicker).
 */
export function isFileSystemSupported() {
  return typeof window.showDirectoryPicker === 'function';
}

/**
 * Mengembalikan referensi state database aktif di memori.
 */
export function getDB() {
  return state.db;
}

/**
 * Mengembalikan info status koneksi penyimpanan saat ini.
 */
export function getStorageInfo() {
  return {
    connected: state.db !== null && state.mode !== 'none',
    mode: state.mode,
    folderName: state.folderName,
    fileName: state.fileName
  };
}

/**
 * Normalisasi struktur JSON agar sesuai skema PROJECT.md.
 */
function normalizeDatabase(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Format JSON tidak valid: root harus berupa objek.');
  }

  const defaults = createDefaultDatabase();
  const rawSettings = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};

  return {
    meta: {
      appName: raw.meta?.appName || defaults.meta.appName,
      lastUpdated: raw.meta?.lastUpdated || defaults.meta.lastUpdated
    },
    settings: {
      pin: typeof rawSettings.pin === 'string' && /^\d{6}$/.test(rawSettings.pin)
        ? rawSettings.pin
        : defaults.settings.pin,
      tarifDefault: {
        ...defaults.settings.tarifDefault,
        ...(rawSettings.tarifDefault && typeof rawSettings.tarifDefault === 'object'
          ? rawSettings.tarifDefault
          : {})
      },
      satuanWaktu: rawSettings.satuanWaktu || defaults.settings.satuanWaktu,
      telegram: {
        botToken: rawSettings.telegram?.botToken || '',
        chatId: rawSettings.telegram?.chatId || ''
      }
    },
    masterJaring: Array.isArray(raw.masterJaring) ? raw.masterJaring : [],
    penyewa: Array.isArray(raw.penyewa) ? raw.penyewa : [],
    transaksi: Array.isArray(raw.transaksi) ? raw.transaksi : []
  };
}

/**
 * Menulis state.db ke FileSystemFileHandle (mode 'fsa').
 */
async function writeToFileHandle() {
  if (!state.fileHandle || !state.db) return false;
  const writable = await state.fileHandle.createWritable();
  await writable.write(JSON.stringify(state.db, null, 2));
  await writable.close();
  return true;
}

/**
 * Meminta akses folder lokal menggunakan File System Access API.
 * Membaca db_sewa_jaring.json jika sudah ada, atau membuatnya otomatis jika belum ada.
 */
export async function connectLocalFolder() {
  if (!isFileSystemSupported()) {
    throw new Error('Browser tidak mendukung File System Access API.');
  }

  const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
  let fileHandle;
  let createdNew = false;

  try {
    fileHandle = await dirHandle.getFileHandle(DB_FILENAME, { create: false });
  } catch (err) {
    if (err.name === 'NotFoundError') {
      fileHandle = await dirHandle.getFileHandle(DB_FILENAME, { create: true });
      createdNew = true;
    } else {
      throw err;
    }
  }

  state.dirHandle = dirHandle;
  state.fileHandle = fileHandle;
  state.folderName = dirHandle.name;
  state.fileName = DB_FILENAME;
  state.mode = 'fsa';

  if (createdNew) {
    state.db = createDefaultDatabase();
    await writeToFileHandle();
  } else {
    const file = await fileHandle.getFile();
    const text = (await file.text()).trim();
    if (!text) {
      state.db = createDefaultDatabase();
      await writeToFileHandle();
    } else {
      state.db = normalizeDatabase(JSON.parse(text));
    }
  }

  return { createdNew, info: getStorageInfo() };
}

/**
 * Fallback: Muat database dari file .json yang dipilih pengguna.
 */
export async function importJSONFile(file) {
  if (!file) {
    throw new Error('Tidak ada file yang dipilih.');
  }

  const text = await file.text();
  const parsed = JSON.parse(text);

  state.db = normalizeDatabase(parsed);
  state.mode = 'fallback';
  state.dirHandle = null;
  state.fileHandle = null;
  state.folderName = '';
  state.fileName = file.name || DB_FILENAME;

  return getStorageInfo();
}

/**
 * Fallback: Buat database baru di memori (untuk perangkat tanpa showDirectoryPicker).
 */
export function initFallbackDatabase() {
  state.db = createDefaultDatabase();
  state.mode = 'fallback';
  state.dirHandle = null;
  state.fileHandle = null;
  state.folderName = '';
  state.fileName = DB_FILENAME;

  return getStorageInfo();
}

/**
 * Auto-save: Memperbarui timestamp dan menimpa db_sewa_jaring.json jika mode 'fsa'.
 */
export async function saveDB() {
  if (!state.db) return false;
  state.db.meta.lastUpdated = new Date().toISOString();

  if (state.mode === 'fsa' && state.fileHandle) {
    await writeToFileHandle();
    return true;
  }

  return false;
}

/**
 * Fallback / Backup: Mengunduh state database aktif sebagai file db_sewa_jaring.json.
 */
export function downloadJSON() {
  if (!state.db) {
    throw new Error('Database belum dimuat.');
  }

  state.db.meta.lastUpdated = new Date().toISOString();
  const jsonText = JSON.stringify(state.db, null, 2);
  const blob = new Blob([jsonText], { type: 'application/json' });
  const url = URL.createObjectURL(blob);

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = DB_FILENAME;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/**
 * Verifikasi PIN 6-digit terhadap settings.pin di database aktif.
 */
export function verifyPin(inputPin) {
  if (!state.db) return false;
  const savedPin = state.db.settings?.pin || '123456';
  return String(inputPin).trim() === String(savedPin);
}
