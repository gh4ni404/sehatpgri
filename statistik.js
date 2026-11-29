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
      '<tr><td colspan="6" class="py-6 text-center text-gray-400">Cabang tidak ditemukan.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered
    .map((item) => {
      const rank = perCabang.indexOf(item) + 1;
      return `
        <tr class="hover:bg-slate-50 transition">
          <td class="py-2.5 px-3 text-gray-400 font-medium">${rank}</td>
          <td class="py-2.5 px-3 font-medium text-gray-800">${escapeHtml(item.cabang)}</td>
          <td class="py-2.5 px-3 text-right font-semibold text-gray-900">${fmtNumber(item.jumlah)}</td>
          <td class="py-2.5 px-3 text-right text-gray-600">${fmtNumber(item.sekolah_unik)}</td>
          <td class="py-2.5 px-3 text-right text-gray-600">${item.rata_rata_per_sekolah}</td>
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

function renderRetensiSection(retensi) {
  document.getElementById("ret-berulang").textContent = fmtNumber(retensi.peserta_berulang);
  document.getElementById("ret-baru").textContent = fmtNumber(retensi.peserta_baru);
  document.getElementById("ret-belum").textContent = fmtNumber(retensi.alumni_2025_belum_daftar);

  const ctx = document.getElementById("chartRetensi").getContext("2d");
  new Chart(ctx, {
    type: "doughnut",
    data: {
      labels: ["Peserta Berulang (2025 & 2026)", "Peserta Baru 2026"],
      datasets: [
        {
          data: [retensi.peserta_berulang, retensi.peserta_baru],
          backgroundColor: ["#16a34a", "#0ea5e9"],
          borderWidth: 2,
          borderColor: "#ffffff",
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "60%",
      plugins: {
        legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } },
        tooltip: {
          callbacks: {
            label: (c) => ` ${c.label}: ${fmtNumber(c.raw)} peserta`,
          },
        },
      },
    },
  });

  const ctxYoY = document.getElementById("chartJenjangYoY").getContext("2d");
  const rows = retensi.perbandingan_jenjang;
  new Chart(ctxYoY, {
    type: "bar",
    data: {
      labels: rows.map((r) => r.jenjang),
      datasets: [
        {
          label: "2025",
          data: rows.map((r) => r.jumlah_2025),
          backgroundColor: "#94a3b8",
          borderRadius: 4,
        },
        {
          label: "2026",
          data: rows.map((r) => r.jumlah_2026),
          backgroundColor: "#16a34a",
          borderRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: "bottom", labels: { boxWidth: 12, font: { size: 11 } } },
      },
      scales: {
        x: { grid: { display: false }, ticks: { font: { size: 10 } } },
        y: {
          beginAtZero: true,
          grid: { color: "#f1f5f9" },
          ticks: { callback: (v) => fmtNumber(v) },
        },
      },
    },
  });
}

function renderStatusDanJalur(statusInstansi) {
  const ctx = document.getElementById("chartStatusSekolah").getContext("2d");
  const st = statusInstansi.status;
  new Chart(ctx, {
    type: "doughnut",
    data: {
      labels: st.map((s) => s.label),
      datasets: [
        {
          data: st.map((s) => s.jumlah),
          backgroundColor: ["#15803d", "#f59e0b", "#94a3b8"],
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

  const jalurEl = document.getElementById("jalur-summary");
  jalurEl.innerHTML = statusInstansi.jalur
    .map(
      (j) => `
      <div class="flex items-center justify-between">
        <span class="text-gray-600">${escapeHtml(j.label)}</span>
        <span class="font-semibold text-gray-900">${fmtNumber(j.jumlah)}</span>
      </div>`
    )
    .join("");
}

function renderWilayahKtp(wilayahList, total) {
  const el = document.getElementById("wilayah-ktp-list");
  el.innerHTML = wilayahList
    .map((w) => {
      const pct = total ? ((w.jumlah / total) * 100).toFixed(1) : "0";
      return `
        <div>
          <div class="flex justify-between mb-1">
            <span class="text-gray-700 font-medium">${escapeHtml(w.wilayah)}</span>
            <span class="text-gray-900 font-semibold">${fmtNumber(w.jumlah)} <span class="text-gray-400 font-normal">(${pct}%)</span></span>
          </div>
          <div class="w-full h-1.5 bg-gray-100 rounded-full overflow-hidden">
            <div class="h-full bg-green-600 rounded-full" style="width: ${Math.min(Number(pct), 100)}%"></div>
          </div>
        </div>`;
    })
    .join("");
}

function renderWaStatus(wa) {
  const el = document.getElementById("wa-status-list");
  const rows2026 = wa.status_2026
    .map(
      (s) => `
      <div class="flex items-center justify-between bg-amber-50 border border-amber-100 rounded-xl px-3 py-2.5">
        <div>
          <p class="text-[11px] text-amber-700 font-medium">Data 2026 (tb_reg_sehat)</p>
          <p class="font-semibold text-amber-900">${escapeHtml(s.status)}</p>
        </div>
        <span class="text-base font-bold text-amber-900">${fmtNumber(s.jumlah)}</span>
      </div>`
    )
    .join("");

  const rowsQueue = wa.antrean_wa_status
    .map(
      (s) => `
      <div class="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5">
        <div>
          <p class="text-[11px] text-slate-500 font-medium">Antrean (whatsapp_queue)</p>
          <p class="font-semibold text-slate-800">${escapeHtml(s.status)}</p>
        </div>
        <span class="text-base font-bold text-slate-900">${fmtNumber(s.jumlah)}</span>
      </div>`
    )
    .join("");

  el.innerHTML = rows2026 + rowsQueue;
}

function renderKualitasInstansi(kualitas) {
  document.getElementById("kualitas-mentah").textContent = fmtNumber(kualitas.total_teks_unik_mentah);
  document.getElementById("kualitas-kanonik").textContent = fmtNumber(kualitas.total_sekolah_kanonik);
  document.getElementById("kualitas-multi").textContent = `${fmtNumber(kualitas.jumlah_sekolah_multi_variasi)} sekolah`;

  document.getElementById("tbody-pola-karakter").innerHTML = kualitas.pola_karakter
    .map(
      (p) => `
      <tr class="hover:bg-slate-50">
        <td class="py-2 px-3 font-medium text-gray-800">${escapeHtml(p.pola)}</td>
        <td class="py-2 px-3 text-right font-semibold text-gray-900">${fmtNumber(p.jumlah_baris)}</td>
        <td class="py-2 px-3 text-gray-500">${p.contoh.map((c) => `<code class="bg-slate-100 px-1 rounded">${escapeHtml(c)}</code>`).join(" ")}</td>
      </tr>`
    )
    .join("");

  document.getElementById("tbody-variasi-sekolah").innerHTML = kualitas.contoh_variasi
    .map(
      (v) => `
      <tr class="hover:bg-slate-50">
        <td class="py-2 px-3 font-medium text-gray-800">${escapeHtml(v.nama_kanonik)}</td>
        <td class="py-2 px-3 text-right font-semibold text-gray-900">${fmtNumber(v.total_peserta)}</td>
        <td class="py-2 px-3 text-gray-600">${v.variasi
          .map((item) => `<span class="inline-block bg-slate-100 rounded px-1.5 py-0.5 mr-1 mb-1">${escapeHtml(item.teks)} (${item.jumlah})</span>`)
          .join("")}</td>
      </tr>`
    )
    .join("");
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
    renderRetensiSection(cachedData.retensi);
    renderStatusDanJalur(cachedData.status_instansi);
    renderWilayahKtp(cachedData.demografi.wilayah_ktp, cachedData.metadata.total_peserta_2026);
    renderWaStatus(cachedData.operasional_whatsapp);
    renderCabangTable(cachedData.per_cabang);
    renderInstansiTable(cachedData.top_instansi);
    renderKualitasInstansi(cachedData.kualitas_instansi);
    setupControls(cachedData);
  } catch (err) {
    const statusEl = document.getElementById("dashboard-status");
    statusEl.textContent = `Terjadi kesalahan saat memuat statistik: ${err.message}`;
    statusEl.classList.remove("hidden");
    console.error(err);
  }
}

document.addEventListener("DOMContentLoaded", initDashboard);
