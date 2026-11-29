#!/usr/bin/env python3
"""Generate aggregated, privacy-safe statistics JSON from an Excel (.xlsx) file.

Flexible usage:
  python3 scripts/generate_stats.py
  python3 scripts/generate_stats.py --input "assets/docs/Data Baru.xlsx"
"""

import argparse
import datetime
import glob
import json
import os
import re
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter, defaultdict

NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
EXCEL_EPOCH = datetime.datetime(1899, 12, 30)

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS_DIR = os.path.join(BASE_DIR, "assets", "docs")
DEFAULT_OUT_PATH = os.path.join(BASE_DIR, "assets", "data", "statistik-2026.json")

KABUPATEN_CODES = {
    "7308": "Kab. Bone",
    "7371": "Kota Makassar",
    "7307": "Kab. Sinjai",
    "7312": "Kab. Soppeng",
    "7313": "Kab. Wajo",
    "7309": "Kab. Maros",
    "7302": "Kab. Bulukumba",
    "7306": "Kab. Gowa",
    "7322": "Kab. Luwu Utara",
    "7314": "Kab. Sidrap",
    "7315": "Kab. Pinrang",
    "7311": "Kab. Barru",
    "7373": "Kota Palopo",
    "7408": "Kab. Kolaka Utara (Sultra)",
}

HEADERLESS_2025_COLS = [
    "timestamp",
    "nomor_pendaftaran",
    "nik",
    "nama",
    "kategori",
    "instansi",
    "telepon",
    "alamat",
    "status_whatsapp",
    "kecamatan",
]


def col_letters_to_index(col: str) -> int:
    idx = 0
    for ch in col:
        idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return idx - 1


def find_default_xlsx() -> str:
    candidates = sorted(
        glob.glob(os.path.join(DOCS_DIR, "*.xlsx")),
        key=os.path.getmtime,
        reverse=True,
    )
    if not candidates:
        raise FileNotFoundError(f"Tidak ditemukan file .xlsx di {DOCS_DIR}")
    return candidates[0]


def excel_serial_to_dt(serial_str: str) -> datetime.datetime | None:
    try:
        return EXCEL_EPOCH + datetime.timedelta(days=float(serial_str))
    except (TypeError, ValueError):
        return None


def parse_raw_sheet(z: zipfile.ZipFile, shared: list[str], target: str) -> list[list[str]]:
    root = ET.fromstring(z.read(target))
    rows: list[list[str]] = []
    for r in root.findall(".//m:sheetData/m:row", NS):
        cells: dict[int, str] = {}
        max_idx = -1
        for c in r.findall("m:c", NS):
            ref = c.attrib.get("r", "")
            col_match = re.match(r"[A-Z]+", ref)
            idx = col_letters_to_index(col_match.group(0)) if col_match else (max_idx + 1)
            max_idx = max(max_idx, idx)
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
            cells[idx] = val
        if max_idx >= 0:
            row_list = [cells.get(i, "") for i in range(max_idx + 1)]
            if any(str(v).strip() for v in row_list):
                rows.append(row_list)
    return rows


def rows_to_dicts(raw_rows: list[list[str]], default_headers: list[str] | None = None) -> list[dict[str, str]]:
    if not raw_rows:
        return []
    first_lower = [str(c).strip().lower() for c in raw_rows[0]]
    has_header = any(h in first_lower for h in ("nik", "timestamp", "nomor_pendaftaran", "instansi", "status"))
    if has_header:
        headers = [re.sub(r"\s+", "_", str(c).strip().lower()) for c in raw_rows[0]]
        data_rows = raw_rows[1:]
    elif default_headers is not None:
        headers = default_headers
        data_rows = raw_rows
    else:
        raise ValueError("Sheet tidak memiliki baris header yang dikenali.")

    records: list[dict[str, str]] = []
    for r in data_rows:
        rec = {headers[i]: (r[i] if i < len(r) else "") for i in range(len(headers)) if headers[i]}
        records.append(rec)
    return records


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


def classify_status_dan_jalur(name: str) -> tuple[str, str]:
    u = name.upper()
    is_kemenag = bool(re.search(r"\b(MI|MIN|MIS|MTS|MTSN|MTSS|MA|MAN|MAS|RA|KEMENAG|KEMENTERIAN AGAMA|PONPES|PESANTREN)\b", u))
    is_umum = bool(re.search(r"\b(TK|TKN|PAUD|KB|SD|SDN|SDI|SDS|INPRES|SMP|SMPN|SMPS|SMA|SMAN|SMAS|SMK|SMKN|SMKS|SLB|SDLB|SMPLB|SMALB|DISDIK)\b", u))
    jalur = "Madrasah / Kemenag" if is_kemenag else ("Umum / Dikdasmen" if is_umum else "Lainnya / Dinas")

    is_negeri = bool(re.search(r"\b(NEGERI|UPT|SDN|SDI|INPRES|SMPN|SMAN|SMKN|TKN|MIN|MTSN|MAN|SLBN|DINAS|DISDIK|KORWIL|PENGAWAS|PENILIK|KEMENAG|KEMENTERIAN AGAMA)\b", u))
    is_swasta = bool(re.search(r"\b(SWASTA|SDS|SMPS|SMAS|SMKS|MIS|MTSS|MAS|YAYASAN|MUHAMMADIYAH|MA'ARIF|ISLAM|AL-?[A-Z]+|IT|TERPADU|PAUD|KB)\b", u))
    if is_negeri and not re.search(r"\b(SWASTA|YAYASAN|SDS|SMPS|SMAS|SMKS|MIS|MTSS|MAS)\b", u):
        status = "Negeri / Instansi Pemerintah"
    elif is_swasta:
        status = "Swasta / Yayasan"
    else:
        status = "Belum Teridentifikasi"

    return status, jalur


def normalize_instansi_key(name: str) -> str:
    return re.sub(r"\s+", " ", name.strip().upper())


def canonical_school_name(name: str) -> str:
    u = name.upper().strip()
    u = re.sub(r"\bUPT\b", "", u)
    u = re.sub(r"\b(KEC\.?|KECAMATAN|KAB\.?|KABUPATEN)\b.*", "", u)
    u = re.sub(r"\bSD\s*NEGERI\b", "SDN", u)
    u = re.sub(r"\bSD\s+N\b", "SDN", u)
    u = re.sub(r"\bSD\s*(INPRES|INP\.?)\b", "SDI", u)
    u = re.sub(r"\bSDN\s*INPRES\b", "SDI", u)
    u = re.sub(r"\bSMP\s*NEGERI\b", "SMPN", u)
    u = re.sub(r"\bSMA\s*NEGERI\b", "SMAN", u)
    u = re.sub(r"\bSMK\s*NEGERI\b", "SMKN", u)
    u = re.sub(r"\bTK\s*NEGERI\b", "TKN", u)
    u = re.sub(r"\s*/\s*", "/", u)
    u = re.sub(r"[^A-Z0-9/ ]+", " ", u)
    u = re.sub(r"\s+", " ", u).strip()
    return u


def normalize_phone_digits(raw_phone: str) -> str:
    s = str(raw_phone or "").strip()
    if not s:
        return ""
    try:
        return str(int(float(s)))
    except Exception:
        return re.sub(r"\D", "", s)


def resolve_primary_sheet(sheet_targets: dict[str, str], preferred: str) -> str:
    if preferred in sheet_targets:
        return preferred
    for name in sheet_targets:
        low = name.lower()
        if "copy" not in low and "queue" not in low and "2025" not in low and "reg" in low:
            return name
    raise KeyError(f"Sheet utama '{preferred}' tidak ditemukan. Sheet tersedia: {list(sheet_targets.keys())}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate statistik-2026.json dari file Excel PGRI.")
    parser.add_argument("-i", "--input", help="Path file .xlsx (opsional; otomatis mendeteksi .xlsx terbaru di assets/docs/)")
    parser.add_argument("-o", "--output", default=DEFAULT_OUT_PATH, help="Path file JSON output")
    parser.add_argument("--sheet-2026", default="tb_reg_sehat", help="Nama sheet data utama 2026")
    parser.add_argument("--sheet-2025", default="tb_reg_sehat_2025", help="Nama sheet data pembanding 2025")
    parser.add_argument("--sheet-wa", default="whatsapp_queue", help="Nama sheet antrean WhatsApp")
    args = parser.parse_args()

    xlsx_path = os.path.abspath(args.input) if args.input else find_default_xlsx()
    out_path = os.path.abspath(args.output)

    with zipfile.ZipFile(xlsx_path, "r") as z:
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

        primary_sheet = resolve_primary_sheet(sheet_targets, args.sheet_2026)
        rows_2026 = rows_to_dicts(parse_raw_sheet(z, shared, sheet_targets[primary_sheet]))
        if not rows_2026:
            raise ValueError(f"Sheet '{primary_sheet}' kosong.")

        required_cols = {"nik", "instansi", "kecamatan"}
        missing_cols = required_cols - set(rows_2026[0].keys())
        if missing_cols:
            raise ValueError(f"Kolom wajib tidak ditemukan di '{primary_sheet}': {sorted(missing_cols)}")

        rows_2025 = (
            rows_to_dicts(parse_raw_sheet(z, shared, sheet_targets[args.sheet_2025]), HEADERLESS_2025_COLS)
            if args.sheet_2025 in sheet_targets
            else []
        )
        rows_wa_queue = (
            rows_to_dicts(parse_raw_sheet(z, shared, sheet_targets[args.sheet_wa]))
            if args.sheet_wa in sheet_targets
            else []
        )

    total_2026 = len(rows_2026)
    total_2025 = len(rows_2025)

    cabang_counter: Counter[str] = Counter()
    cabang_schools: dict[str, set[str]] = defaultdict(set)
    cabang_returning: Counter[str] = Counter()
    cabang_daily: dict[str, Counter[str]] = defaultdict(Counter)

    daily_counter: Counter[str] = Counter()
    hourly_counter: Counter[int] = Counter()
    gender_counter: Counter[str] = Counter()
    age_counter: Counter[str] = Counter()
    jenjang_2026_counter: Counter[str] = Counter()
    jenjang_2025_counter: Counter[str] = Counter()
    jenjang_gender: dict[str, Counter[str]] = defaultdict(Counter)
    jenjang_ages: dict[str, list[int]] = defaultdict(list)
    jenjang_age_groups: dict[str, Counter[str]] = defaultdict(Counter)

    status_sekolah_counter: Counter[str] = Counter()
    jalur_sekolah_counter: Counter[str] = Counter()
    wilayah_ktp_counter: Counter[str] = Counter()
    wa_2026_counter: Counter[str] = Counter()
    wa_queue_counter: Counter[str] = Counter()

    instansi_counter: Counter[str] = Counter()
    instansi_display: dict[str, Counter[str]] = defaultdict(Counter)
    instansi_cabang: dict[str, Counter[str]] = defaultdict(Counter)

    canonical_counter: Counter[str] = Counter()
    canonical_variants: dict[str, Counter[str]] = defaultdict(Counter)
    canonical_cabang: dict[str, Counter[str]] = defaultdict(Counter)

    raw_inst_list: list[str] = []
    niks_2026: set[str] = set()
    niks_2025: set[str] = set()
    timestamps: list[datetime.datetime] = []

    nik_valid_count = 0
    nik_invalid_format = 0
    nik_invalid_date = 0
    phone_valid_count = 0
    phone_invalid_count = 0

    for row in rows_2025:
        nik25 = re.sub(r"\D", "", str(row.get("nik", "")))
        if len(nik25) == 16:
            niks_2025.add(nik25)
        inst25 = re.sub(r"\s+", " ", str(row.get("instansi", "")).strip())
        jenjang_2025_counter[classify_instansi(inst25) if inst25 else "Lainnya / Dinas"] += 1

    for row in rows_wa_queue:
        st = str(row.get("status", "")).strip()
        if st:
            wa_queue_counter[st] += 1

    for row in rows_2026:
        dt = excel_serial_to_dt(row.get("timestamp", ""))
        date_str = ""
        if dt is not None:
            timestamps.append(dt)
            date_str = dt.strftime("%Y-%m-%d")
            daily_counter[date_str] += 1
            hourly_counter[dt.hour] += 1

        cabang = str(row.get("kecamatan", "")).strip() or "Tidak Diisi"
        cabang_counter[cabang] += 1
        if date_str:
            cabang_daily[cabang][date_str] += 1

        wa_st = str(row.get("status_whatsapp", "")).strip()
        if wa_st:
            wa_2026_counter[wa_st] += 1

        phone_digits = normalize_phone_digits(row.get("telepon", ""))
        if 9 <= len(phone_digits) <= 14:
            phone_valid_count += 1
        else:
            phone_invalid_count += 1

        raw_inst_orig = str(row.get("instansi", ""))
        raw_inst = re.sub(r"\s+", " ", raw_inst_orig.strip())
        jenjang = classify_instansi(raw_inst) if raw_inst else "Lainnya / Dinas"
        jenjang_2026_counter[jenjang] += 1

        if raw_inst:
            raw_inst_list.append(raw_inst_orig)
            key = normalize_instansi_key(raw_inst)
            canon = canonical_school_name(raw_inst)
            if canon:
                cabang_schools[cabang].add(canon)
                canonical_counter[canon] += 1
                canonical_variants[canon][raw_inst] += 1
                canonical_cabang[canon][cabang] += 1

            instansi_counter[key] += 1
            instansi_display[key][raw_inst] += 1
            instansi_cabang[key][cabang] += 1
            st_sek, jlr_sek = classify_status_dan_jalur(raw_inst)
            status_sekolah_counter[st_sek] += 1
            jalur_sekolah_counter[jlr_sek] += 1
        else:
            status_sekolah_counter["Belum Teridentifikasi"] += 1
            jalur_sekolah_counter["Lainnya / Dinas"] += 1

        nik = re.sub(r"\D", "", str(row.get("nik", "")))
        if len(nik) == 16:
            niks_2026.add(nik)
            if nik in niks_2025:
                cabang_returning[cabang] += 1

            prefix4 = nik[:4]
            if prefix4 in KABUPATEN_CODES:
                wilayah_ktp_counter[KABUPATEN_CODES[prefix4]] += 1
            elif prefix4.startswith("73"):
                wilayah_ktp_counter["Kab/Kota Lain di Sul-Sel"] += 1
            else:
                wilayah_ktp_counter["Luar Sulawesi Selatan"] += 1

            dd = int(nik[6:8])
            mm = int(nik[8:10])
            yy = int(nik[10:12])
            if 1 <= dd <= 31 and 1 <= mm <= 12:
                g_label = "Laki-laki"
                nik_valid_count += 1
            elif 41 <= dd <= 71 and 1 <= mm <= 12:
                g_label = "Perempuan"
                nik_valid_count += 1
            else:
                g_label = "Tidak Diketahui"
                nik_invalid_date += 1

            gender_counter[g_label] += 1
            jenjang_gender[jenjang][g_label] += 1

            birth_year = 2000 + yy if yy <= 10 else 1900 + yy
            age = 2026 - birth_year
            if 15 <= age <= 75:
                jenjang_ages[jenjang].append(age)
            if age < 30:
                a_label = "< 30 tahun"
            elif age < 40:
                a_label = "30–39 tahun"
            elif age < 50:
                a_label = "40–49 tahun"
            elif age <= 75:
                a_label = "50+ tahun"
            else:
                a_label = "Tidak Diketahui"
            age_counter[a_label] += 1
            jenjang_age_groups[jenjang][a_label] += 1
        else:
            nik_invalid_format += 1
            wilayah_ktp_counter["Tidak Diketahui"] += 1
            gender_counter["Tidak Diketahui"] += 1
            jenjang_gender[jenjang]["Tidak Diketahui"] += 1
            age_counter["Tidak Diketahui"] += 1
            jenjang_age_groups[jenjang]["Tidak Diketahui"] += 1

    min_ts = min(timestamps) if timestamps else None
    max_ts = max(timestamps) if timestamps else None
    peak_date_str = daily_counter.most_common(1)[0][0] if daily_counter else ""
    peak_date_label = (
        datetime.datetime.strptime(peak_date_str, "%Y-%m-%d").strftime("%d %b %Y")
        if peak_date_str
        else "-"
    )

    per_cabang = []
    for cabang, count in cabang_counter.most_common():
        sekolah_unik = len(cabang_schools.get(cabang, set()))
        ret_count = cabang_returning.get(cabang, 0)
        peak_count = cabang_daily[cabang].get(peak_date_str, 0) if peak_date_str else 0
        per_cabang.append(
            {
                "cabang": cabang,
                "jumlah": count,
                "persentase": round((count / total_2026) * 100, 2) if total_2026 else 0,
                "sekolah_unik": sekolah_unik,
                "rata_rata_per_sekolah": round(count / sekolah_unik, 1) if sekolah_unik else 0,
                "peserta_berulang": ret_count,
                "persentase_retensi": round((ret_count / count) * 100, 1) if count else 0,
                "pendaftar_puncak": peak_count,
                "persentase_puncak": round((peak_count / count) * 100, 1) if count else 0,
            }
        )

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

    tren_jam = [{"jam": f"{h:02d}:00", "jumlah": hourly_counter.get(h, 0)} for h in range(24)]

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

    top_instansi_kanonik = []
    for canon, count in canonical_counter.most_common(50):
        main_cabang = canonical_cabang[canon].most_common(1)[0][0]
        top_instansi_kanonik.append(
            {
                "instansi": canon,
                "cabang": main_cabang,
                "jenjang": classify_instansi(canon),
                "jumlah": count,
                "jumlah_variasi": len(canonical_variants[canon]),
            }
        )

    age_order = ["< 30 tahun", "30–39 tahun", "40–49 tahun", "50+ tahun", "Tidak Diketahui"]
    usia_distribusi = [
        {"kelompok": k, "jumlah": age_counter.get(k, 0)}
        for k in age_order
        if age_counter.get(k, 0) > 0
    ]

    gender_distribusi = [{"gender": k, "jumlah": v} for k, v in gender_counter.most_common()]
    jenjang_distribusi = [{"jenjang": k, "jumlah": v} for k, v in jenjang_2026_counter.most_common()]

    all_jenjang = sorted(
        set(jenjang_2026_counter.keys()) | set(jenjang_2025_counter.keys()),
        key=lambda k: jenjang_2026_counter.get(k, 0),
        reverse=True,
    )
    perbandingan_jenjang = [
        {
            "jenjang": j,
            "jumlah_2025": jenjang_2025_counter.get(j, 0),
            "jumlah_2026": jenjang_2026_counter.get(j, 0),
        }
        for j in all_jenjang
    ]

    gender_per_jenjang = [
        {
            "jenjang": j["jenjang"],
            "laki_laki": jenjang_gender[j["jenjang"]].get("Laki-laki", 0),
            "perempuan": jenjang_gender[j["jenjang"]].get("Perempuan", 0),
            "tidak_diketahui": jenjang_gender[j["jenjang"]].get("Tidak Diketahui", 0),
        }
        for j in jenjang_distribusi
    ]

    usia_per_jenjang = []
    for j in jenjang_distribusi:
        j_name = j["jenjang"]
        ages = jenjang_ages.get(j_name, [])
        avg_age = round(sum(ages) / len(ages), 1) if ages else 0
        usia_per_jenjang.append(
            {
                "jenjang": j_name,
                "rata_rata_usia": avg_age,
                "kurang_30": jenjang_age_groups[j_name].get("< 30 tahun", 0),
                "u30_39": jenjang_age_groups[j_name].get("30–39 tahun", 0),
                "u40_49": jenjang_age_groups[j_name].get("40–49 tahun", 0),
                "u50_plus": jenjang_age_groups[j_name].get("50+ tahun", 0),
            }
        )

    overlap_nik = len(niks_2026 & niks_2025)
    peserta_baru = len(niks_2026 - niks_2025)
    alumni_belum = len(niks_2025 - niks_2026)

    pattern_checks = [
        ("Awalan 'UPT'", r"(?i)\bUPT\b"),
        ("Tanda Hubung (-)", r"-"),
        ("Tanda Titik (.)", r"\."),
        ("Tanda Koma (,)", r","),
        ("Keterangan Kecamatan (KEC/KECAMATAN)", r"(?i)\b(KEC\.?|KECAMATAN)\b"),
        ("Spasi Sekitar Garis Miring (/)", r"\s+/|/\s+"),
        ("Spasi Ganda / Awal-Akhir", r"^\s|\s$|\s{2,}"),
        ("Tanda Kurung ( )", r"[()]"),
        ("Keterangan Kabupaten (KAB/KABUPATEN)", r"(?i)\b(KAB\.?|KABUPATEN)\b"),
        ("Karakter Tambahan (+)", r"\+"),
    ]
    pola_karakter = []
    for label, pat in pattern_checks:
        matched = [s.strip() for s in raw_inst_list if re.search(pat, s)]
        if matched:
            uniq_examples = list(dict.fromkeys(matched))[:2]
            pola_karakter.append(
                {
                    "pola": label,
                    "jumlah_baris": len(matched),
                    "contoh": uniq_examples,
                }
            )
    pola_karakter.sort(key=lambda x: x["jumlah_baris"], reverse=True)

    multi_variants = [(k, v) for k, v in canonical_variants.items() if len(v) > 1]
    multi_variants.sort(key=lambda x: sum(x[1].values()), reverse=True)
    contoh_variasi = [
        {
            "nama_kanonik": canon,
            "total_peserta": sum(variants.values()),
            "jumlah_variasi": len(variants),
            "variasi": [{"teks": t, "jumlah": c} for t, c in variants.most_common(5)],
        }
        for canon, variants in multi_variants[:12]
    ]

    ktp_bone = wilayah_ktp_counter.get("Kab. Bone", 0)

    payload = {
        "metadata": {
            "event": "Jalan Sehat PGRI Bone Beramal 2026",
            "subtitle": "HUT PGRI ke-81 & HGN 2026 Bersama KORPRI",
            "sumber": os.path.basename(xlsx_path),
            "sheet_utama": primary_sheet,
            "rentang_waktu": {
                "mulai": min_ts.strftime("%d %b %Y %H:%M") if min_ts else "-",
                "terakhir": max_ts.strftime("%d %b %Y %H:%M") if max_ts else "-",
            },
            "hari_puncak": peak_date_label,
            "total_peserta_2026": total_2026,
            "total_peserta_2025": total_2025,
            "jumlah_cabang": len(cabang_counter),
            "jumlah_instansi_unik": len(instansi_counter),
            "jumlah_sekolah_kanonik": len(canonical_variants),
            "rata_rata_per_cabang": round(total_2026 / len(cabang_counter), 1) if cabang_counter else 0,
            "ktp_bone_jumlah": ktp_bone,
            "ktp_bone_persen": round((ktp_bone / total_2026) * 100, 1) if total_2026 else 0,
        },
        "retensi": {
            "peserta_berulang": overlap_nik,
            "peserta_baru": peserta_baru,
            "alumni_2025_belum_daftar": alumni_belum,
            "persentase_retensi_dari_2026": round((overlap_nik / len(niks_2026)) * 100, 1) if niks_2026 else 0,
            "perbandingan_jenjang": perbandingan_jenjang,
        },
        "per_cabang": per_cabang,
        "tren_harian": tren_harian,
        "tren_jam": tren_jam,
        "demografi": {
            "gender": gender_distribusi,
            "usia": usia_distribusi,
            "wilayah_ktp": [{"wilayah": k, "jumlah": v} for k, v in wilayah_ktp_counter.most_common()],
            "gender_per_jenjang": gender_per_jenjang,
            "usia_per_jenjang": usia_per_jenjang,
        },
        "jenjang_instansi": jenjang_distribusi,
        "status_instansi": {
            "status": [{"label": k, "jumlah": v} for k, v in status_sekolah_counter.most_common()],
            "jalur": [{"label": k, "jumlah": v} for k, v in jalur_sekolah_counter.most_common()],
        },
        "operasional_whatsapp": {
            "status_2026": [{"status": k, "jumlah": v} for k, v in wa_2026_counter.most_common()],
            "antrean_wa_total": len(rows_wa_queue),
            "antrean_wa_status": [{"status": k, "jumlah": v} for k, v in wa_queue_counter.most_common()],
        },
        "kualitas_input": {
            "nik_valid": nik_valid_count,
            "nik_tanggal_tidak_standar": nik_invalid_date,
            "nik_bukan_16_digit": nik_invalid_format,
            "telepon_valid": phone_valid_count,
            "telepon_tidak_standar": phone_invalid_count,
        },
        "kualitas_instansi": {
            "total_teks_unik_mentah": len(instansi_counter),
            "total_sekolah_kanonik": len(canonical_variants),
            "jumlah_sekolah_multi_variasi": len(multi_variants),
            "pola_karakter": pola_karakter,
            "contoh_variasi": contoh_variasi,
        },
        "top_instansi": top_instansi,
        "top_instansi_kanonik": top_instansi_kanonik,
    }

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    print(
        f"Generated {out_path} from {os.path.basename(xlsx_path)} [{primary_sheet}]: "
        f"{total_2026} records, {len(canonical_variants)} canonical schools"
    )


if __name__ == "__main__":
    main()
