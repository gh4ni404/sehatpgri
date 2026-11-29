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
let instansiMode = "kanonik";

function downloadCsv(filename, headers, rows) {
  const escapeCell = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;
  const lines = [
    headers.map(escapeCell).join(","),
    ...rows.map((r) => r.map(escapeCell).join(",")),
  ];
  const blob = new Blob(["\uFEFF" + lines.join("\n")], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function renderMetadataAndKpis(data) {
  const { metadata, per_cabang, retensi } = data;
  document.getElementById("event-title").textContent = metadata.event;
  document.getElementById("event-subtitle").textContent = metadata.subtitle;
  document.getElementById("last-updated").textContent = metadata.rentang_waktu.terakhir;
  document.getElementById("data-source").textContent = metadata.sumber;
  document.getElementById("peak-date-text").textContent = metadata.hari_puncak || "27 Nov 2026";

  const pctVs2025 = metadata.total_peserta_2025
    ? ((metadata.total_peserta_2026 / metadata.total_peserta_2025) * 100).toFixed(1)
    : "0";

  document.getElementById("yoy-label").textContent =
    `${fmtNumber(metadata.total_peserta_2026)} / ${fmtNumber(metadata.total_peserta_2025)} (${pctVs2025}%)`;
  document.getElementById("yoy-bar").style.width = `${Math.min(Number(pctVs2025), 100)}%`;

  document.getElementById("kpi-total").textContent = fmtNumber(metadata.total_peserta_2026);
  document.getElementById("kpi-total-sub").textContent =
    `${pctVs2025}% dari 2025 (${fmtNumber(metadata.total_peserta_2025)})`;

  document.getElementById("kpi-cabang").textContent = fmtNumber(metadata.jumlah_cabang);
  document.getElementById("kpi-cabang-sub").textContent =
    `Rata-rata ${fmtNumber(metadata.rata_rata_per_cabang)} / cabang`;

  document.getElementById("kpi-instansi").textContent = fmtNumber(metadata.jumlah_sekolah_kanonik);
  document.getElementById("kpi-instansi-sub").textContent =
    `${fmtNumber(metadata.jumlah_instansi_unik)} variasi teks mentah`;

  if (per_cabang.length > 0) {
    const top = per_cabang[0];
    document.getElementById("kpi-top-cabang").textContent = top.cabang;
    document.getElementById("kpi-top-cabang-sub").textContent =
      `${fmtNumber(top.jumlah)} peserta (${top.persentase}%)`;
  }

  document.getElementById("kpi-retensi").textContent = `${retensi.persentase_retensi_dari_2026}%`;
  document.getElementById("kpi-retensi-sub").textContent =
    `${fmtNumber(retensi.peserta_berulang)} peserta ikut 2025 & 2026`;

  document.getElementById("kpi-ktp-bone").textContent = `${metadata.ktp_bone_persen}%`;
  document.getElementById("kpi-ktp-bone-sub").textContent =
    `${fmtNumber(metadata.ktp_bone_jumlah)} ber-KTP Kab. Bone`;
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
          backgroundColor: slice.map((_, idx) => (idx < 3 ? "#15803d" : "#22c55e")),
          borderRadius: 6,
          barThickness: limit === 10 ? 18 : 9,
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
          ticks: { font: { size: limit === 10 ? 11 : 10 } },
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
          pointRadius: 2.5,
          borderWidth: 2,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8, font: { size: 10 } } },
        y: {
          beginAtZero: true,
          grid: { color: "#f1f5f9" },
          ticks: { callback: (v) => fmtNumber(v), font: { size: 10 } },
        },
      },
    },
  });
}

function renderGenderChart(genderList) {
  const ctx = document.getElementById("chartGender").getContext("2d");
  const colors = ["#16a34a", "#0284c7", "#94a3b8"];
  const total = genderList.reduce((acc, g) => acc + g.jumlah, 0);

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
      cutout: "60%",
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctxItem) => {
              const val = ctxItem.raw;
              const pct = total ? ((val / total) * 100).toFixed(1) : "0";
              return ` ${ctxItem.label}: ${fmtNumber(val)} (${pct}%)`;
            },
          },
        },
      },
    },
  });

  document.getElementById("gender-summary").innerHTML = genderList
    .map((g, idx) => {
      const pct = total ? ((g.jumlah / total) * 100).toFixed(1) : "0";
      return `
        <div class="flex items-center justify-between">
          <span class="inline-flex items-center gap-1.5 text-gray-600">
            <span class="w-2.5 h-2.5 rounded-full" style="background:${colors[idx] || "#94a3b8"}"></span>
            ${escapeHtml(g.gender)}
          </span>
          <span class="font-semibold text-gray-900">${fmtNumber(g.jumlah)} (${pct}%)</span>
        </div>`;
    })
    .join("");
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

  document.getElementById("jalur-summary").innerHTML = statusInstansi.jalur
    .map(
      (j) => `
      <div class="flex items-center justify-between">
        <span class="text-gray-600">${escapeHtml(j.label)}</span>
        <span class="font-semibold text-gray-900">${fmtNumber(j.jumlah)}</span>
      </div>`
    )
    .join("");
}

function renderMatriksJenjang(demografi) {
  const rows = demografi.gender_per_jenjang;
  const ctx = document.getElementById("chartGenderJenjang").getContext("2d");
  new Chart(ctx, {
    type: "bar",
    data: {
      labels: rows.map((r) => r.jenjang),
      datasets: [
        {
          label: "Perempuan",
          data: rows.map((r) => r.perempuan),
          backgroundColor: "#16a34a",
          borderRadius: 4,
        },
        {
          label: "Laki-laki",
          data: rows.map((r) => r.laki_laki),
          backgroundColor: "#0284c7",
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
        x: { stacked: true, grid: { display: false }, ticks: { font: { size: 10 } } },
        y: {
          stacked: true,
          beginAtZero: true,
          grid: { color: "#f1f5f9" },
          ticks: { callback: (v) => fmtNumber(v) },
        },
      },
    },
  });

  document.getElementById("tbody-usia-jenjang").innerHTML = demografi.usia_per_jenjang
    .map(
      (u) => `
      <tr class="hover:bg-slate-50">
        <td class="py-2.5 px-3 font-medium text-gray-800">${escapeHtml(u.jenjang)}</td>
        <td class="py-2.5 px-3 text-right font-bold text-green-700">${u.rata_rata_usia} th</td>
        <td class="py-2.5 px-3 text-right text-gray-600">${fmtNumber(u.kurang_30)}</td>
        <td class="py-2.5 px-3 text-right text-gray-600">${fmtNumber(u.u30_39)}</td>
        <td class="py-2.5 px-3 text-right text-gray-600">${fmtNumber(u.u40_49)}</td>
        <td class="py-2.5 px-3 text-right text-gray-600">${fmtNumber(u.u50_plus)}</td>
      </tr>`
    )
    .join("");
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
        legend: { position: "bottom", labels: { boxWidth: 10, font: { size: 10 } } },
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

function renderWaDanKualitasInput(wa, kualitasInput) {
  const rows2026 = wa.status_2026
    .map(
      (s) => `
      <div class="flex items-center justify-between bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
        <span class="font-medium text-amber-900">2026: ${escapeHtml(s.status)}</span>
        <span class="font-bold text-amber-900">${fmtNumber(s.jumlah)}</span>
      </div>`
    )
    .join("");

  const rowsQueue = wa.antrean_wa_status
    .map(
      (s) => `
      <div class="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
        <span class="font-medium text-slate-800">Queue: ${escapeHtml(s.status)}</span>
        <span class="font-bold text-slate-900">${fmtNumber(s.jumlah)}</span>
      </div>`
    )
    .join("");

  document.getElementById("wa-status-list").innerHTML = rows2026 + rowsQueue;

  document.getElementById("kualitas-input-list").innerHTML = `
    <div class="bg-green-50 border border-green-100 rounded-xl p-2">
      <p class="text-[11px] text-green-700">NIK 16 Digit Valid</p>
      <p class="font-bold text-green-900">${fmtNumber(kualitasInput.nik_valid)} <span class="font-normal text-[10px]">(${fmtNumber(kualitasInput.nik_tanggal_tidak_standar + kualitasInput.nik_bukan_16_digit)} anomali)</span></p>
    </div>
    <div class="bg-green-50 border border-green-100 rounded-xl p-2">
      <p class="text-[11px] text-green-700">Telepon/WA Valid</p>
      <p class="font-bold text-green-900">${fmtNumber(kualitasInput.telepon_valid)} <span class="font-normal text-[10px]">(${fmtNumber(kualitasInput.telepon_tidak_standar)} pendek/kosong)</span></p>
    </div>`;
}

function renderCabangTable(perCabang, query = "") {
  const q = query.trim().toLowerCase();
  const filtered = q
    ? perCabang.filter((c) => c.cabang.toLowerCase().includes(q))
    : perCabang;

  const tbody = document.getElementById("tbody-cabang");
  if (filtered.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="8" class="py-6 text-center text-gray-400">Cabang tidak ditemukan.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered
    .map((item) => {
      const rank = perCabang.indexOf(item) + 1;
      return `
        <tr class="hover:bg-slate-50 transition">
          <td class="py-2 px-2.5 text-gray-400 font-medium">${rank}</td>
          <td class="py-2 px-2.5 font-medium text-gray-800">${escapeHtml(item.cabang)}</td>
          <td class="py-2 px-2.5 text-right font-semibold text-gray-900">${fmtNumber(item.jumlah)}</td>
          <td class="py-2 px-2.5 text-right text-gray-600">${fmtNumber(item.sekolah_unik)}</td>
          <td class="py-2 px-2.5 text-right text-gray-600">${item.rata_rata_per_sekolah}</td>
          <td class="py-2 px-2.5 text-right text-green-700 font-medium">${item.persentase_retensi}%</td>
          <td class="py-2 px-2.5 text-right text-gray-600">${fmtNumber(item.pendaftar_puncak)}</td>
          <td class="py-2 px-2.5 text-right text-gray-500">${item.persentase}%</td>
        </tr>`;
    })
    .join("");
}

function getActiveInstansiList(data) {
  return instansiMode === "kanonik" ? data.top_instansi_kanonik : data.top_instansi;
}

function renderInstansiTable(data, query = "", jenjangFilter = "") {
  const list = getActiveInstansiList(data);
  const q = query.trim().toLowerCase();
  const filtered = list.filter((item) => {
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
      const rank = list.indexOf(item) + 1;
      const varBadge =
        instansiMode === "kanonik" && item.jumlah_variasi > 1
          ? `<span class="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">${item.jumlah_variasi} var</span>`
          : "";
      return `
        <tr class="hover:bg-slate-50 transition">
          <td class="py-2 px-2.5 text-gray-400 font-medium">${rank}</td>
          <td class="py-2 px-2.5 font-medium text-gray-800">${escapeHtml(item.instansi)}${varBadge}</td>
          <td class="py-2 px-2.5 text-gray-600">${escapeHtml(item.cabang)}</td>
          <td class="py-2 px-2.5">
            <span class="inline-block text-[10px] font-medium px-2 py-0.5 rounded-full bg-green-50 text-green-700 border border-green-100 whitespace-nowrap">
              ${escapeHtml(item.jenjang)}
            </span>
          </td>
          <td class="py-2 px-2.5 text-right font-semibold text-gray-900">${fmtNumber(item.jumlah)}</td>
        </tr>`;
    })
    .join("");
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

  document.getElementById("search-cabang").addEventListener("input", (e) => {
    renderCabangTable(data.per_cabang, e.target.value);
  });

  const filterJenjang = document.getElementById("filter-jenjang");
  const uniqueJenjang = [...new Set(data.top_instansi_kanonik.map((i) => i.jenjang))];
  uniqueJenjang.forEach((j) => {
    const opt = document.createElement("option");
    opt.value = j;
    opt.textContent = j;
    filterJenjang.appendChild(opt);
  });

  const searchInstansi = document.getElementById("search-instansi");
  const updateInstansi = () => {
    renderInstansiTable(data, searchInstansi.value, filterJenjang.value);
  };
  searchInstansi.addEventListener("input", updateInstansi);
  filterJenjang.addEventListener("change", updateInstansi);

  const btnKanonik = document.getElementById("btn-inst-kanonik");
  const btnMentah = document.getElementById("btn-inst-mentah");
  btnKanonik.addEventListener("click", () => {
    instansiMode = "kanonik";
    btnKanonik.className = "px-2.5 py-1 rounded-md font-medium bg-green-600 text-white transition";
    btnMentah.className = "px-2.5 py-1 rounded-md font-medium text-gray-600 hover:text-gray-900 transition";
    updateInstansi();
  });
  btnMentah.addEventListener("click", () => {
    instansiMode = "mentah";
    btnMentah.className = "px-2.5 py-1 rounded-md font-medium bg-green-600 text-white transition";
    btnKanonik.className = "px-2.5 py-1 rounded-md font-medium text-gray-600 hover:text-gray-900 transition";
    updateInstansi();
  });

  document.getElementById("export-cabang-csv").addEventListener("click", () => {
    downloadCsv(
      "rekap-cabang-pgri-2026.csv",
      ["Peringkat", "Cabang PGRI", "Peserta", "Sekolah Kanonik", "Rata2/Sekolah", "Retensi (%)", "Pendaftar Puncak", "Porsi (%)"],
      data.per_cabang.map((c, idx) => [
        idx + 1,
        c.cabang,
        c.jumlah,
        c.sekolah_unik,
        c.rata_rata_per_sekolah,
        c.persentase_retensi,
        c.pendaftar_puncak,
        c.persentase,
      ])
    );
  });

  document.getElementById("export-instansi-csv").addEventListener("click", () => {
    const list = getActiveInstansiList(data);
    downloadCsv(
      `top-50-sekolah-${instansiMode}-2026.csv`,
      ["Peringkat", "Nama Sekolah", "Cabang", "Jenjang", "Jumlah Peserta"],
      list.map((i, idx) => [idx + 1, i.instansi, i.cabang, i.jenjang, i.jumlah])
    );
  });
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
    renderJamChart(cachedData.tren_jam);
    renderGenderChart(cachedData.demografi.gender);
    renderUsiaChart(cachedData.demografi.usia);
    renderJenjangChart(cachedData.jenjang_instansi);
    renderStatusDanJalur(cachedData.status_instansi);
    renderMatriksJenjang(cachedData.demografi);
    renderRetensiSection(cachedData.retensi);
    renderWilayahKtp(cachedData.demografi.wilayah_ktp, cachedData.metadata.total_peserta_2026);
    renderWaDanKualitasInput(cachedData.operasional_whatsapp, cachedData.kualitas_input);
    renderCabangTable(cachedData.per_cabang);
    renderInstansiTable(cachedData);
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
