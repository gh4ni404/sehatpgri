const KTP_DB_KEY = "pgri_rfid_ktp_db";

const escapeHtml = (str) =>
  String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

function normalizeUid(raw) {
  return String(raw || "").trim().replace(/\s+/g, "").toUpperCase();
}

function loadKtpDb() {
  try {
    return JSON.parse(localStorage.getItem(KTP_DB_KEY) || "[]");
  } catch {
    return [];
  }
}

function saveKtpDb(list) {
  localStorage.setItem(KTP_DB_KEY, JSON.stringify(list));
  renderKtpTable(document.getElementById("search-ktp").value);
}

function renderKtpTable(query = "") {
  const list = loadKtpDb();
  document.getElementById("ktp-count").textContent = list.length;
  const q = query.trim().toLowerCase();
  const filtered = q
    ? list.filter(
        (item) =>
          item.uid.toLowerCase().includes(q) ||
          item.nik.toLowerCase().includes(q) ||
          item.nama.toLowerCase().includes(q) ||
          (item.instansi || "").toLowerCase().includes(q)
      )
    : list;

  const tbody = document.getElementById("tbody-ktp");
  if (filtered.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="8" class="py-6 text-center text-gray-400">Belum ada e-KTP yang terdaftar.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered
    .map((item) => {
      const idx = list.indexOf(item);
      return `
        <tr class="hover:bg-slate-50">
          <td class="py-2.5 px-3 text-gray-400">${idx + 1}</td>
          <td class="py-2.5 px-3 font-mono text-xs text-green-700 font-semibold">${escapeHtml(item.uid)}</td>
          <td class="py-2.5 px-3 font-mono text-xs text-gray-700">${escapeHtml(item.nik)}</td>
          <td class="py-2.5 px-3 font-medium text-gray-900">${escapeHtml(item.nama)}</td>
          <td class="py-2.5 px-3 text-gray-600">${escapeHtml(item.instansi || "-")}</td>
          <td class="py-2.5 px-3 text-gray-600">${escapeHtml(item.cabang || "-")}</td>
          <td class="py-2.5 px-3 text-xs text-gray-500">${escapeHtml(item.createdAt)}</td>
          <td class="py-2.5 px-3 text-right">
            <button type="button" data-delete-uid="${escapeHtml(item.uid)}"
              class="text-xs text-red-600 hover:underline">Hapus</button>
          </td>
        </tr>`;
    })
    .join("");

  tbody.querySelectorAll("button[data-delete-uid]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const uid = btn.dataset.deleteUid;
      const updated = loadKtpDb().filter((item) => item.uid !== uid);
      saveKtpDb(updated);
    });
  });
}

function handleTapLookup(rawUid) {
  const uid = normalizeUid(rawUid);
  const resEl = document.getElementById("tap-result");
  const tapInput = document.getElementById("tap-uid");

  if (!uid) return;

  const list = loadKtpDb();
  const found = list.find((item) => item.uid === uid);

  resEl.classList.remove("hidden");
  if (found) {
    resEl.className = "rounded-2xl border border-green-200 bg-green-50 p-4 sm:p-5 space-y-1.5";
    resEl.innerHTML = `
      <div class="flex items-center justify-between">
        <span class="text-xs font-bold uppercase tracking-wider text-green-700">✅ Data Peserta Ditemukan</span>
        <span class="text-[11px] font-mono bg-white border border-green-200 text-green-800 px-2 py-0.5 rounded">${escapeHtml(found.uid)}</span>
      </div>
      <p class="text-lg font-bold text-gray-900 pt-1">${escapeHtml(found.nama)}</p>
      <p class="text-xs text-gray-700"><b>NIK:</b> ${escapeHtml(found.nik)}</p>
      <p class="text-xs text-gray-700"><b>Asal Sekolah:</b> ${escapeHtml(found.instansi || "-")}</p>
      <p class="text-xs text-gray-700"><b>Cabang PGRI:</b> ${escapeHtml(found.cabang || "-")}</p>
      <p class="text-[11px] text-gray-500 pt-1">Terdaftar pada: ${escapeHtml(found.createdAt)}</p>
    `;
  } else {
    resEl.className = "rounded-2xl border border-red-200 bg-red-50 p-4 sm:p-5";
    resEl.innerHTML = `
      <p class="font-bold text-red-800 text-sm mb-1">❌ Kartu e-KTP Belum Terdaftar</p>
      <p class="text-xs text-red-700">UID <code class="bg-white px-1.5 py-0.5 rounded border border-red-200">${escapeHtml(uid)}</code> tidak ditemukan. Silakan daftarkan di panel sebelah kanan.</p>
    `;
  }

  tapInput.value = "";
  tapInput.focus();
}

document.addEventListener("DOMContentLoaded", () => {
  renderKtpTable();

  const tapInput = document.getElementById("tap-uid");
  document.getElementById("form-tap").addEventListener("submit", (e) => {
    e.preventDefault();
    handleTapLookup(tapInput.value);
  });

  // Cegah form pendaftaran tersubmit otomatis jika RFID reader mengirim Enter di kolom UID
  const regUidInput = document.getElementById("reg-uid");
  regUidInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      regUidInput.value = normalizeUid(regUidInput.value);
    }
  });

  const regStatus = document.getElementById("reg-status");
  document.getElementById("form-register-ktp").addEventListener("submit", (e) => {
    e.preventDefault();
    const nik = document.getElementById("reg-nik").value.trim();
    const nama = document.getElementById("reg-nama").value.trim();
    const instansi = document.getElementById("reg-instansi").value.trim();
    const cabang = document.getElementById("reg-cabang").value.trim();
    const uid = normalizeUid(regUidInput.value);

    if (!nik || !nama || !uid) return;

    const list = loadKtpDb();
    const existing = list.find((item) => item.uid === uid);
    if (existing) {
      regStatus.className = "rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800";
      regStatus.textContent = `⚠️ UID ${uid} sudah terdaftar atas nama ${existing.nama} (${existing.nik}).`;
      regStatus.classList.remove("hidden");
      return;
    }

    list.unshift({
      uid,
      nik,
      nama,
      instansi,
      cabang,
      createdAt: new Date().toLocaleString("id-ID"),
    });
    saveKtpDb(list);

    regStatus.className = "rounded-xl border border-green-200 bg-green-50 p-3 text-xs text-green-800";
    regStatus.textContent = `✅ e-KTP (${uid}) berhasil ditautkan ke ${nama}.`;
    regStatus.classList.remove("hidden");
    e.target.reset();
    tapInput.focus();
  });

  document.getElementById("search-ktp").addEventListener("input", (e) => {
    renderKtpTable(e.target.value);
  });

  document.getElementById("btn-export-ktp").addEventListener("click", () => {
    const list = loadKtpDb();
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [
      ["UID", "NIK", "Nama", "Asal Sekolah", "Cabang", "Waktu Daftar"].map(esc).join(","),
      ...list.map((i) => [i.uid, i.nik, i.nama, i.instansi, i.cabang, i.createdAt].map(esc).join(",")),
    ];
    const blob = new Blob(["\uFEFF" + rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "daftar-ektp-rfid.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  });

  document.getElementById("btn-clear-ktp").addEventListener("click", () => {
    if (confirm("Hapus seluruh data e-KTP terdaftar di browser ini?")) {
      saveKtpDb([]);
      document.getElementById("tap-result").classList.add("hidden");
    }
  });
});
