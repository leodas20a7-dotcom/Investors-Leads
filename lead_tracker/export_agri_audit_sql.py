"""Generate supabase_agri_audit_update.sql from India_Agri_Scope_Audit_v2.xlsx."""

import datetime
import re
from pathlib import Path
import openpyxl

BASE_DIR = Path(__file__).resolve().parent.parent
AUDIT_XLSX = BASE_DIR / "India_Agri_Scope_Audit_v2.xlsx"
OUT_SQL = Path(__file__).resolve().parent / "supabase_agri_audit_update.sql"


def norm(val):
    if val is None:
        return None
    if isinstance(val, (datetime.datetime, datetime.date)):
        return val.strftime("%Y-%m-%d")
    s = str(val).strip()
    return s if s != "" else None


def sql_lit(val) -> str:
    if val is None:
        return "NULL"
    return "'" + str(val).replace("'", "''") + "'"


def parse_public_contact(text: str | None) -> tuple[str | None, str | None, str | None]:
    """Extract (email, phone, contact_url) from organisation-level Public Contact text."""
    if not text:
        return None, None, None
    email_m = re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", text)
    url_m = re.search(r"https?://[^\s;,)]+", text)
    phone_m = re.search(r"(?:\+91[\s-]?)?\b[0-9][0-9\s-]{7,14}[0-9]\b", text)
    return (
        email_m.group(0) if email_m else None,
        phone_m.group(0).strip() if phone_m else None,
        url_m.group(0) if url_m else None,
    )


def map_verification(val: str | None) -> str:
    if not val:
        return "Needs Review"
    low = val.lower()
    if low.startswith("verified"):
        return "Verified"
    if "partially" in low:
        return "Partially Verified"
    return "Needs Review"


def main() -> None:
    wb = openpyxl.load_workbook(AUDIT_XLSX, read_only=True, data_only=True)

    lead_cols = [
        "record_id",
        "organisation_id",
        "company_name",
        "primary_category",
        "secondary_category",
        "country",
        "official_website",
        "investment_interest_areas",
        "preferred_sectors",
        "investment_focus",
        "investment_stage",
        "currency",
        "min_investment_amount",
        "max_investment_amount",
        "geographic_preferences",
        "activity_evidence",
        "activity_evidence_url",
        "official_email",
        "email_type",
        "contact_page_url",
        "public_phone",
        "source_url",
        "verification_status",
        "last_verified_date",
        "additional_remarks",
        "outreach_status",
        "suggested_route",
        "source_file",
    ]

    rows_to_insert = []

    # 1. Six standard 'New - ...' sheets
    new_sheets = [
        "New - Equity Investors",
        "New - Lenders",
        "New - Export & Trade Finance",
        "New - Credit Agencies & Guar.",
        "New - Grants & Govt Schemes",
        "New - DFIs",
    ]
    for sname in new_sheets:
        ws = wb[sname]
        all_rows = list(ws.iter_rows(values_only=True))
        headers = [norm(h) or "" for h in all_rows[0]]
        idx = {h: i for i, h in enumerate(headers)}

        for r in all_rows[1:]:
            new_id = norm(r[idx["New ID"]]) if idx.get("New ID") is not None and idx["New ID"] < len(r) else None
            if not new_id:
                continue
            get = lambda col: norm(r[idx[col]]) if col in idx and idx[col] < len(r) else None

            raw_country = get("Country") or "India"
            country = "India"
            geo_pref = raw_country if raw_country != "India" else "India"

            pub_contact = get("Public Contact (organisation-level only)")
            email, phone, contact_url = parse_public_contact(pub_contact)
            website = get("Website")
            if not contact_url and website and website.startswith("http"):
                contact_url = website

            # Extra export finance facility columns if present
            extra_fac = []
            for col in (
                "Packing Credit",
                "Pre-shipment Working Capital",
                "Export Order Financing",
                "Purchase Order Financing",
                "Trade Finance Facilities",
            ):
                val = get(col)
                if val:
                    extra_fac.append(f"{col}: {val}")

            notes_parts = [p for p in [get("Notes"), get("Eligibility Requirements")] if p]
            if extra_fac:
                notes_parts.append("Trade Facilities: " + "; ".join(extra_fac))

            rid = f"IND-AGRI-{new_id}"
            rows_to_insert.append(
                {
                    "record_id": rid,
                    "organisation_id": rid,
                    "company_name": get("Organisation Name"),
                    "primary_category": get("Organisation Category"),
                    "secondary_category": get("Funding Type"),
                    "country": country,
                    "official_website": website,
                    "investment_interest_areas": get("Investment / Financing Focus"),
                    "preferred_sectors": get("Relevant Sector Groups"),
                    "investment_focus": get("Funding Type"),
                    "investment_stage": get("Investment / Financing Stage"),
                    "currency": "INR",
                    "min_investment_amount": get("Minimum Funding Amount"),
                    "max_investment_amount": get("Maximum Funding Amount"),
                    "geographic_preferences": geo_pref,
                    "activity_evidence": get("Investment / Financing Focus"),
                    "activity_evidence_url": get("Official Source URL(s)") or get("Other Source URL(s)"),
                    "official_email": email or "Not publicly available",
                    "email_type": "Generic inbox" if email else "Organisation contact page",
                    "contact_page_url": contact_url,
                    "public_phone": phone or "Not publicly available",
                    "source_url": get("Official Source URL(s)") or get("Other Source URL(s)"),
                    "verification_status": map_verification(get("Verification Status")),
                    "last_verified_date": get("Checked Date"),
                    "additional_remarks": " | ".join(notes_parts) if notes_parts else None,
                    "outreach_status": "Ready for Outreach",
                    "suggested_route": pub_contact,
                    "source_file": "India_Agri_Scope_Audit_v2.xlsx",
                }
            )

    # 2. 'Deal Sweep Investors' sheet
    ds_rows = list(wb["Deal Sweep Investors"].iter_rows(values_only=True))
    ds_headers = [norm(h) or "" for h in ds_rows[0]]
    ds_idx = {h: i for i, h in enumerate(ds_headers)}
    for r in ds_rows[1:]:
        ds_id = norm(r[ds_idx["ID"]]) if "ID" in ds_idx and ds_idx["ID"] < len(r) else None
        if not ds_id:
            continue
        get = lambda col: norm(r[ds_idx[col]]) if col in ds_idx and ds_idx[col] < len(r) else None
        website = get("Official Website")
        rid = f"IND-AGRI-{ds_id}"
        rows_to_insert.append(
            {
                "record_id": rid,
                "organisation_id": rid,
                "company_name": get("Investor Name"),
                "primary_category": get("Likely Class"),
                "secondary_category": "Agri / Food Deal Sweep",
                "country": "India",
                "official_website": website,
                "investment_interest_areas": get("Agri / Food Deal Evidence"),
                "preferred_sectors": get("Sector Groups"),
                "investment_focus": get("Likely Class"),
                "investment_stage": None,
                "currency": "INR",
                "min_investment_amount": None,
                "max_investment_amount": None,
                "geographic_preferences": "India",
                "activity_evidence": get("Agri / Food Deal Evidence"),
                "activity_evidence_url": None,
                "official_email": "Not publicly available",
                "email_type": "Not publicly available",
                "contact_page_url": website if website and website.startswith("http") else None,
                "public_phone": "Not publicly available",
                "source_url": get("Source"),
                "verification_status": "Needs Review",
                "last_verified_date": "2026-12-11",
                "additional_remarks": f"Deal Date: {get('Deal Date') or '-'} | Next Step: {get('Next Step') or '-'}",
                "outreach_status": "Ready for Outreach",
                "suggested_route": get("Next Step"),
                "source_file": "India_Agri_Scope_Audit_v2.xlsx",
            }
        )

    # 3. 'Audit - Approved 37' updates for existing IND-xxxx organisations with Strong/Partial/Weak agri match
    audit_rows = list(wb["Audit - Approved 37"].iter_rows(values_only=True))
    a_headers = [norm(h) or "" for h in audit_rows[0]]
    a_idx = {h: i for i, h in enumerate(a_headers)}
    audit_updates = []
    for r in audit_rows[1:]:
        org_id = norm(r[a_idx["Organisation ID"]]) if r and a_idx["Organisation ID"] < len(r) else None
        if not org_id:
            continue
        get = lambda col: norm(r[a_idx[col]]) if col in a_idx and a_idx[col] < len(r) else None
        rating = get("Agri Match Rating")
        if rating in ("Strong", "Partial", "Weak"):
            audit_updates.append(
                {
                    "organisation_id": org_id,
                    "rating": rating,
                    "groups": get("Matching Sector Groups") or "",
                    "evidence": get("Evidence Found") or "",
                    "url": get("Evidence URL") or "",
                    "rec": get("Recommendation") or "",
                }
            )

    wb.close()

    # Build SQL output
    lines = [
        "-- Add 95 new India Agri / Export / Lender / Grant / DFI organisations and update existing 37 India firms",
        "-- Run this in Supabase SQL Editor (click 'Run without RLS' if prompted, as RLS is already enabled).",
        "",
        f"INSERT INTO public.leads ({', '.join(lead_cols)}) VALUES",
    ]
    val_lines = [
        "(" + ", ".join(sql_lit(row[c]) for c in lead_cols) + ")"
        for row in rows_to_insert
    ]
    update_cols = [c for c in lead_cols if c not in ("record_id", "outreach_status")]
    update_set = ", ".join(f"{c} = EXCLUDED.{c}" for c in update_cols)
    lines.append(",\n".join(val_lines))
    lines.append(f"ON CONFLICT (record_id) DO UPDATE SET {update_set};")
    lines.append("")
    lines.append("-- Update existing approved India leads with Agri Scope Audit v2 findings")
    for u in audit_updates:
        note_line = f"[Agri Audit v2: {u['rating']} | {u['groups']}] {u['evidence']} ({u['rec']})"
        lines.append(
            "UPDATE public.leads SET "
            f"additional_remarks = CASE WHEN COALESCE(additional_remarks, '') LIKE '%[Agri Audit v2:%' THEN additional_remarks "
            f"ELSE TRIM(BOTH ' | ' FROM COALESCE(additional_remarks, '') || ' | ' || {sql_lit(note_line)}) END, "
            f"preferred_sectors = CASE WHEN COALESCE(preferred_sectors, '') ILIKE '%agri%' OR COALESCE(preferred_sectors, '') ILIKE '%food%' THEN preferred_sectors "
            f"ELSE TRIM(BOTH '; ' FROM COALESCE(preferred_sectors, '') || '; ' || {sql_lit('Agro & Food (' + u['groups'] + ')')}) END "
            f"WHERE organisation_id = {sql_lit(u['organisation_id'])};"
        )

    OUT_SQL.write_text("\n".join(lines), encoding="utf-8")
    print(f"Generated {OUT_SQL} ({OUT_SQL.stat().st_size} bytes)")
    print(f"New organisations inserted/upserted: {len(rows_to_insert)}")
    print(f"Existing India orgs updated with Agri Audit notes: {len(audit_updates)}")


if __name__ == "__main__":
    main()
