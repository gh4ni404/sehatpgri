#!/usr/bin/env python3
"""Generate aggregated, privacy-safe statistics JSON from PGRI Sehat Data 2026.xlsx."""

import datetime
import json
import os
import re
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
EXCEL_EPOCH = datetime.datetime(1899, 12, 30)

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
XLSX_PATH = os.path.join(BASE_DIR, "assets", "docs", "PGRI Sehat Data 2026.xlsx")
OUT_PATH = os.path.join(BASE_DIR, "assets", "data", "statistik-2026.json")


def excel_serial_to_dt(serial_str: str) -> datetime.datetime | None:
    try:
        return EXCEL_EPOCH + datetime.timedelta(days=float(serial_str))
    except (TypeError, ValueError):
        return None


def parse_sheet(z: zipfile.ZipFile, shared: list[str], target: str) -> list[dict[str, str]]:
    root = ET.fromstring(z.read(target))
    rows: list[dict[str, str]] = []
    for r in root.findall(".//m:sheetData/m:row", NS):
        vals: dict[str, str] = {}
        for c in r.findall("m:c", NS):
            ref = c.attrib.get("r", "")
            col_match = re.match(r"[A-Z]+", ref)
            col = col_match.group(0) if col_match else ""
            t = c.attrib.get("t", "")
            v_el = c.find("m:v", NS)
            is_el = c.find("m:is", NS)
            val = ""
            if t == "s" and v_el is not None and v_el.text is not None:
                val = shared[int(v_el.text)]
            elif t == "inlineStr" and is_el is not None:
                val = "".join(x.text or "" for x in is_el.findall(".//m:t", NS))
            elif v_el is not None and v_el.text is not None:
                val = v_el.text
            vals[col] = val
        if any(str(v).strip() for v in vals.values()):
            rows.append(vals)
    return rows


def classify_instansi(name: str) -> str:
    u = name.upper()
    if re.search(r"\b(TK|PAUD|RA|KB|SPS|TPA|TKN)\b", u):
        return "TK / PAUD / RA"
    if re.search(r"\b(SD|SDN|SDI|SDS|MI|MIN|MIS)\b", u) or "SEKOLAH DASAR" in u or "INPRES" in u:
        return "SD / MI"
    if re.search(r"\b(SMP|SMPN|SMPS|MTS|MTSN|MTSS)\b", u):
        return "SMP / MTs"
    if re.search(r"\b(SMA|SMAN|SMAS|SMK|SMKN|SMKS|MA|MAN|MAS)\b", u):
        return "SMA / SMK / MA"
    if re.search(r"\b(SLB|SDLB|SMPLB|SMALB)\b", u):
        return "SLB"
    if re.search(r"\b(UNIV|STAI|STKIP|POLITEKNIK|IAIN|INSTITUT|AKADEMI|KAMPUS|UNM|UNHAS)\b", u):
        return "Perguruan Tinggi"
    return "Lainnya / Dinas"


def normalize_instansi_key(name: str) -> str:
    return re.sub(r"\s+", " ", name.strip().upper())


def main() -> None:
    with zipfile.ZipFile(XLSX_PATH, "r") as z:
        shared: list[str] = []
        if "xl/sharedStrings.xml" in z.namelist():
            ss_root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in ss_root.findall("m:si", NS):
                shared.append("".join(t.text or "" for t in si.findall(".//m:t", NS)))

        wb_xml = ET.fromstring(z.read("xl/workbook.xml"))
        rels_xml = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
        rel_map = {r.attrib["Id"]: r.attrib["Target"] for r in rels_xml}

        sheet_targets: dict[str, str] = {}
        for s in wb_xml.findall(".//m:sheet", NS):
            name = s.attrib["name"]
            rid = s.attrib["{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"]
            target = "xl/" + rel_map[rid].lstrip("/")
            if target not in z.namelist():
                target = rel_map[rid].lstrip("/")
            sheet_targets[name] = target

        rows_2026 = parse_sheet(z, shared, sheet_targets["tb_reg_sehat"])[1:]
        rows_2025 = parse_sheet(z, shared, sheet_targets["tb_reg_sehat_2025"])

    total_2026 = len(rows_2026)
    total_2025 = len(rows_2025)

    cabang_counter: Counter[str] = Counter()
    daily_counter: Counter[str] = Counter()
    hourly_counter: Counter[int] = Counter()
    gender_counter: Counter[str] = Counter()
    age_counter: Counter[str] = Counter()
    jenjang_counter: Counter[str] = Counter()
    instansi_counter: Counter[str] = Counter()
    instansi_display: dict[str, Counter[str]] = defaultdict(Counter)
    instansi_cabang: dict[str, Counter[str]] = defaultdict(Counter)

    timestamps: list[datetime.datetime] = []

    for row in rows_2026:
        dt = excel_serial_to_dt(row.get("A", ""))
        if dt is not None:
            timestamps.append(dt)
            daily_counter[dt.strftime("%Y-%m-%d")] += 1
            hourly_counter[dt.hour] += 1

        cabang = row.get("J", "").strip() or "Tidak Diketahui"
        cabang_counter[cabang] += 1

        raw_inst = re.sub(r"\s+", " ", row.get("F", "").strip())
        if raw_inst:
            key = normalize_instansi_key(raw_inst)
            instansi_counter[key] += 1
            instansi_display[key][raw_inst] += 1
            instansi_cabang[key][cabang] += 1
            jenjang_counter[classify_instansi(raw_inst)] += 1
        else:
            jenjang_counter["Lainnya / Dinas"] += 1

        nik = re.sub(r"\D", "", str(row.get("C", "")))
        if len(nik) == 16:
            dd = int(nik[6:8])
            mm = int(nik[8:10])
            yy = int(nik[10:12])
            if 1 <= dd <= 31 and 1 <= mm <= 12:
                gender_counter["Laki-laki"] += 1
            elif 41 <= dd <= 71 and 1 <= mm <= 12:
                gender_counter["Perempuan"] += 1
            else:
                gender_counter["Tidak Diketahui"] += 1

            birth_year = 2000 + yy if yy <= 10 else 1900 + yy
            age = 2026 - birth_year
            if age < 30:
                age_counter["< 30 tahun"] += 1
            elif age < 40:
                age_counter["30–39 tahun"] += 1
            elif age < 50:
                age_counter["40–49 tahun"] += 1
            elif age <= 75:
                age_counter["50+ tahun"] += 1
            else:
                age_counter["Tidak Diketahui"] += 1
        else:
            gender_counter["Tidak Diketahui"] += 1
            age_counter["Tidak Diketahui"] += 1

    min_ts = min(timestamps) if timestamps else None
    max_ts = max(timestamps) if timestamps else None

    per_cabang = [
        {
            "cabang": cabang,
            "jumlah": count,
            "persentase": round((count / total_2026) * 100, 2) if total_2026 else 0,
        }
        for cabang, count in cabang_counter.most_common()
    ]

    cumulative = 0
    tren_harian = []
    for date_str in sorted(daily_counter.keys()):
        count = daily_counter[date_str]
        cumulative += count
        dt_obj = datetime.datetime.strptime(date_str, "%Y-%m-%d")
        tren_harian.append(
            {
                "tanggal": date_str,
                "label": dt_obj.strftime("%d %b %Y"),
                "harian": count,
                "kumulatif": cumulative,
            }
        )

    tren_jam = [
        {"jam": f"{h:02d}:00", "jumlah": hourly_counter.get(h, 0)}
        for h in range(24)
    ]

    top_instansi = []
    for key, count in instansi_counter.most_common(50):
        best_name = instansi_display[key].most_common(1)[0][0]
        main_cabang = instansi_cabang[key].most_common(1)[0][0]
        top_instansi.append(
            {
                "instansi": best_name,
                "cabang": main_cabang,
                "jenjang": classify_instansi(best_name),
                "jumlah": count,
            }
        )

    age_order = ["< 30 tahun", "30–39 tahun", "40–49 tahun", "50+ tahun", "Tidak Diketahui"]
    usia_distribusi = [
        {"kelompok": k, "jumlah": age_counter.get(k, 0)}
        for k in age_order
        if age_counter.get(k, 0) > 0
    ]

    gender_distribusi = [
        {"gender": k, "jumlah": v}
        for k, v in gender_counter.most_common()
    ]

    jenjang_distribusi = [
        {"jenjang": k, "jumlah": v}
        for k, v in jenjang_counter.most_common()
    ]

    payload = {
        "metadata": {
            "event": "Jalan Sehat PGRI Bone Beramal 2026",
            "subtitle": "HUT PGRI ke-81 & HGN 2026 Bersama KORPRI",
            "sumber": "PGRI Sehat Data 2026.xlsx",
            "rentang_waktu": {
                "mulai": min_ts.strftime("%d %b %Y %H:%M") if min_ts else "-",
                "terakhir": max_ts.strftime("%d %b %Y %H:%M") if max_ts else "-",
            },
            "total_peserta_2026": total_2026,
            "total_peserta_2025": total_2025,
            "jumlah_cabang": len(cabang_counter),
            "jumlah_instansi_unik": len(instansi_counter),
            "rata_rata_per_cabang": round(total_2026 / len(cabang_counter), 1) if cabang_counter else 0,
        },
        "per_cabang": per_cabang,
        "tren_harian": tren_harian,
        "tren_jam": tren_jam,
        "demografi": {
            "gender": gender_distribusi,
            "usia": usia_distribusi,
        },
        "jenjang_instansi": jenjang_distribusi,
        "top_instansi": top_instansi,
    }

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    print(f"Generated {OUT_PATH} ({total_2026} records, {len(cabang_counter)} branches, {len(instansi_counter)} schools)")


if __name__ == "__main__":
    main()
