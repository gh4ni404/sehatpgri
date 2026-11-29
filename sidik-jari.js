const API_BASE =
  window.location.origin.startsWith("http") && window.location.port === "8765"
    ? ""
    : "http://127.0.0.1:8765";

const escapeHtml = (str) =>
  String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

function appendLog(msg) {
  const logEl = document.getElementById("fprint-log");
  const time = new Date().toLocaleTimeString("id-ID", { hour12: false });
  logEl.textContent += `[${time}] ${msg}\n`;
  logEl.scrollTop = logEl.scrollHeight;
}

function showBridgeAlert(type, message) {
  const el = document.getElementById("bridge-alert");
  el.className = "mt-3 rounded-xl border px-4 py-3 text-xs";
  if (type === "error") {
    el.classList.add("bg-red-50", "border-red-200", "text-red-700");
  } else if (type === "warn") {
    el.classList.add("bg-amber-50", "border-amber-200", "text-amber-800");
  } else {
    el.classList.add("bg-green-50", "border-green-200", "text-green-800");
  }
  el.textContent = message;
  el.classList.remove("hidden");
}

function hideBridgeAlert() {
  document.getElementById("bridge-alert").classList.add("hidden");
}

function setBusy(busy) {
  document.getElementById("btn-enroll").disabled = busy;
  document.getElementById("btn-verify").disabled = busy;
  document.getElementById("btn-refresh-status").disabled = busy;
}

async function refreshStatus() {
  const statusEl = document.getElementById("device-status");
  const nameEl = document.getElementById("device-name");
  const slotsEl = document.getElementById("device-slots");

  try {
    const res = await fetch(`${API_BASE}/api/status`);
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.message || "Gagal memeriksa status fprintd.");
    }

    hideBridgeAlert();
    if (data.connected) {
      statusEl.textContent = "Siap (Bridge & Sensor Aktif)";
      statusEl.className = "font-semibold text-green-700";
    } else {
      statusEl.textContent = "Bridge aktif, sensor tidak terdeteksi";
      statusEl.className = "font-semibold text-amber-700";
    }

    nameEl.textContent = data.device || "-";
    slotsEl.textContent = `${data.user} (${data.enrolled_fingers.length} / 10 jari terdaftar)`;
    renderTable(data.participants || []);
  } catch (err) {
    statusEl.textContent = "Server bridge belum aktif";
    statusEl.className = "font-semibold text-red-700";
    nameEl.textContent = "-";
    slotsEl.textContent = "-";
    showBridgeAlert(
      "error",
      "Server bridge lokal belum berjalan. Jalankan di terminal: python3 scripts/fingerprint_server.py lalu muat ulang halaman ini."
    );
    appendLog(`Status error: ${err.message}`);
  }
}

function renderTable(participants) {
  document.getElementById("db-count").textContent = participants.length;
  const tbody = document.getElementById("tbody-fingerprints");

  if (participants.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="6" class="py-6 text-center text-gray-400">Belum ada sidik jari yang didaftarkan di fprintd.</td></tr>';
    return;
  }

  tbody.innerHTML = participants
    .map(
      (item, idx) => `
      <tr class="hover:bg-slate-50">
        <td class="py-2.5 px-3 text-gray-400">${idx + 1}</td>
        <td class="py-2.5 px-3 font-mono text-xs text-gray-700">${escapeHtml(item.id)}</td>
        <td class="py-2.5 px-3 font-medium text-gray-900">${escapeHtml(item.name)}</td>
        <td class="py-2.5 px-3 text-gray-600">${escapeHtml(item.finger_label)} <span class="text-[11px] text-gray-400">(${escapeHtml(item.finger)})</span></td>
        <td class="py-2.5 px-3 text-xs text-gray-500">${escapeHtml(item.enrolledAt)}</td>
        <td class="py-2.5 px-3 text-right">
          <button type="button" data-delete-finger="${escapeHtml(item.finger)}"
            class="text-xs text-red-600 hover:underline">Hapus</button>
        </td>
      </tr>`
    )
    .join("");

  tbody.querySelectorAll("button[data-delete-finger]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await deleteFinger(btn.dataset.deleteFinger);
    });
  });
}

async function deleteFinger(finger = "") {
  try {
    setBusy(true);
    const res = await fetch(`${API_BASE}/api/delete`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ finger }),
    });
    const data = await res.json();
    appendLog(data.output || (finger ? `Hapus slot ${finger}` : "Hapus semua sidik jari"));
    await refreshStatus();
  } catch (err) {
    appendLog(`Delete error: ${err.message}`);
  } finally {
    setBusy(false);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  refreshStatus();

  document.getElementById("btn-refresh-status").addEventListener("click", refreshStatus);
  document.getElementById("btn-clear-log").addEventListener("click", () => {
    document.getElementById("fprint-log").textContent = "";
  });

  const enrollStatus = document.getElementById("enroll-status");
  document.getElementById("form-enroll").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = document.getElementById("enroll-id").value.trim();
    const name = document.getElementById("enroll-name").value.trim();
    const finger = document.getElementById("enroll-finger").value;
    if (!id || !name) return;

    enrollStatus.className = "rounded-xl border border-sky-200 bg-sky-50 p-3 text-xs text-sky-800";
    enrollStatus.textContent = "⏳ Tempelkan & angkat jari Anda beberapa kali (~5x) pada sensor DigitalPersona...";
    enrollStatus.classList.remove("hidden");
    appendLog(`Memulai enroll untuk ${name} (${finger})...`);
    setBusy(true);

    try {
      const res = await fetch(`${API_BASE}/api/enroll`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, name, finger }),
      });
      const data = await res.json();
      if (data.output) appendLog(data.output);

      if (!res.ok || !data.success) {
        throw new Error(data.message || "Pendaftaran sidik jari gagal.");
      }

      enrollStatus.className = "rounded-xl border border-green-200 bg-green-50 p-3 text-xs text-green-800";
      enrollStatus.textContent = `✅ ${data.message} (${name} – ${finger})`;
      e.target.reset();
      await refreshStatus();
    } catch (err) {
      enrollStatus.className = "rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700";
      enrollStatus.textContent = `❌ ${err.message}`;
    } finally {
      setBusy(false);
    }
  });

  const verifyResult = document.getElementById("verify-result");
  document.getElementById("btn-verify").addEventListener("click", async () => {
    const finger = document.getElementById("verify-finger").value;
    verifyResult.className = "rounded-xl border border-sky-200 bg-sky-50 p-4 text-xs text-sky-800";
    verifyResult.textContent = "⏳ Tempelkan jari pada sensor DigitalPersona (coba ulang otomatis hingga 3x jika belum pas)...";
    verifyResult.classList.remove("hidden");
    appendLog(`Memulai verifikasi (target: ${finger}, maks 3x)...`);
    setBusy(true);

    try {
      const res = await fetch(`${API_BASE}/api/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ finger, max_attempts: 3 }),
      });
      const data = await res.json();
      if (data.output) appendLog(data.output);

      if (!res.ok || !data.success) {
        throw new Error(data.message || "Verifikasi gagal.");
      }

      if (data.matched) {
        const p = data.participant;
        const attemptNote = data.attempts > 1 ? ` (percobaan ke-${data.attempts})` : "";
        verifyResult.className = "rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900";
        verifyResult.innerHTML = p
          ? `
            <p class="font-bold text-green-800 mb-1">✅ Sidik Jari Cocok!${attemptNote}</p>
            <p class="text-xs"><b>Nama:</b> ${escapeHtml(p.name)}</p>
            <p class="text-xs"><b>NIK / ID:</b> ${escapeHtml(p.id)}</p>
            <p class="text-xs"><b>Slot Jari:</b> ${escapeHtml(p.finger_label)}</p>
          `
          : `<p class="font-bold text-green-800">✅ Sidik jari cocok di fprintd (${escapeHtml(data.finger_label)})${attemptNote}.</p>`;
      } else {
        verifyResult.className = "rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800";
        verifyResult.textContent = `❌ Sidik jari tidak cocok setelah ${data.attempts || 1}x percobaan.`;
      }
    } catch (err) {
      verifyResult.className = "rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-700";
      verifyResult.textContent = `❌ ${err.message}`;
    } finally {
      setBusy(false);
    }
  });

  document.getElementById("btn-clear-db").addEventListener("click", async () => {
    if (confirm("Hapus seluruh sidik jari yang terdaftar di fprintd?")) {
      await deleteFinger("");
      verifyResult.classList.add("hidden");
    }
  });
});
