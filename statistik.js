const DATA_URL = "assets/data/statistik-2026.json";

const fmtNumber = (n) => new Intl.NumberFormat("id-ID").format(n ?? 0);

const escapeHtml = (str) =>
  String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

let cabangChart = null;
let cachedData = null;

function renderMetadataAndKpis(data) {
  const { metadata, per_cabang } = data;
  document.getElementById("event-title").textContent = metadata.event;
  document.getElementById("event-subtitle").textContent = metadata.subtitle;
  document.getElementById("last-updated").textContent = metadata.rentang_waktu.terakhir;
  document.getElementById("data-source").textContent = metadata.sumber;

  const pctVs2025 = metadata.total_peserta_2025
    ? ((metadata.total_peserta_2026 / metadata.total_peserta_2025) * 100).toFixed(1)
    : "0";

  document.getElementById("yoy-label").textContent =
    `${fmtNumber(metadata.total_peserta_2026)} / ${fmtNumber(metadata.total_peserta_2025)} (${pctVs2025}%)`;
  document.getElementById("yoy-bar").style.width = `${Math.min(Number(pctVs2025), 100)}%`;

  document.getElementById("kpi-total").textContent = fmtNumber(metadata.total_peserta_2026);
  document.getElementById("kpi-total-sub").textContent =
    `${pctVs2025}% dari capaian 2025 (${fmtNumber(metadata.total_peserta_2025)})`;

  document.getElementById("kpi-cabang").textContent = fmtNumber(metadata.jumlah_cabang);
  document.getElementById("kpi-cabang-sub").textContent =
    `Rata-rata ${fmtNumber(metadata.rata_rata_per_cabang)} peserta / cabang`;

  document.getElementById("kpi-instansi").textContent = fmtNumber(metadata.jumlah_instansi_unik);

  if (per_cabang.length > 0) {
    const top = per_cabang[0];
    document.getElementById("kpi-top-cabang").textContent = top.cabang;
    document.getElementById("kpi-top-cabang-sub").textContent =
      `${fmtNumber(top.jumlah)} peserta (${top.persentase}%)`;
  }
}

function renderCabangChart(perCabang, limit = 10) {
  const slice = limit ? perCabang.slice(0, limit) : perCabang;
  const ctx = document.getElementById("chartCabang").getContext("2d");

  if (cabangChart) {
    cabangChart.destroy();
  }

  cabangChart = new Chart(ctx, {
    type: "bar",
    data: {
      labels: slice.map((d) => d.cabang),
      datasets: [
        {
          label: "Jumlah Peserta",
          data: slice.map((d) => d.jumlah),
          backgroundColor: slice.map((_, idx) =>
            idx < 3 ? "#15803d" : "#22c55e"
          ),
          borderRadius: 6,
          barThickness: limit === 10 ? 20 : 10,
        },
      ],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctxItem) => {
              const item = slice[ctxItem.dataIndex];
              return ` ${fmtNumber(item.jumlah)} peserta (${item.persentase}%)`;
            },
          },
        },
      },
      scales: {
        x: {
          beginAtZero: true,
          grid: { color: "#f1f5f9" },
          ticks: { callback: (v) => fmtNumber(v) },
        },
        y: {
          grid: { display: false },
          ticks: { font: { size: limit === 10 ? 12 : 10 } },
        },
      },
    },
  });
}

function renderHarianChart(trenHarian) {
  const ctx = document.getElementById("chartHarian").getContext("2d");
  new Chart(ctx, {
    type: "bar",
    data: {
      labels: trenHarian.map((d) => d.label),
      datasets: [
        {
          type: "bar",
          label: "Pendaftar Harian",
          data: trenHarian.map((d) => d.harian),
          backgroundColor: "rgba(34, 197, 94, 0.75)",
          borderRadius: 6,
          yAxisID: "y",
        },
        {
          type: "line",
          label: "Total Kumulatif",
          data: trenHarian.map((d) => d.kumulatif),
          borderColor: "#166534",
          backgroundColor: "#166534",
          tension: 0.3,
          pointRadius: 4,
          borderWidth: 2.5,
          yAxisID: "y1",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } },
      },
      scales: {
        x: { grid: { display: false } },
        y: {
          type: "linear",
          position: "left",
          beginAtZero: true,
          grid: { color: "#f1f5f9" },
          ticks: { callback: (v) => fmtNumber(v) },
        },
        y1: {
          type: "linear",
          position: "right",
          beginAtZero: true,
          grid: { drawOnChartArea: false },
          ticks: { callback: (v) => fmtNumber(v) },
        },
      },
    },
  });
}

function renderGenderChart(genderList) {
  const ctx = document.getElementById("chartGender").getContext("2d");
  const colors = ["#16a34a", "#0284c7", "#94a3b8"];
  new Chart(ctx, {
    type: "doughnut",
    data: {
      labels: genderList.map((d) => d.gender),
      datasets: [
        {
          data: genderList.map((d) => d.jumlah),
          backgroundColor: colors.slice(0, genderList.length),
          borderWidth: 2,
          borderColor: "#ffffff",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "62%",
      plugins: {
        legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } },
        tooltip: {
          callbacks: {
            label: (ctxItem) => {
              const total = genderList.reduce((acc, g) => acc + g.jumlah, 0);
              const val = ctxItem.raw;
              const pct = total ? ((val / total) * 100).toFixed(1) : "0";
              return ` ${ctxItem.label}: ${fmtNumber(val)} (${pct}%)`;
            },
          },
        },
      },
    },
  });
}

function renderUsiaChart(usiaList) {
  const ctx = document.getElementById("chartUsia").getContext("2d");
  new Chart(ctx, {
    type: "bar",
    data: {
      labels: usiaList.map((d) => d.kelompok),
      datasets: [
        {
          label: "Peserta",
          data: usiaList.map((d) => d.jumlah),
          backgroundColor: "#10b981",
          borderRadius: 6,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 11 } } },
        y: {
          beginAtZero: true,
          grid: { color: "#f1f5f9" },
          ticks: { callback: (v) => fmtNumber(v) },
        },
      },
    },
  });
}

function renderJenjangChart(jenjangList) {
  const ctx = document.getElementById("chartJenjang").getContext("2d");
  const palette = ["#15803d", "#22c55e", "#0ea5e9", "#f59e0b", "#64748b", "#a855f7"];
  new Chart(ctx, {
    type: "doughnut",
    data: {
      labels: jenjangList.map((d) => d.jenjang),
      datasets: [
        {
          data: jenjangList.map((d) => d.jumlah),
          backgroundColor: palette.slice(0, jenjangList.length),
          borderWidth: 2,
          borderColor: "#ffffff",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "58%",
      plugins: {
        legend: { position: "bottom", labels: { boxWidth: 10, font: { size: 10 } } },
      },
    },
  });
}

function renderJamChart(trenJam) {
  const peak = trenJam.reduce(
    (best, cur) => (cur.jumlah > best.jumlah ? cur : best),
    { jam: "-", jumlah: 0 }
  );
  document.getElementById("peak-hour-badge").textContent =
    `Jam Puncak: ${peak.jam} (${fmtNumber(peak.jumlah)} peserta)`;

  const ctx = document.getElementById("chartJam").getContext("2d");
  new Chart(ctx, {
    type: "line",
    data: {
      labels: trenJam.map((d) => d.jam),
      datasets: [
        {
          label: "Pendaftar",
          data: trenJam.map((d) => d.jumlah),
          borderColor: "#16a34a",
          backgroundColor: "rgba(22, 163, 74, 0.14)",
          fill: true,
          tension: 0.35,
          pointRadius: 3,
          borderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 12 } },
        y: {
          beginAtZero: true,
          grid: { color: "#f1f5f9" },
          ticks: { callback: (v) => fmtNumber(v) },
        },
      },
    },
  });
}

function renderCabangTable(perCabang, query = "") {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? perCabang.filter((c) => c.cabang.toLowerCase().includes(q))
    : perCabang;

  const tbody = document.getElementById("tbody-cabang");
  if (filtered.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="4" class="py-6 text-center text-gray-400">Cabang tidak ditemukan.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered
    .map((item, idx) => {
      const rank = perCabang.indexOf(item) + 1;
      return `
        <tr class="hover:bg-slate-50 transition">
          <td class="py-2.5 px-3 text-gray-400 font-medium">${rank}</td>
          <td class="py-2.5 px-3 font-medium text-gray-800">${escapeHtml(item.cabang)}</td>
          <td class="py-2.5 px-3 text-right font-semibold text-gray-900">${fmtNumber(item.jumlah)}</td>
          <td class="py-2.5 px-3 text-right text-gray-500">${item.persentase}%</td>
        </tr>
      `;
    })
    .join("");
}

function renderInstansiTable(topInstansi, query = "", jenjangFilter = "") {
  const q = query.trim().toLowerCase();
  const filtered = topInstansi.filter((item) => {
    const matchText =
      !q ||
      item.instansi.toLowerCase().includes(q) ||
      item.cabang.toLowerCase().includes(q);
    const matchJenjang = !jenjangFilter || item.jenjang === jenjangFilter;
    return matchText && matchJenjang;
  });

  const tbody = document.getElementById("tbody-instansi");
  if (filtered.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="5" class="py-6 text-center text-gray-400">Instansi tidak ditemukan.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered
    .map((item) => {
      const rank = topInstansi.indexOf(item) + 1;
      return `
        <tr class="hover:bg-slate-50 transition">
          <td class="py-2.5 px-3 text-gray-400 font-medium">${rank}</td>
          <td class="py-2.5 px-3 font-medium text-gray-800">${escapeHtml(item.instansi)}</td>
          <td class="py-2.5 px-3 text-gray-600">${escapeHtml(item.cabang)}</td>
          <td class="py-2.5 px-3">
            <span class="inline-block text-[11px] font-medium px-2 py-0.5 rounded-full bg-green-50 text-green-700 border border-green-100">
              ${escapeHtml(item.jenjang)}
            </span>
          </td>
          <td class="py-2.5 px-3 text-right font-semibold text-gray-900">${fmtNumber(item.jumlah)}</td>
        </tr>
      `;
    })
    .join("");
}

function setupControls(data) {
  const btnTop10 = document.getElementById("btn-top10");
  const btnAll27 = document.getElementById("btn-all27");

  btnTop10.addEventListener("click", () => {
    btnTop10.className = "px-2.5 py-1 rounded-md font-medium bg-green-600 text-white transition";
    btnAll27.className = "px-2.5 py-1 rounded-md font-medium text-gray-600 hover:text-gray-900 transition";
    renderCabangChart(data.per_cabang, 10);
  });

  btnAll27.addEventListener("click", () => {
    btnAll27.className = "px-2.5 py-1 rounded-md font-medium bg-green-600 text-white transition";
    btnTop10.className = "px-2.5 py-1 rounded-md font-medium text-gray-600 hover:text-gray-900 transition";
    renderCabangChart(data.per_cabang, null);
  });

  const searchCabang = document.getElementById("search-cabang");
  searchCabang.addEventListener("input", (e) => {
    renderCabangTable(data.per_cabang, e.target.value);
  });

  const filterJenjang = document.getElementById("filter-jenjang");
  const uniqueJenjang = [...new Set(data.top_instansi.map((i) => i.jenjang))];
  uniqueJenjang.forEach((j) => {
    const opt = document.createElement("option");
    opt.value = j;
    opt.textContent = j;
    filterJenjang.appendChild(opt);
  });

  const searchInstansi = document.getElementById("search-instansi");
  const updateInstansi = () => {
    renderInstansiTable(data.top_instansi, searchInstansi.value, filterJenjang.value);
  };
  searchInstansi.addEventListener("input", updateInstansi);
  filterJenjang.addEventListener("change", updateInstansi);
}

async function initDashboard() {
  try {
    const res = await fetch(DATA_URL);
    if (!res.ok) {
      throw new Error(`Gagal memuat data (${res.status})`);
    }
    cachedData = await res.json();

    renderMetadataAndKpis(cachedData);
    renderCabangChart(cachedData.per_cabang, 10);
    renderHarianChart(cachedData.tren_harian);
    renderGenderChart(cachedData.demografi.gender);
    renderUsiaChart(cachedData.demografi.usia);
    renderJenjangChart(cachedData.jenjang_instansi);
    renderJamChart(cachedData.tren_jam);
    renderCabangTable(cachedData.per_cabang);
    renderInstansiTable(cachedData.top_instansi);
    setupControls(cachedData);
  } catch (err) {
    const statusEl = document.getElementById("dashboard-status");
    statusEl.textContent = `Terjadi kesalahan saat memuat statistik: ${err.message}`;
    statusEl.classList.remove("hidden");
    console.error(err);
  }
}

document.addEventListener("DOMContentLoaded", initDashboard);
