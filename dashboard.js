/**
 * dashboard.js — Kalkulasi 6 KPI & Diagram Balok Interaktif (SVG murni tanpa library eksternal)
 * Membandingkan stok Ready, Disewa, dan Rusak untuk setiap ukuran jaring.
 */

import { getDB } from './db.js';

const DEFAULT_UKURAN = ['1.75', '2', '2.5', '3', '4'];

const SERIES_META = [
  { key: 'Ready', label: 'Ready', colorVar: 'var(--status-ok)' },
  { key: 'Disewa', label: 'Disewa', colorVar: 'var(--status-warn)' },
  { key: 'Rusak', label: 'Rusak', colorVar: 'var(--status-err)' }
];

const chartState = {
  visibleSeries: {
    Ready: true,
    Disewa: true,
    Rusak: true
  },
  activeUkuran: null
};

let dashboardCallbacks = {
  onNavigateTab: () => {}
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

/**
 * Menghitung 6 KPI utama dari state database aktif.
 */
export function computeDashboardKPI(db) {
  const jaringList = Array.isArray(db?.masterJaring) ? db.masterJaring : [];
  const penyewaList = Array.isArray(db?.penyewa) ? db.penyewa : [];
  const transaksiList = Array.isArray(db?.transaksi) ? db.transaksi : [];

  let jaringTersedia = 0;
  let jaringDisewa = 0;
  let jaringRusak = 0;

  for (const item of jaringList) {
    if (item?.kondisi === 'Ready') jaringTersedia += 1;
    else if (item?.kondisi === 'Disewa') jaringDisewa += 1;
    else if (item?.kondisi === 'Rusak') jaringRusak += 1;
  }

  let pendapatanLunas = 0;
  let countLunas = 0;
  let belumBayar = 0;
  let countBelumBayar = 0;

  for (const trx of transaksiList) {
    const biaya = Number(trx?.totalBiaya) || 0;
    if (trx?.statusBayar === 'Lunas') {
      pendapatanLunas += biaya;
      countLunas += 1;
    } else {
      belumBayar += biaya;
      countBelumBayar += 1;
    }
  }

  return {
    totalJaring: jaringList.length,
    jaringTersedia,
    jaringDisewa,
    jaringRusak,
    jumlahPenyewa: penyewaList.length,
    pendapatanLunas,
    countLunas,
    belumBayar,
    countBelumBayar
  };
}

/**
 * Mengelompokkan stok Ready, Disewa, dan Rusak berdasarkan ukuran jaring.
 */
export function computeStockByUkuran(db) {
  const jaringList = Array.isArray(db?.masterJaring) ? db.masterJaring : [];
  const tarifKeys = Object.keys(db?.settings?.tarifDefault || {});
  const ukuranSet = new Set([...DEFAULT_UKURAN, ...tarifKeys]);

  for (const item of jaringList) {
    if (item?.ukuran !== undefined && item?.ukuran !== null && String(item.ukuran).trim() !== '') {
      ukuranSet.add(String(item.ukuran).trim());
    }
  }

  const sortedUkuran = Array.from(ukuranSet).sort((a, b) => {
    const numA = parseFloat(a);
    const numB = parseFloat(b);
    if (!Number.isNaN(numA) && !Number.isNaN(numB)) return numA - numB;
    return a.localeCompare(b, 'id');
  });

  const map = new Map();
  for (const ukuran of sortedUkuran) {
    map.set(ukuran, { ukuran, Ready: 0, Disewa: 0, Rusak: 0, total: 0 });
  }

  for (const item of jaringList) {
    const uk = String(item?.ukuran ?? '').trim();
    if (!uk || !map.has(uk)) continue;
    const entry = map.get(uk);
    if (item.kondisi === 'Ready') entry.Ready += 1;
    else if (item.kondisi === 'Disewa') entry.Disewa += 1;
    else if (item.kondisi === 'Rusak') entry.Rusak += 1;
    entry.total += 1;
  }

  return Array.from(map.values());
}

function renderKPICards(kpi) {
  const cards = [
    {
      id: 'kpi-ready',
      label: 'Jaring Tersedia',
      value: String(kpi.jaringTersedia),
      sub: `dari ${kpi.totalJaring} total jaring`,
      tone: 'ok',
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`
    },
    {
      id: 'kpi-disewa',
      label: 'Disewa',
      value: String(kpi.jaringDisewa),
      sub: kpi.totalJaring > 0
        ? `${Math.round((kpi.jaringDisewa / kpi.totalJaring) * 100)}% utilitas aktif`
        : 'Belum ada stok',
      tone: 'warn',
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/></svg>`
    },
    {
      id: 'kpi-rusak',
      label: 'Rusak',
      value: String(kpi.jaringRusak),
      sub: kpi.jaringRusak > 0 ? 'Perlu perbaikan / afkir' : 'Semua jaring layak',
      tone: 'err',
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m10.29 3.86-8.48 14.7A2 2 0 0 0 3.53 21h16.94a2 2 0 0 0 1.72-2.44l-8.48-14.7a2 2 0 0 0-3.42 0z"/><path d="M12 9v4M12 17h.01"/></svg>`
    },
    {
      id: 'kpi-penyewa',
      label: 'Jumlah Penyewa',
      value: String(kpi.jumlahPenyewa),
      sub: 'Pelanggan terdaftar',
      tone: 'info',
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>`
    },
    {
      id: 'kpi-lunas',
      label: 'Pendapatan Lunas',
      value: formatRupiah(kpi.pendapatanLunas),
      sub: `${kpi.countLunas} transaksi lunas`,
      tone: 'ok',
      isCurrency: true,
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/></svg>`
    },
    {
      id: 'kpi-belum-bayar',
      label: 'Belum Bayar',
      value: formatRupiah(kpi.belumBayar),
      sub: `${kpi.countBelumBayar} transaksi belum lunas`,
      tone: 'err',
      isCurrency: true,
      icon: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`
    }
  ];

  return `
    <div class="kpi-grid" aria-label="Statistik Utama">
      ${cards
        .map(
          (card) => `
        <article id="${card.id}" class="kpi-card glass-panel kpi-tone-${card.tone}">
          <div class="kpi-card-top">
            <span class="kpi-label">${escapeHtml(card.label)}</span>
            <span class="kpi-icon" aria-hidden="true">${card.icon}</span>
          </div>
          <strong class="kpi-value${card.isCurrency ? ' kpi-value-currency' : ''}">${escapeHtml(card.value)}</strong>
          <small class="kpi-sub">${escapeHtml(card.sub)}</small>
        </article>
      `
        )
        .join('')}
    </div>
  `;
}

function getNiceYAxis(maxValue) {
  const rawMax = Math.max(4, maxValue);
  const step = Math.max(1, Math.ceil(rawMax / 4));
  const niceMax = step * 4;
  const ticks = [0, step, step * 2, step * 3, niceMax];
  return { niceMax, ticks };
}

function renderBarChartSVG(stockData) {
  const activeSeries = SERIES_META.filter((s) => chartState.visibleSeries[s.key]);

  let maxVal = 0;
  for (const row of stockData) {
    for (const s of activeSeries) {
      if (row[s.key] > maxVal) maxVal = row[s.key];
    }
  }

  const { niceMax, ticks } = getNiceYAxis(maxVal);

  const svgWidth = 680;
  const svgHeight = 300;
  const pad = { top: 22, right: 20, bottom: 44, left: 42 };
  const plotW = svgWidth - pad.left - pad.right;
  const plotH = svgHeight - pad.top - pad.bottom;

  const groupCount = Math.max(1, stockData.length);
  const groupWidth = plotW / groupCount;
  const innerGroupPad = Math.min(24, groupWidth * 0.22);
  const usableGroupW = Math.max(24, groupWidth - innerGroupPad);
  const seriesCount = Math.max(1, activeSeries.length);
  const barGap = seriesCount > 1 ? 6 : 0;
  const barWidth = Math.max(
    10,
    Math.min(28, (usableGroupW - barGap * (seriesCount - 1)) / seriesCount)
  );
  const totalBarsWidth = barWidth * seriesCount + barGap * (seriesCount - 1);

  const gridLinesHtml = ticks
    .map((tick) => {
      const y = pad.top + plotH - (tick / niceMax) * plotH;
      return `
        <g class="chart-grid-row">
          <line x1="${pad.left}" y1="${y.toFixed(1)}" x2="${svgWidth - pad.right}" y2="${y.toFixed(1)}" class="chart-grid-line" />
          <text x="${pad.left - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" class="chart-axis-text">${tick}</text>
        </g>
      `;
    })
    .join('');

  const groupsHtml = stockData
    .map((row, idx) => {
      const groupCenterX = pad.left + groupWidth * idx + groupWidth / 2;
      const startX = groupCenterX - totalBarsWidth / 2;
      const isSelected = chartState.activeUkuran === row.ukuran;

      const barsHtml = activeSeries
        .map((series, sIdx) => {
          const val = row[series.key] || 0;
          const barH = val > 0 ? Math.max(4, (val / niceMax) * plotH) : 0;
          const x = startX + sIdx * (barWidth + barGap);
          const y = pad.top + plotH - barH;

          return `
            <g class="chart-bar-item">
              <rect
                x="${x.toFixed(1)}"
                y="${y.toFixed(1)}"
                width="${barWidth.toFixed(1)}"
                height="${barH.toFixed(1)}"
                rx="4"
                ry="4"
                fill="${series.colorVar}"
                class="chart-bar-rect"
                data-ukuran="${escapeHtml(row.ukuran)}"
                data-series="${escapeHtml(series.key)}"
                data-value="${val}"
              />
              ${
                val > 0
                  ? `<text x="${(x + barWidth / 2).toFixed(1)}" y="${(y - 6).toFixed(1)}" text-anchor="middle" class="chart-bar-value">${val}</text>`
                  : ''
              }
            </g>
          `;
        })
        .join('');

      return `
        <g
          class="chart-bar-group${isSelected ? ' is-active' : ''}"
          tabindex="0"
          role="button"
          aria-label="Ukuran ${escapeHtml(row.ukuran)} inci: Ready ${row.Ready}, Disewa ${row.Disewa}, Rusak ${row.Rusak}"
          data-ukuran="${escapeHtml(row.ukuran)}"
        >
          <rect
            x="${(pad.left + groupWidth * idx + 4).toFixed(1)}"
            y="${pad.top}"
            width="${Math.max(10, groupWidth - 8).toFixed(1)}"
            height="${plotH}"
            rx="8"
            class="chart-group-hitarea"
          />
          ${barsHtml}
          <text
            x="${groupCenterX.toFixed(1)}"
            y="${svgHeight - 14}"
            text-anchor="middle"
            class="chart-x-label"
          >${escapeHtml(row.ukuran)}"</text>
        </g>
      `;
    })
    .join('');

  return `
    <svg
      id="dashboard-stock-svg"
      class="stock-bar-svg"
      viewBox="0 0 ${svgWidth} ${svgHeight}"
      role="img"
      aria-label="Diagram Balok Perbandingan Stok Jaring Ready, Disewa, dan Rusak per Ukuran"
    >
      ${gridLinesHtml}
      <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${svgWidth - pad.right}" y2="${pad.top + plotH}" class="chart-baseline" />
      ${groupsHtml}
    </svg>
  `;
}

function renderChartSection(stockData, totalJaring) {
  const legendHtml = SERIES_META.map((s) => {
    const active = chartState.visibleSeries[s.key];
    return `
      <button
        type="button"
        class="chart-legend-btn${active ? ' is-active' : ' is-muted'}"
        data-series-toggle="${escapeHtml(s.key)}"
        aria-pressed="${String(active)}"
      >
        <span class="legend-dot" style="background:${s.colorVar}"></span>
        <span>${escapeHtml(s.label)}</span>
      </button>
    `;
  }).join('');

  const summaryChipsHtml = stockData
    .map(
      (row) => `
      <div class="ukuran-chip" data-ukuran-chip="${escapeHtml(row.ukuran)}">
        <span class="ukuran-chip-title">${escapeHtml(row.ukuran)}"</span>
        <span class="ukuran-chip-total">${row.total} unit</span>
      </div>
    `
    )
    .join('');

  return `
    <section class="glass-panel chart-card" aria-label="Diagram Stok Jaring per Ukuran">
      <div class="chart-card-header">
        <div>
          <h3 class="chart-title">Distribusi Stok per Ukuran Jaring</h3>
          <p class="chart-subtitle">
            Perbandingan stok <strong>Ready</strong>, <strong>Disewa</strong>, dan <strong>Rusak</strong>. Klik legenda untuk filter atau arahkan kursor ke balok untuk detail.
          </p>
        </div>
        <div class="chart-legend" role="group" aria-label="Filter seri diagram">
          ${legendHtml}
        </div>
      </div>

      <div class="chart-canvas-wrap">
        ${
          totalJaring === 0
            ? `<div class="chart-empty-banner">Belum ada data jaring di Master Data. Tambahkan stok jaring untuk melihat perbandingan grafik.</div>`
            : ''
        }
        ${renderBarChartSVG(stockData)}
        <div id="dashboard-chart-tooltip" class="chart-tooltip" hidden></div>
      </div>

      <div class="ukuran-chip-strip" aria-label="Ringkasan total per ukuran">
        ${summaryChipsHtml}
      </div>
    </section>
  `;
}

function bindChartInteractions(container, stockData) {
  const stockMap = new Map(stockData.map((row) => [row.ukuran, row]));
  const tooltip = container.querySelector('#dashboard-chart-tooltip');
  const wrap = container.querySelector('.chart-canvas-wrap');

  container.querySelectorAll('[data-series-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.seriesToggle;
      if (!key) return;
      const nextValue = !chartState.visibleSeries[key];
      const activeCount = Object.values(chartState.visibleSeries).filter(Boolean).length;
      if (!nextValue && activeCount <= 1) {
        return; // Minimal 1 seri tetap aktif
      }
      chartState.visibleSeries[key] = nextValue;
      renderDashboard();
    });
  });

  const showTooltipForUkuran = (ukuran, clientX, clientY) => {
    const row = stockMap.get(ukuran);
    if (!row || !tooltip || !wrap) return;

    chartState.activeUkuran = ukuran;
    container.querySelectorAll('.chart-bar-group').forEach((g) => {
      g.classList.toggle('is-active', g.dataset.ukuran === ukuran);
    });

    const pctReady = row.total > 0 ? Math.round((row.Ready / row.total) * 100) : 0;
    tooltip.innerHTML = `
      <div class="tooltip-head">Ukuran ${escapeHtml(row.ukuran)}" &bull; Total ${row.total} unit</div>
      <div class="tooltip-row"><span class="legend-dot" style="background:var(--status-ok)"></span><span>Ready</span><strong>${row.Ready} (${pctReady}%)</strong></div>
      <div class="tooltip-row"><span class="legend-dot" style="background:var(--status-warn)"></span><span>Disewa</span><strong>${row.Disewa}</strong></div>
      <div class="tooltip-row"><span class="legend-dot" style="background:var(--status-err)"></span><span>Rusak</span><strong>${row.Rusak}</strong></div>
    `;
    tooltip.hidden = false;

    const wrapRect = wrap.getBoundingClientRect();
    const tipRect = tooltip.getBoundingClientRect();
    let left = clientX - wrapRect.left + 14;
    let top = clientY - wrapRect.top - tipRect.height - 12;

    if (left + tipRect.width > wrapRect.width - 8) {
      left = Math.max(8, clientX - wrapRect.left - tipRect.width - 14);
    }
    if (top < 8) {
      top = Math.min(wrapRect.height - tipRect.height - 8, clientY - wrapRect.top + 16);
    }

    tooltip.style.left = `${Math.max(8, left)}px`;
    tooltip.style.top = `${Math.max(8, top)}px`;
  };

  const hideTooltip = () => {
    if (!tooltip) return;
    tooltip.hidden = true;
    chartState.activeUkuran = null;
    container.querySelectorAll('.chart-bar-group.is-active').forEach((g) => {
      g.classList.remove('is-active');
    });
  };

  container.querySelectorAll('.chart-bar-group').forEach((group) => {
    const ukuran = group.dataset.ukuran;

    group.addEventListener('mouseenter', (e) => {
      showTooltipForUkuran(ukuran, e.clientX, e.clientY);
    });

    group.addEventListener('mousemove', (e) => {
      showTooltipForUkuran(ukuran, e.clientX, e.clientY);
    });

    group.addEventListener('mouseleave', hideTooltip);

    group.addEventListener('click', (e) => {
      const rect = group.getBoundingClientRect();
      const x = e.clientX || rect.left + rect.width / 2;
      const y = e.clientY || rect.top + rect.height / 2;
      showTooltipForUkuran(ukuran, x, y);
    });

    group.addEventListener('focus', () => {
      const rect = group.getBoundingClientRect();
      showTooltipForUkuran(ukuran, rect.left + rect.width / 2, rect.top + 24);
    });

    group.addEventListener('blur', hideTooltip);
  });

  container.querySelectorAll('[data-ukuran-chip]').forEach((chip) => {
    chip.addEventListener('mouseenter', () => {
      const uk = chip.dataset.ukuranChip;
      const group = container.querySelector(`.chart-bar-group[data-ukuran="${CSS.escape(uk)}"]`);
      if (group) {
        const rect = group.getBoundingClientRect();
        showTooltipForUkuran(uk, rect.left + rect.width / 2, rect.top + 24);
      }
    });
    chip.addEventListener('mouseleave', hideTooltip);
  });
}

/**
 * Merender seluruh konten Dashboard (#view-dashboard).
 */
export function renderDashboard() {
  const container = document.getElementById('view-dashboard');
  if (!container) return;

  const db = getDB();
  if (!db) {
    container.innerHTML = `
      <div class="glass-panel placeholder-card">
        <h3>Dashboard Ringkasan</h3>
        <p>Database belum dimuat. Silakan hubungkan folder lokal atau muat file JSON.</p>
      </div>
    `;
    return;
  }

  const kpi = computeDashboardKPI(db);
  const stockData = computeStockByUkuran(db);

  container.innerHTML = `
    <div class="dashboard-stack">
      ${renderKPICards(kpi)}
      ${renderChartSection(stockData, kpi.totalJaring)}
    </div>
  `;

  bindChartInteractions(container, stockData);
}

/**
 * Inisialisasi modul Dashboard.
 */
export function initDashboard(options = {}) {
  dashboardCallbacks = {
    onNavigateTab: options.onNavigateTab || (() => {})
  };
  renderDashboard();
}
