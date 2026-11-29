const DP_VENDOR_ID = 0x05ba;
const DP_PRODUCT_ID = 0x000a;
const DB_KEY = "pgri_fingerprint_db";

let usbDevice = null;
let bulkInEndpoint = null;
let interruptInEndpoint = null;
let pendingEnrollTemplate = null;

const escapeHtml = (str) =>
  String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

function appendLog(msg) {
  const logEl = document.getElementById("usb-log");
  const time = new Date().toLocaleTimeString("id-ID", { hour12: false });
  logEl.textContent += `[${time}] ${msg}\n`;
  logEl.scrollTop = logEl.scrollHeight;
}

function showUsbAlert(type, message) {
  const el = document.getElementById("usb-alert");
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

function hideUsbAlert() {
  document.getElementById("usb-alert").classList.add("hidden");
}

function loadDb() {
  try {
    return JSON.parse(localStorage.getItem(DB_KEY) || "[]");
  } catch {
    return [];
  }
}

function saveDb(list) {
  localStorage.setItem(DB_KEY, JSON.stringify(list));
  renderDbTable();
}

function updateConnectionUi(connected) {
  const statusEl = document.getElementById("usb-status");
  const infoEl = document.getElementById("usb-device-info");
  const epEl = document.getElementById("usb-endpoint-info");
  const btnConn = document.getElementById("btn-connect-usb");
  const btnDisc = document.getElementById("btn-disconnect-usb");

  if (connected && usbDevice) {
    statusEl.textContent = "Terhubung (WebUSB)";
    statusEl.className = "font-semibold text-green-700";
    infoEl.textContent = `${usbDevice.manufacturerName || "DigitalPersona"} – ${usbDevice.productName || "Fingerprint Reader"} (${usbDevice.vendorId.toString(16).padStart(4, "0")}:${usbDevice.productId.toString(16).padStart(4, "0")})`;
    epEl.textContent = `Bulk IN: ${bulkInEndpoint ?? "-"} | Interrupt IN: ${interruptInEndpoint ?? "-"}`;
    btnConn.disabled = true;
    btnConn.classList.add("opacity-50", "cursor-not-allowed");
    btnDisc.disabled = false;
  } else {
    statusEl.textContent = "Belum terhubung";
    statusEl.className = "font-semibold text-amber-700";
    infoEl.textContent = "-";
    epEl.textContent = "-";
    btnConn.disabled = false;
    btnConn.classList.remove("opacity-50", "cursor-not-allowed");
    btnDisc.disabled = true;
  }
}

async function connectUsbDevice() {
  hideUsbAlert();
  if (!("usb" in navigator)) {
    showUsbAlert(
      "error",
      "Browser ini tidak mendukung WebUSB atau halaman tidak dibuka lewat localhost/HTTPS. Gunakan Chrome/Edge melalui http://localhost atau HTTPS."
    );
    appendLog("ERROR: navigator.usb tidak tersedia.");
    return;
  }

  try {
    appendLog("Meminta akses perangkat USB 05ba:000a...");
    const device = await navigator.usb.requestDevice({
      filters: [{ vendorId: DP_VENDOR_ID, productId: DP_PRODUCT_ID }],
    });

    await device.open();
    if (device.configuration === null) {
      await device.selectConfiguration(1);
    }

    const iface = device.configuration.interfaces[0];
    await device.claimInterface(iface.interfaceNumber);

    bulkInEndpoint = null;
    interruptInEndpoint = null;
    const alt = iface.alternate;
    for (const ep of alt.endpoints) {
      if (ep.direction === "in" && ep.type === "bulk") {
        bulkInEndpoint = ep.endpointNumber;
      } else if (ep.direction === "in" && ep.type === "interrupt") {
        interruptInEndpoint = ep.endpointNumber;
      }
    }

    usbDevice = device;
    updateConnectionUi(true);
    appendLog(
      `Terhubung ke ${device.productName || "05ba:000a"} (Serial: ${device.serialNumber || "-"}, Bulk IN: ${bulkInEndpoint}, Int IN: ${interruptInEndpoint})`
    );
    showUsbAlert("success", "Perangkat DigitalPersona (05ba:000a) berhasil terhubung via WebUSB.");
  } catch (err) {
    appendLog(`Gagal menghubungkan USB: ${err.name} - ${err.message}`);
    if (err.name === "NotFoundError") {
      showUsbAlert("warn", "Pemilihan perangkat dibatalkan.");
    } else if (err.name === "SecurityError" || err.name === "NetworkError") {
      showUsbAlert(
        "error",
        `Akses USB ditolak oleh sistem operasi (${err.message}). Pada Linux tanpa driver/udev rule khusus, perangkat 05ba:000a mungkin memblokir akses langsung dari browser atau sedang diklaim modul kernel.`
      );
    } else {
      showUsbAlert("error", `Gagal membuka perangkat: ${err.message}`);
    }
  }
}

async function disconnectUsbDevice() {
  if (!usbDevice) return;
  try {
    await usbDevice.close();
  } catch {
    // ignore close error
  }
  appendLog("Koneksi perangkat USB diputuskan.");
  usbDevice = null;
  bulkInEndpoint = null;
  interruptInEndpoint = null;
  updateConnectionUi(false);
}

function drawBytesToCanvas(canvas, bytes) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.createImageData(w, h);
  const totalPixels = w * h;

  for (let i = 0; i < totalPixels; i++) {
    const v = bytes[i % bytes.length];
    const p = i * 4;
    imgData.data[p] = v;
    imgData.data[p + 1] = v;
    imgData.data[p + 2] = v;
    imgData.data[p + 3] = 255;
  }
  ctx.putImageData(imgData, 0, 0);
}

function extractTemplateFromCanvas(canvas) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const imgData = ctx.getImageData(0, 0, w, h).data;

  const gridCols = 8;
  const gridRows = 8;
  const cellW = Math.floor(w / gridCols);
  const cellH = Math.floor(h / gridRows);
  const vector = [];

  for (let gy = 0; gy < gridRows; gy++) {
    for (let gx = 0; gx < gridCols; gx++) {
      let sum = 0;
      let count = 0;
      for (let y = gy * cellH; y < (gy + 1) * cellH; y++) {
        for (let x = gx * cellW; x < (gx + 1) * cellW; x++) {
          const idx = (y * w + x) * 4;
          const gray = (imgData[idx] + imgData[idx + 1] + imgData[idx + 2]) / 3;
          sum += gray;
          count++;
        }
      }
      vector.push(Number((sum / (count * 255)).toFixed(4)));
    }
  }

  let hash = 2166136261;
  for (let i = 0; i < vector.length; i++) {
    hash ^= Math.round(vector[i] * 255);
    hash = Math.imul(hash, 16777619);
  }
  const signature = (hash >>> 0).toString(16).toUpperCase().padStart(8, "0");
  return { vector, signature };
}

function cosineSimilarity(a, b) {
  if (!a || !b || a.length !== b.length) return 0;
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom ? (dot / denom) * 100 : 0;
}

async function transferWithTimeout(promise, ms = 4000) {
  return Promise.race([
    promise,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("Timeout menunggu data dari sensor (4 detik).")), ms)
    ),
  ]);
}

async function captureFromUsb(canvas) {
  if (!usbDevice) {
    throw new Error("Perangkat belum terhubung. Klik 'Hubungkan Perangkat USB' terlebih dahulu atau gunakan tombol 'Muat Gambar'.");
  }

  appendLog("Mengirim perintah baca ke perangkat 05ba:000a...");

  // Upaya inisialisasi kontrol standar U.are.U (vendor request)
  try {
    await usbDevice.controlTransferOut(
      {
        requestType: "vendor",
        recipient: "device",
        request: 0x04,
        value: 0x0001,
        index: 0x0000,
      },
      new Uint8Array([0x01])
    );
  } catch (ctrlErr) {
    appendLog(`Catatan controlTransferOut: ${ctrlErr.message}`);
  }

  const endpoint = bulkInEndpoint ?? interruptInEndpoint;
  if (!endpoint) {
    throw new Error("Endpoint IN USB tidak ditemukan pada perangkat.");
  }

  const chunks = [];
  let totalBytes = 0;
  const targetBytes = canvas.width * canvas.height;

  try {
    for (let i = 0; i < 6 && totalBytes < targetBytes; i++) {
      const res = await transferWithTimeout(usbDevice.transferIn(endpoint, 16384), 3500);
      if (res && res.data && res.data.byteLength > 0) {
        const arr = new Uint8Array(res.data.buffer);
        chunks.push(arr);
        totalBytes += arr.length;
        appendLog(`Menerima paket ${i + 1}: ${arr.length} byte`);
      } else {
        break;
      }
    }
  } catch (readErr) {
    if (totalBytes === 0) {
      throw new Error(
        `Perangkat terhubung tetapi tidak mengirim frame gambar (${readErr.message}). Perangkat DigitalPersona 05ba:000a menggunakan protokol biner/enkripsi proprietary sehingga tanpa driver/SDK lokal, browser tidak selalu mendapat frame mentah.`
      );
    }
  }

  if (totalBytes === 0) {
    throw new Error("Tidak ada byte data yang diterima dari sensor. Pastikan jari sudah ditempelkan atau gunakan 'Muat Gambar' untuk uji alur.");
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const ch of chunks) {
    combined.set(ch, offset);
    offset += ch.length;
  }

  drawBytesToCanvas(canvas, combined);
  return extractTemplateFromCanvas(canvas);
}

function loadImageToCanvas(file, canvas) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(extractTemplateFromCanvas(canvas));
      };
      img.onerror = () => reject(new Error("File gambar tidak valid."));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error("Gagal membaca file."));
    reader.readAsDataURL(file);
  });
}

function renderDbTable() {
  const db = loadDb();
  document.getElementById("db-count").textContent = db.length;
  const tbody = document.getElementById("tbody-fingerprints");

  if (db.length === 0) {
    tbody.innerHTML =
      '<tr><td colspan="7" class="py-6 text-center text-gray-400">Belum ada sidik jari yang didaftarkan.</td></tr>';
    return;
  }

  tbody.innerHTML = db
    .map(
      (item, idx) => `
      <tr class="hover:bg-slate-50">
        <td class="py-2.5 px-3 text-gray-400">${idx + 1}</td>
        <td class="py-2.5 px-3 font-mono text-xs text-gray-700">${escapeHtml(item.id)}</td>
        <td class="py-2.5 px-3 font-medium text-gray-900">${escapeHtml(item.name)}</td>
        <td class="py-2.5 px-3 text-gray-600">${escapeHtml(item.finger)}</td>
        <td class="py-2.5 px-3 font-mono text-xs text-green-700">${escapeHtml(item.signature)}</td>
        <td class="py-2.5 px-3 text-xs text-gray-500">${escapeHtml(item.createdAt)}</td>
        <td class="py-2.5 px-3 text-right">
          <button type="button" data-delete-idx="${idx}"
            class="text-xs text-red-600 hover:underline">Hapus</button>
        </td>
      </tr>`
    )
    .join("");

  tbody.querySelectorAll("button[data-delete-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.deleteIdx);
      const list = loadDb();
      list.splice(idx, 1);
      saveDb(list);
    });
  });
}

function verifyTemplate(template) {
  const db = loadDb();
  const resEl = document.getElementById("verify-result");
  resEl.classList.remove("hidden");

  if (db.length === 0) {
    resEl.className = "rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800";
    resEl.textContent = "Database sidik jari masih kosong. Silakan daftarkan sidik jari terlebih dahulu.";
    return;
  }

  let best = null;
  let bestScore = -1;
  for (const item of db) {
    const score = cosineSimilarity(template.vector, item.vector);
    if (score > bestScore) {
      bestScore = score;
      best = item;
    }
  }

  const scoreFixed = bestScore.toFixed(1);
  if (best && bestScore >= 95) {
    resEl.className = "rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900";
    resEl.innerHTML = `
      <p class="font-bold text-green-800 mb-1">✅ Sidik Jari Cocok (${scoreFixed}%)</p>
      <p class="text-xs"><b>Nama:</b> ${escapeHtml(best.name)}</p>
      <p class="text-xs"><b>NIK / ID:</b> ${escapeHtml(best.id)}</p>
      <p class="text-xs"><b>Jari:</b> ${escapeHtml(best.finger)}</p>
    `;
  } else {
    resEl.className = "rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800";
    resEl.innerHTML = `
      <p class="font-bold mb-1">❌ Tidak Ditemukan Kecocokan Memadai</p>
      <p>Kemiripan tertinggi: <b>${scoreFixed}%</b> (${best ? escapeHtml(best.name) : "-"})</p>
    `;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  renderDbTable();
  updateConnectionUi(false);

  document.getElementById("btn-connect-usb").addEventListener("click", connectUsbDevice);
  document.getElementById("btn-disconnect-usb").addEventListener("click", disconnectUsbDevice);
  document.getElementById("btn-clear-log").addEventListener("click", () => {
    document.getElementById("usb-log").textContent = "";
  });

  if ("usb" in navigator) {
    navigator.usb.addEventListener("disconnect", (ev) => {
      if (usbDevice && ev.device === usbDevice) {
        appendLog("Perangkat USB dicabut.");
        usbDevice = null;
        bulkInEndpoint = null;
        interruptInEndpoint = null;
        updateConnectionUi(false);
      }
    });
  }

  const canvasEnroll = document.getElementById("canvas-enroll");
  const enrollInfo = document.getElementById("enroll-scan-info");
  const btnSaveEnroll = document.getElementById("btn-save-enroll");

  document.getElementById("btn-scan-enroll").addEventListener("click", async () => {
    try {
      enrollInfo.textContent = "Memindai dari perangkat...";
      const tpl = await captureFromUsb(canvasEnroll);
      pendingEnrollTemplate = tpl;
      enrollInfo.textContent = `Berhasil dipindai (Signature: ${tpl.signature})`;
      btnSaveEnroll.disabled = false;
    } catch (err) {
      enrollInfo.textContent = err.message;
      appendLog(`Scan Enroll Error: ${err.message}`);
    }
  });

  document.getElementById("file-enroll").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const tpl = await loadImageToCanvas(file, canvasEnroll);
      pendingEnrollTemplate = tpl;
      enrollInfo.textContent = `Gambar dimuat (Signature: ${tpl.signature})`;
      btnSaveEnroll.disabled = false;
      appendLog(`Gambar sidik jari dimuat untuk pendaftaran (${tpl.signature}).`);
    } catch (err) {
      enrollInfo.textContent = err.message;
    }
  });

  document.getElementById("form-enroll").addEventListener("submit", (e) => {
    e.preventDefault();
    if (!pendingEnrollTemplate) return;

    const id = document.getElementById("enroll-id").value.trim();
    const name = document.getElementById("enroll-name").value.trim();
    const finger = document.getElementById("enroll-finger").value;
    if (!id || !name) return;

    const db = loadDb();
    db.unshift({
      id,
      name,
      finger,
      signature: pendingEnrollTemplate.signature,
      vector: pendingEnrollTemplate.vector,
      createdAt: new Date().toLocaleString("id-ID"),
    });
    saveDb(db);

    pendingEnrollTemplate = null;
    btnSaveEnroll.disabled = true;
    enrollInfo.textContent = "Tersimpan! Siap untuk pindaian berikutnya.";
    e.target.reset();
    appendLog(`Sidik jari ${name} (${finger}) tersimpan.`);
  });

  const canvasVerify = document.getElementById("canvas-verify");
  const verifyInfo = document.getElementById("verify-scan-info");

  document.getElementById("btn-scan-verify").addEventListener("click", async () => {
    try {
      verifyInfo.textContent = "Membaca dari perangkat...";
      const tpl = await captureFromUsb(canvasVerify);
      verifyInfo.textContent = `Terbaca (Signature: ${tpl.signature})`;
      verifyTemplate(tpl);
    } catch (err) {
      verifyInfo.textContent = err.message;
      appendLog(`Scan Verify Error: ${err.message}`);
    }
  });

  document.getElementById("file-verify").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const tpl = await loadImageToCanvas(file, canvasVerify);
      verifyInfo.textContent = `Gambar dimuat (Signature: ${tpl.signature})`;
      verifyTemplate(tpl);
    } catch (err) {
      verifyInfo.textContent = err.message;
    }
  });

  document.getElementById("btn-clear-db").addEventListener("click", () => {
    if (confirm("Hapus seluruh data sidik jari tersimpan di browser ini?")) {
      saveDb([]);
      document.getElementById("verify-result").classList.add("hidden");
    }
  });
});
