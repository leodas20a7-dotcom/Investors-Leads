"""Import investor leads, suggested outreach routes, and excluded firms from all Excel databases into SQLite."""

import datetime
import glob
import os
import sqlite3
from pathlib import Path
import openpyxl

BASE_DIR = Path(__file__).resolve().parent.parent
DB_PATH = Path(__file__).resolve().parent / "leads.db"

# Exact mapping of the 43 Excel columns in 'Investor Leads' (row 2) to SQLite column names.
EXCEL_COLUMNS = [
    ("Record ID", "record_id"),
    ("Organisation ID", "organisation_id"),
    ("Company / Fund Name", "company_name"),
    ("Primary Category", "primary_category"),
    ("Secondary Category", "secondary_category"),
    ("Regulatory Registration", "regulatory_registration"),
    ("Country", "country"),
    ("City / Headquarters", "city"),
    ("Official Website", "official_website"),
    ("Company LinkedIn URL", "company_linkedin_url"),
    ("Investment Interest Areas", "investment_interest_areas"),
    ("Preferred Industries / Sectors", "preferred_sectors"),
    ("Investment Focus", "investment_focus"),
    ("Investment Stage", "investment_stage"),
    ("Currency", "currency"),
    ("Minimum Investment Amount", "min_investment_amount"),
    ("Maximum Investment Amount", "max_investment_amount"),
    ("Typical Investment Ticket Size", "typical_ticket_size"),
    ("Ticket Size Basis", "ticket_size_basis"),
    ("Ticket Size Source URL", "ticket_size_source_url"),
    ("Geographic Investment Preferences", "geographic_preferences"),
    ("Activity Evidence", "activity_evidence"),
    ("Activity Evidence URL", "activity_evidence_url"),
    ("Contact Person Name", "contact_person_name"),
    ("Designation", "designation"),
    ("Contact Priority", "contact_priority"),
    ("Official Business Email", "official_email"),
    ("Email Type", "email_type"),
    ("Email Source Level", "email_source_level"),
    ("Email Source URL", "email_source_url"),
    ("Public Business Phone Number", "public_phone"),
    ("Contact Person LinkedIn URL", "contact_linkedin_url"),
    ("Source URL", "source_url"),
    ("Information Verification Status", "verification_status"),
    ("Last Verified Date", "last_verified_date"),
    ("Verified By", "verified_by"),
    ("Additional Remarks", "additional_remarks"),
    ("Outreach Status", "outreach_status"),
    ("Date First Contacted", "date_first_contacted"),
    ("Last Follow-up Date", "last_follow_up_date"),
    ("Next Follow-up Date", "next_follow_up_date"),
    ("Marketing Owner", "marketing_owner"),
    ("Marketing Notes", "marketing_notes"),
]

FOLLOW_UP_FIELDS = {
    "outreach_status",
    "date_first_contacted",
    "last_follow_up_date",
    "next_follow_up_date",
    "marketing_owner",
    "marketing_notes",
}


def normalize_cell(value):
    """Convert Excel cell values into clean strings or None."""
    if value is None:
        return None
    if isinstance(value, (datetime.datetime, datetime.date)):
        return value.strftime("%Y-%m-%d")
    text = str(value).strip()
    return text if text != "" else None


def init_db(conn: sqlite3.Connection) -> None:
    """Create or migrate the leads, follow_up_logs, and excluded_firms tables."""
    col_defs = ",\n        ".join(
        f"{db_col} TEXT PRIMARY KEY" if db_col == "record_id" else f"{db_col} TEXT"
        for _, db_col in EXCEL_COLUMNS
    )
    conn.execute(
        f"""
        CREATE TABLE IF NOT EXISTS leads (
            {col_defs},
            suggested_route TEXT,
            contact_page_url TEXT,
            source_file TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """
    )

    # Migrate existing leads table if suggested_route or contact_page_url was not present yet.
    existing_cols = {row[1] for row in conn.execute("PRAGMA table_info(leads)").fetchall()}
    if "suggested_route" not in existing_cols:
        conn.execute("ALTER TABLE leads ADD COLUMN suggested_route TEXT")
    if "contact_page_url" not in existing_cols:
        conn.execute("ALTER TABLE leads ADD COLUMN contact_page_url TEXT")

    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS follow_up_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            record_id TEXT NOT NULL,
            action_type TEXT NOT NULL,
            old_status TEXT,
            new_status TEXT,
            note TEXT,
            owner TEXT,
            next_follow_up_date TEXT,
            created_at TEXT NOT NULL,
            FOREIGN KEY (record_id) REFERENCES leads (record_id)
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS excluded_firms (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            organisation_name TEXT NOT NULL,
            country TEXT,
            official_website TEXT,
            category_considered TEXT,
            exclusion_reason TEXT,
            evidence_url TEXT,
            checked_date TEXT,
            checked_by TEXT,
            remarks TEXT,
            source_file TEXT
        )
        """
    )
    conn.execute("CREATE INDEX IF NOT EXISTS idx_leads_country ON leads(country)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(outreach_status)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_leads_next_followup ON leads(next_follow_up_date)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_logs_record ON follow_up_logs(record_id)")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_excluded_country ON excluded_firms(country)")
    conn.commit()


def _extract_suggested_routes(wb) -> dict[str, str]:
    """Read Organisation ID -> Suggested Route mapping from 'No Public Email' sheet."""
    routes: dict[str, str] = {}
    if "No Public Email" not in wb.sheetnames:
        return routes

    rows = list(wb["No Public Email"].iter_rows(values_only=True))
    if len(rows) < 2:
        return routes

    headers = [normalize_cell(h) or "" for h in rows[0]]
    if "Organisation ID" not in headers or "Suggested Route" not in headers:
        return routes

    org_idx = headers.index("Organisation ID")
    route_idx = headers.index("Suggested Route")
    for row in rows[1:]:
        org_id = normalize_cell(row[org_idx]) if org_idx < len(row) else None
        route = normalize_cell(row[route_idx]) if route_idx < len(row) else None
        if org_id and route:
            routes[org_id] = route
    return routes


def _extract_excluded_firms(wb, filename: str) -> list[tuple]:
    """Read rows from 'Excluded-Inactive' sheet."""
    if "Excluded-Inactive" not in wb.sheetnames:
        return []

    rows = list(wb["Excluded-Inactive"].iter_rows(values_only=True))
    if len(rows) < 2:
        return []

    headers = [normalize_cell(h) or "" for h in rows[0]]
    col_map = {name: idx for idx, name in enumerate(headers)}
    fields = [
        "Organisation Name",
        "Country",
        "Official Website",
        "Category Considered",
        "Exclusion Reason",
        "Evidence URL",
        "Checked Date",
        "Checked By",
        "Remarks",
    ]
    extracted = []
    for row in rows[1:]:
        org_name = normalize_cell(row[col_map["Organisation Name"]]) if "Organisation Name" in col_map and col_map["Organisation Name"] < len(row) else None
        if not org_name:
            continue
        vals = [
            normalize_cell(row[col_map[f]]) if f in col_map and col_map[f] < len(row) else None
            for f in fields
        ]
        extracted.append(tuple(vals) + (filename,))
    return extracted


def import_excel_files(conn: sqlite3.Connection) -> dict:
    """Read all *.xlsx files in BASE_DIR and sync into SQLite."""
    excel_files = sorted(glob.glob(str(BASE_DIR / "*.xlsx")))
    if not excel_files:
        raise FileNotFoundError(f"No .xlsx files found in {BASE_DIR}")

    now = datetime.datetime.now().isoformat(timespec="seconds")
    db_cols = [db_col for _, db_col in EXCEL_COLUMNS]
    expected_headers = [excel_col for excel_col, _ in EXCEL_COLUMNS]

    summary = {"files": [], "inserted": 0, "updated": 0, "removed": 0, "excluded": 0}
    seen_record_ids: set[str] = set()
    all_excluded: list[tuple] = []

    for file_path in excel_files:
        filename = os.path.basename(file_path)
        wb = openpyxl.load_workbook(file_path, read_only=True, data_only=True)

        routes_by_org = _extract_suggested_routes(wb)
        all_excluded.extend(_extract_excluded_firms(wb, filename))

        if "Investor Leads" not in wb.sheetnames:
            wb.close()
            continue

        ws = wb["Investor Leads"]
        rows = list(ws.iter_rows(values_only=True))
        wb.close()

        if len(rows) < 2:
            continue

        headers = [normalize_cell(h) for h in rows[1][: len(expected_headers)]]
        if headers != expected_headers:
            raise ValueError(
                f"Header mismatch in {filename}. Expected {expected_headers}, got {headers}"
            )

        file_count = 0
        for row in rows[2:]:
            record_id = normalize_cell(row[0]) if row else None
            if not record_id:
                continue

            seen_record_ids.add(record_id)
            values = {
                db_col: normalize_cell(row[idx] if idx < len(row) else None)
                for idx, (_, db_col) in enumerate(EXCEL_COLUMNS)
            }
            if not values["outreach_status"] or values["outreach_status"] == "New":
                values["outreach_status"] = "Ready for Outreach"

            suggested_route = routes_by_org.get(values["organisation_id"] or "")

            existing = conn.execute(
                "SELECT record_id FROM leads WHERE record_id = ?", (record_id,)
            ).fetchone()

            if existing is None:
                all_cols = db_cols + ["suggested_route", "source_file", "created_at", "updated_at"]
                placeholders = ", ".join(["?"] * len(all_cols))
                conn.execute(
                    f"INSERT INTO leads ({', '.join(all_cols)}) VALUES ({placeholders})",
                    [values[c] for c in db_cols] + [suggested_route, filename, now, now],
                )
                summary["inserted"] += 1
            else:
                # Refresh static research fields without overwriting local follow-up progress.
                static_cols = [c for c in db_cols if c != "record_id" and c not in FOLLOW_UP_FIELDS]
                assignments = ", ".join(f"{c} = ?" for c in static_cols)
                conn.execute(
                    f"UPDATE leads SET {assignments}, suggested_route = ?, source_file = ?, updated_at = ? WHERE record_id = ?",
                    [values[c] for c in static_cols] + [suggested_route, filename, now, record_id],
                )
                summary["updated"] += 1

            file_count += 1

        summary["files"].append((filename, file_count))

    # Remove leads that are no longer present in any current Excel file.
    if seen_record_ids:
        existing_ids = {row[0] for row in conn.execute("SELECT record_id FROM leads").fetchall()}
        stale_ids = existing_ids - seen_record_ids
        if stale_ids:
            conn.executemany("DELETE FROM leads WHERE record_id = ?", [(rid,) for rid in stale_ids])
            summary["removed"] = len(stale_ids)

    # Refresh excluded_firms table cleanly.
    conn.execute("DELETE FROM excluded_firms")
    if all_excluded:
        conn.executemany(
            """
            INSERT INTO excluded_firms (
                organisation_name, country, official_website, category_considered,
                exclusion_reason, evidence_url, checked_date, checked_by, remarks, source_file
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            all_excluded,
        )
    summary["excluded"] = len(all_excluded)

    conn.commit()
    return summary


def main() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with sqlite3.connect(DB_PATH) as conn:
        init_db(conn)
        summary = import_excel_files(conn)

        total = conn.execute("SELECT COUNT(*) FROM leads").fetchone()[0]
        orgs = conn.execute("SELECT COUNT(DISTINCT organisation_id) FROM leads").fetchone()[0]
        with_route = conn.execute(
            "SELECT COUNT(*) FROM leads WHERE suggested_route IS NOT NULL"
        ).fetchone()[0]
        excluded_cnt = conn.execute("SELECT COUNT(*) FROM excluded_firms").fetchone()[0]
        countries_cnt = conn.execute("SELECT COUNT(DISTINCT country) FROM leads").fetchone()[0]

    print(f"Database synced: {DB_PATH}")
    for fname, cnt in summary["files"]:
        print(f"  - {fname}: {cnt} rows")
    print(
        f"Inserted: {summary['inserted']}, Updated: {summary['updated']}, "
        f"Removed stale: {summary['removed']}"
    )
    print(f"Total contacts in DB: {total} across {orgs} organisations in {countries_cnt} countries")
    print(f"Contacts with Suggested Route: {with_route}")
    print(f"Excluded-Inactive firms imported: {excluded_cnt}")


if __name__ == "__main__":
    main()
