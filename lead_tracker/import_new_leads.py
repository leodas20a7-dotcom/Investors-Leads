"""Import 68 new leads and 47 contact updates from 'new leads.xlsx' into Supabase and local SQLite."""

import datetime
import re
import sqlite3
import sys
from pathlib import Path
import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parent))
import server

BASE_DIR = Path(__file__).resolve().parent.parent
XLSX_PATH = BASE_DIR / "new leads.xlsx"
DB_PATH = Path(__file__).resolve().parent / "leads.db"

COUNTRY_MAP = {
    "usa": "United States",
    "usa / singapore": "United States",
    "uae": "United Arab Emirates",
    "india / asia": "India",
    "singapore / israel": "Singapore",
    "china / switzerland": "China",
}


def norm(v):
    if v is None:
        return None
    s = str(v).strip()
    return s if s != "" else None


def normalize_country(raw: str | None) -> tuple[str, str | None]:
    if not raw:
        return "India", None
    low = raw.strip().lower()
    if low in COUNTRY_MAP:
        return COUNTRY_MAP[low], raw.strip()
    return raw.strip(), raw.strip()


def extract_email(named: str | None, generic: str | None) -> tuple[str | None, str | None]:
    if named:
        m = re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", named)
        if m:
            return m.group(0), "Named person"
    if generic:
        m = re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", generic)
        if m:
            return m.group(0), "Generic inbox"
    return None, None


def extract_url(val: str | None) -> str | None:
    if not val:
        return None
    m = re.search(r"https?://[^\s;,)]+", val)
    return m.group(0) if m else None


def main() -> None:
    wb = openpyxl.load_workbook(XLSX_PATH, read_only=True, data_only=True)
    now_ts = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")

    # 1. Process Sheet 1: New leads (not in tracker)
    s1_rows = list(wb["New leads (not in tracker)"].iter_rows(values_only=True))
    s1_headers = [norm(h) or "" for h in s1_rows[0]]
    s1_idx = {h: i for i, h in enumerate(s1_headers)}

    new_records = []
    seq = 1
    for r in s1_rows[1:]:
        org = norm(r[s1_idx["Organisation"]]) if r and s1_idx["Organisation"] < len(r) else None
        if not org:
            continue
        get = lambda col: norm(r[s1_idx[col]]) if col in s1_idx and s1_idx[col] < len(r) else None

        rid = f"NEW-{seq:03d}"
        seq += 1

        country, geo_pref = normalize_country(get("Country"))
        category = get("Category")
        funding_type = get("Funding type")
        website = extract_url(get("Website"))
        email, etype = extract_email(get("Named email (official page)"), get("Official generic email"))
        contact_page = extract_url(get("Contact page")) or extract_url(get("Pitch / application URL"))
        how_ver = get("How verified") or ""
        note = get("Note")

        verification = "Verified" if "checked" in how_ver.lower() else "Partially Verified"

        # Derive helpful sector text from Note + Category + Funding type so Area of Interest tags match
        sector_hints = [p for p in [note, funding_type, category] if p]
        if category == "Bank":
            sector_hints.append("Agri & FPO finance")
        elif category in ("Grant / scheme", "Export & trade finance", "Lender", "DFI"):
            sector_hints.append("Agriculture; Export & Trade")

        new_records.append(
            {
                "record_id": rid,
                "organisation_id": rid,
                "company_name": org,
                "primary_category": category,
                "secondary_category": funding_type,
                "country": country,
                "official_website": website or "Not publicly available",
                "investment_interest_areas": note or funding_type,
                "preferred_sectors": "; ".join(sector_hints) if sector_hints else None,
                "investment_focus": funding_type,
                "geographic_preferences": geo_pref,
                "official_email": email or "Not publicly available",
                "email_type": etype or ("Contact form only" if contact_page else "Not publicly available"),
                "contact_page_url": contact_page,
                "email_source_url": contact_page or website,
                "source_url": website or contact_page,
                "verification_status": verification,
                "last_verified_date": "2026-12-16",
                "additional_remarks": f"{how_ver}{' | ' + note if note else ''}".strip(" |"),
                "outreach_status": "Ready for Outreach",
                "source_file": "new leads.xlsx",
                "created_at": now_ts,
                "updated_at": now_ts,
            }
        )

    if new_records:
        server.sb_request(
            "POST",
            "leads",
            params={"on_conflict": "record_id"},
            json_body=new_records,
            extra_headers={"Prefer": "resolution=merge-duplicates"},
        )
    print(f"Upserted {len(new_records)} new leads into Supabase.")

    # 2. Process Sheet 2: Contact updates (existing)
    s2_rows = list(wb["Contact updates (existing)"].iter_rows(values_only=True))
    s2_headers = [norm(h) or "" for h in s2_rows[0]]
    s2_idx = {h: i for i, h in enumerate(s2_headers)}

    existing_sb = server.sb_request(
        "GET",
        "leads",
        params={
            "select": "record_id,organisation_id,company_name,official_email,email_type,contact_page_url",
            "limit": "2000",
        },
    )
    by_id = {r["record_id"]: r for r in existing_sb}
    by_name = {}
    for r in existing_sb:
        k = (r.get("company_name") or "").strip().lower()
        if k:
            by_name.setdefault(k, []).append(r)

    updated_count = 0
    emails_added = 0
    cps_added = 0

    for r in s2_rows[1:]:
        org_name = norm(r[s2_idx["Organisation (as named in tracker)"]]) if r and s2_idx["Organisation (as named in tracker)"] < len(r) else None
        if not org_name:
            continue
        get = lambda col: norm(r[s2_idx[col]]) if col in s2_idx and s2_idx[col] < len(r) else None

        tracker_id = get("Tracker ID")
        email, etype = extract_email(None, get("Official generic email found"))
        cp_url = extract_url(get("Contact page found")) or extract_url(get("Pitch / application URL"))

        targets = []
        if tracker_id and tracker_id in by_id:
            targets = [by_id[tracker_id]]
        else:
            targets = by_name.get(org_name.strip().lower(), [])

        for t in targets:
            patch = {}
            if email and not server.is_contact_ready(t):
                patch["official_email"] = email
                patch["email_type"] = etype
                emails_added += 1
            if cp_url and cp_url != t.get("contact_page_url"):
                patch["contact_page_url"] = cp_url
                cps_added += 1
            if patch:
                patch["updated_at"] = now_ts
                server.sb_request(
                    "PATCH",
                    "leads",
                    params={"record_id": f"eq.{t['record_id']}"},
                    json_body=patch,
                )
                updated_count += 1

    wb.close()

    # Final verification count
    final_rows = server.sb_request(
        "GET",
        "leads",
        params={"select": "record_id,country,official_email", "limit": "2000"},
    )
    countries = sorted({r["country"] for r in final_rows if r.get("country")})
    with_email = sum(1 for r in final_rows if server.is_contact_ready(r))
    print(f"Applied {updated_count} contact updates ({emails_added} new emails, {cps_added} new contact URLs).")
    print(f"Total Supabase leads now: {len(final_rows)} | With email: {with_email} | Countries ({len(countries)}): {countries}")


if __name__ == "__main__":
    main()
