#!/usr/bin/env python3
"""Local HTTP server + fprintd bridge for DigitalPersona U.are.U (05ba:000a).

Run:
  python3 scripts/fingerprint_server.py
Then open:
  http://localhost:8765/sidik-jari.html
"""

import argparse
import datetime
import getpass
import json
import os
import re
import subprocess
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
META_PATH = os.path.join(BASE_DIR, "assets", "data", "fingerprints-meta.json")
DEVICE_LOCK = threading.Lock()

FINGER_LABELS = {
    "right-thumb": "Jempol Kanan",
    "right-index-finger": "Telunjuk Kanan",
    "right-middle-finger": "Jari Tengah Kanan",
    "right-ring-finger": "Jari Manis Kanan",
    "right-little-finger": "Kelingking Kanan",
    "left-thumb": "Jempol Kiri",
    "left-index-finger": "Telunjuk Kiri",
    "left-middle-finger": "Jari Tengah Kiri",
    "left-ring-finger": "Jari Manis Kiri",
    "left-little-finger": "Kelingking Kiri",
}


def load_meta() -> dict[str, dict]:
    if not os.path.exists(META_PATH):
        return {}
    try:
        with open(META_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def save_meta(data: dict[str, dict]) -> None:
    os.makedirs(os.path.dirname(META_PATH), exist_ok=True)
    with open(META_PATH, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def get_fprintd_status(username: str) -> dict:
    proc = subprocess.run(
        ["fprintd-list", username],
        capture_output=True,
        text=True,
        timeout=10,
    )
    output = (proc.stdout or "") + (proc.stderr or "")
    connected = "found 0 devices" not in output.lower() and proc.returncode == 0

    device_name = "-"
    m_dev = re.search(r"for\s+(.+?)\.?$", output, re.MULTILINE)
    if m_dev:
        device_name = m_dev.group(1).strip().rstrip(".")

    enrolled_fingers = []
    for line in output.splitlines():
        m_fin = re.match(r"^\s*-\s*#\d+:\s*([a-z-]+)\s*$", line.strip())
        if m_fin:
            enrolled_fingers.append(m_fin.group(1))

    meta = load_meta()
    participants = []
    for finger in enrolled_fingers:
        entry = meta.get(finger, {})
        participants.append(
            {
                "finger": finger,
                "finger_label": FINGER_LABELS.get(finger, finger),
                "id": entry.get("id", "-"),
                "name": entry.get("name", f"Terdaftar ({finger})"),
                "enrolledAt": entry.get("enrolledAt", "-"),
            }
        )

    return {
        "connected": connected,
        "user": username,
        "device": device_name,
        "enrolled_fingers": enrolled_fingers,
        "participants": participants,
        "raw": output.strip(),
    }


class FingerprintHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=BASE_DIR, **kwargs)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        super().end_headers()

    def send_json(self, code: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0:
            return {}
        raw = self.rfile.read(length).decode("utf-8")
        return json.loads(raw) if raw else {}

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def do_GET(self):
        if self.path.split("?")[0] == "/api/status":
            try:
                username = getpass.getuser()
                self.send_json(200, {"success": True, **get_fprintd_status(username)})
            except Exception as e:
                self.send_json(500, {"success": False, "message": str(e)})
            return
        super().do_GET()

    def do_POST(self):
        path = self.path.split("?")[0]
        username = getpass.getuser()

        if path == "/api/enroll":
            try:
                body = self.read_json_body()
                participant_id = str(body.get("id", "")).strip()
                name = str(body.get("name", "")).strip()
                finger = str(body.get("finger", "right-index-finger")).strip()

                if not participant_id or not name:
                    self.send_json(400, {"success": False, "message": "NIK/ID dan Nama wajib diisi."})
                    return
                if finger not in FINGER_LABELS:
                    self.send_json(400, {"success": False, "message": f"Slot jari tidak valid: {finger}"})
                    return

                if not DEVICE_LOCK.acquire(blocking=False):
                    self.send_json(409, {"success": False, "message": "Sensor sedang digunakan proses lain. Tunggu sebentar."})
                    return

                try:
                    proc = subprocess.run(
                        ["fprintd-enroll", "-f", finger, username],
                        capture_output=True,
                        text=True,
                        timeout=45,
                    )
                    output = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
                    ok = proc.returncode == 0 and "enroll-completed" in output
                    if ok:
                        meta = load_meta()
                        meta[finger] = {
                            "id": participant_id,
                            "name": name,
                            "finger": finger,
                            "finger_label": FINGER_LABELS[finger],
                            "enrolledAt": datetime.datetime.now().strftime("%d/%m/%Y %H:%M:%S"),
                        }
                        save_meta(meta)
                        self.send_json(
                            200,
                            {
                                "success": True,
                                "message": "Sidik jari berhasil didaftarkan.",
                                "participant": meta[finger],
                                "output": output,
                            },
                        )
                    else:
                        self.send_json(
                            400,
                            {
                                "success": False,
                                "message": "Pendaftaran sidik jari gagal atau dibatalkan.",
                                "output": output,
                            },
                        )
                finally:
                    DEVICE_LOCK.release()
            except subprocess.TimeoutExpired:
                self.send_json(408, {"success": False, "message": "Timeout (45 detik) saat menunggu pindaian jari."})
            except Exception as e:
                self.send_json(500, {"success": False, "message": str(e)})
            return

        if path == "/api/verify":
            try:
                body = self.read_json_body()
                finger = str(body.get("finger", "any")).strip() or "any"
                max_attempts = max(1, min(int(body.get("max_attempts", 3)), 5))

                if not DEVICE_LOCK.acquire(blocking=False):
                    self.send_json(409, {"success": False, "message": "Sensor sedang digunakan proses lain. Tunggu sebentar."})
                    return

                try:
                    logs = []
                    matched = False
                    attempts = 0

                    for attempt in range(1, max_attempts + 1):
                        attempts = attempt
                        proc = subprocess.run(
                            ["fprintd-verify", "-f", finger, username],
                            capture_output=True,
                            text=True,
                            timeout=20,
                        )
                        out = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
                        logs.append(f"[Percobaan {attempt}/{max_attempts}]\n{out}")

                        if proc.returncode == 0 and "verify-match" in out:
                            matched = True
                            break
                        if "verify-no-match" not in out:
                            break

                    matched_finger = finger if finger != "any" else None
                    meta = load_meta()
                    enrolled = [k for k in meta.keys()]
                    if matched and not matched_finger and len(enrolled) == 1:
                        matched_finger = enrolled[0]
                    participant = meta.get(matched_finger) if matched_finger else None

                    self.send_json(
                        200,
                        {
                            "success": True,
                            "matched": matched,
                            "attempts": attempts,
                            "finger": matched_finger,
                            "finger_label": FINGER_LABELS.get(matched_finger, matched_finger or "-"),
                            "participant": participant,
                            "output": "\n\n".join(logs),
                        },
                    )
                finally:
                    DEVICE_LOCK.release()
            except subprocess.TimeoutExpired:
                self.send_json(408, {"success": False, "message": "Timeout menunggu jari ditempelkan ke sensor."})
            except Exception as e:
                self.send_json(500, {"success": False, "message": str(e)})
            return

        if path == "/api/delete":
            try:
                body = self.read_json_body()
                finger = str(body.get("finger", "")).strip()

                if not DEVICE_LOCK.acquire(blocking=False):
                    self.send_json(409, {"success": False, "message": "Sensor sedang digunakan proses lain."})
                    return

                try:
                    cmd = ["fprintd-delete", username]
                    if finger:
                        cmd.extend(["-f", finger])
                    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=15)
                    output = ((proc.stdout or "") + "\n" + (proc.stderr or "")).strip()
                    meta = load_meta()
                    if finger:
                        meta.pop(finger, None)
                    else:
                        meta.clear()
                    save_meta(meta)
                    self.send_json(200, {"success": proc.returncode == 0, "output": output})
                finally:
                    DEVICE_LOCK.release()
            except Exception as e:
                self.send_json(500, {"success": False, "message": str(e)})
            return

        self.send_json(404, {"success": False, "message": "Endpoint tidak ditemukan."})


def main() -> None:
    parser = argparse.ArgumentParser(description="Server lokal + fprintd bridge untuk sidik-jari.html")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()

    server = ThreadingHTTPServer((args.host, args.port), FingerprintHandler)
    print(f"Server berjalan di http://{args.host}:{args.port}/sidik-jari.html")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer dihentikan.")


if __name__ == "__main__":
    main()
