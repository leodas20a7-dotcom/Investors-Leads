"""Generate supabase_seed.sql from lead_tracker/leads.db."""

import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "leads.db"
OUT_PATH = BASE_DIR / "supabase_seed.sql"


def sql_lit(val) -> str:
    if val is None:
        return "NULL"
    return "'" + str(val).replace("'", "''") + "'"


def main() -> None:
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        lead_cols = [r[1] for r in conn.execute("PRAGMA table_info(leads)").fetchall()]
        leads = conn.execute("SELECT * FROM leads ORDER BY record_id").fetchall()
        excluded = conn.execute("SELECT * FROM excluded_firms ORDER BY id").fetchall()

    lines = ["-- Seed all leads and excluded firms into Supabase", ""]
    col_list = ", ".join(lead_cols)
    update_cols = [c for c in lead_cols if c not in ("record_id", "created_at")]
    update_set = ", ".join(f"{c} = EXCLUDED.{c}" for c in update_cols)

    lines.append(f"INSERT INTO public.leads ({col_list}) VALUES")
    value_rows = [
        "(" + ", ".join(sql_lit(r[c]) for c in lead_cols) + ")"
        for r in leads
    ]
    lines.append(",\n".join(value_rows))
    lines.append(f"ON CONFLICT (record_id) DO UPDATE SET {update_set};")
    lines.append("")

    ex_cols = [
        "organisation_name",
        "country",
        "official_website",
        "category_considered",
        "exclusion_reason",
        "evidence_url",
        "checked_date",
        "checked_by",
        "remarks",
        "source_file",
    ]
    lines.append("TRUNCATE TABLE public.excluded_firms RESTART IDENTITY;")
    lines.append(f"INSERT INTO public.excluded_firms ({', '.join(ex_cols)}) VALUES")
    ex_rows = [
        "(" + ", ".join(sql_lit(r[c]) for c in ex_cols) + ")"
        for r in excluded
    ]
    lines.append(",\n".join(ex_rows) + ";")

    OUT_PATH.write_text("\n".join(lines), encoding="utf-8")
    print(f"Generated {OUT_PATH} ({OUT_PATH.stat().st_size} bytes) | leads: {len(leads)} | excluded: {len(excluded)}")


if __name__ == "__main__":
    main()
