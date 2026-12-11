"""Sync verified emails and Contact Us / Pitch URLs from India_Agri_Scope_Audit_v3.xlsx into Supabase."""

import re
import sqlite3
import sys
from pathlib import Path
import openpyxl

sys.path.insert(0, str(Path(__file__).resolve().parent))
import server

BASE_DIR = Path(__file__).resolve().parent.parent
V3_XLSX = BASE_DIR / "India_Agri_Scope_Audit_v3.xlsx"
DB_PATH = Path(__file__).resolve().parent / "leads.db"


def norm(v):
    if v is None:
        return None
    s = str(v).strip()
    return s if s != "" else None


def extract_email(*candidates) -> tuple[str | None, str | None]:
    """Return (email, email_type) preferring Named Email over Generic Email."""
    named, generic = candidates[0], candidates[1]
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
    wb = openpyxl.load_workbook(V3_XLSX, read_only=True, data_only=True)
    sheets = [
        ("Audit - Approved 37", "Organisation ID", ""),
        ("New - Equity Investors", "New ID", "IND-AGRI-"),
        ("Deal Sweep Investors", "ID", "IND-AGRI-"),
        ("New - Lenders", "New ID", "IND-AGRI-"),
        ("New - Export & Trade Finance", "New ID", "IND-AGRI-"),
        ("New - Credit Agencies & Guar.", "New ID", "IND-AGRI-"),
        ("New - Grants & Govt Schemes", "New ID", "IND-AGRI-"),
        ("New - DFIs", "New ID", "IND-AGRI-"),
    ]

    updates_by_org = {}
    for sname, id_col, prefix in sheets:
        rows = list(wb[sname].iter_rows(values_only=True))
        headers = [norm(h) or "" for h in rows[0]]
        idx = {h: i for i, h in enumerate(headers)}
        for r in rows[1:]:
            raw_id = norm(r[idx[id_col]]) if id_col in idx and idx[id_col] < len(r) else None
            if not raw_id:
                continue
            get = lambda col: norm(r[idx[col]]) if col in idx and idx[col] < len(r) else None

            org_id = f"{prefix}{raw_id}"
            email, etype = extract_email(get("Named Email (official page)"), get("Official Generic Email"))
            contact_url = extract_url(get("Contact Page / Redirect URL")) or extract_url(get("Pitch / Application URL"))
            source_url = extract_url(get("Contact Source URL"))
            note = get("Contact Note")

            if email or contact_url or source_url or note:
                updates_by_org[org_id] = {
                    "email": email,
                    "email_type": etype,
                    "contact_url": contact_url,
                    "source_url": source_url,
                    "note": note,
                }
    wb.close()

    sb_rows = server.sb_request(
        "GET",
        "leads",
        params={
            "select": "record_id,organisation_id,official_email,email_source_url,contact_page_url",
            "limit": "2000",
        },
    )

    email_added = 0
    cp_updated = 0
    orgs_updated = set()

    for r in sb_rows:
        org_id = r.get("organisation_id")
        if org_id not in updates_by_org:
            continue
        upd = updates_by_org[org_id]
        patch = {}

        if upd["email"] and not server.is_contact_ready(r):
            patch["official_email"] = upd["email"]
            patch["email_type"] = upd["email_type"]
            email_added += 1

        if upd["contact_url"] and upd["contact_url"] != r.get("contact_page_url"):
            patch["contact_page_url"] = upd["contact_url"]
            cp_updated += 1

        if upd["source_url"] and not (r.get("email_source_url") or "").startswith("http"):
            patch["email_source_url"] = upd["source_url"]

        if patch:
            server.sb_request(
                "PATCH",
                "leads",
                params={"record_id": f"eq.{r['record_id']}"},
                json_body=patch,
            )
            orgs_updated.add(org_id)

    if DB_PATH.exists():
        with sqlite3.connect(DB_PATH) as conn:
            for r in sb_rows:
                org_id = r.get("organisation_id")
                if org_id not in updates_by_org:
                    continue
                upd = updates_by_org[org_id]
                if upd["contact_url"]:
                    conn.execute(
                        "UPDATE leads SET contact_page_url = ? WHERE record_id = ?",
                        (upd["contact_url"], r["record_id"]),
                    )
                if upd["email"] and not server.is_contact_ready(r):
                    conn.execute(
                        "UPDATE leads SET official_email = ?, email_type = ? WHERE record_id = ?",
                        (upd["email"], upd["email_type"], r["record_id"]),
                    )
            conn.commit()

    # Final stats
    final_rows = server.sb_request(
        "GET",
        "leads",
        params={"select": "record_id,official_email,official_website,email_source_url,contact_page_url", "limit": "2000"},
    )
    has_email = sum(1 for r in final_rows if server.is_contact_ready(r))
    has_cp = sum(
        1 for r in final_rows
        if not server.is_contact_ready(r)
        and ((r.get("contact_page_url") or "").startswith("http") or (r.get("email_source_url") or "").startswith("http"))
    )
    print(f"Organisations updated from v3: {len(orgs_updated)}")
    print(f"Rows given new public email: {email_added}")
    print(f"Rows given updated Contact/Pitch URL: {cp_updated}")
    print(f"Total Supabase leads with Email now: {has_email} / {len(final_rows)}")
    print(f"Remaining no-email rows with Contact Page URL: {has_cp}")


if __name__ == "__main__":
    main()
