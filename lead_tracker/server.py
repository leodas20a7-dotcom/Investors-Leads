"""Flask backend API (Supabase-backed) and static file server for the Investor Lead Tracker."""

import csv
import datetime
import io
import os
import sqlite3
import ssl
from pathlib import Path

import openpyxl
import requests
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry
from flask import Flask, Response, jsonify, redirect, request, send_from_directory, session, url_for
from fpdf import FPDF

from import_leads import EXCEL_COLUMNS, FOLLOW_UP_FIELDS, import_excel_files, init_db

BASE_DIR = Path(__file__).resolve().parent
DB_PATH = BASE_DIR / "leads.db"
STATIC_DIR = BASE_DIR / "static"

SUPABASE_URL = os.environ.get("SUPABASE_URL", "https://gaaqzvfulaemefgjgyfx.supabase.co").rstrip("/")
SUPABASE_KEY = os.environ.get(
    "SUPABASE_ANON_KEY",
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdhYXF6dmZ1bGFlbWVmZ2pneWZ4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY4OTEwNjMsImV4cCI6MjExMjQ2NzA2M30.M-1BKDcOnkt7G2vjlMmnVUQaEI916aI8NNOe6X5-D9Q",
)

ALLOWED_STATUSES = [
    "Ready for Outreach",
    "Contacted",
    "Email Sent",
    "Follow-up Required",
    "Replied",
    "Meeting Scheduled",
    "Interested",
    "Not Interested",
    "No Response",
]

ACTIVE_OUTREACH_STATUSES = {
    "Contacted",
    "Email Sent",
    "Follow-up Required",
    "Replied",
    "Meeting Scheduled",
    "Interested",
}

CLOSED_STATUSES = {"Not Interested"}

SORTABLE_COLUMNS = {
    "record_id",
    "company_name",
    "country",
    "primary_category",
    "outreach_status",
    "next_follow_up_date",
    "last_follow_up_date",
    "verification_status",
    "updated_at",
}

SEARCH_FIELDS = [
    "record_id",
    "organisation_id",
    "company_name",
    "contact_person_name",
    "official_email",
    "city",
    "primary_category",
    "preferred_sectors",
    "investment_interest_areas",
    "marketing_owner",
    "marketing_notes",
]

app = Flask(__name__, static_folder=str(STATIC_DIR), static_url_path="/static")
app.secret_key = os.environ.get("FLASK_SECRET_KEY", "investor-leads-session-secret-2026")
app.config["PERMANENT_SESSION_LIFETIME"] = datetime.timedelta(days=7)

LOGIN_MOBILE = os.environ.get("LOGIN_MOBILE", "9585543555")
LOGIN_PASSWORD = os.environ.get("LOGIN_PASSWORD", "121312")


@app.before_request
def require_login():
    path = request.path
    if path in ("/login", "/api/login", "/api/logout") or path.startswith("/static/"):
        return None
    if not session.get("authenticated"):
        if path.startswith("/api/"):
            return jsonify({"error": "Authentication required"}), 401
        return redirect(url_for("login_page"))
    return None


def today_str() -> str:
    return datetime.date.today().strftime("%Y-%m-%d")


def sb_headers(extra: dict | None = None) -> dict:
    headers = {
        "apikey": SUPABASE_KEY,
        "Authorization": f"Bearer {SUPABASE_KEY}",
        "Content-Type": "application/json",
    }
    if extra:
        headers.update(extra)
    return headers


def _make_sb_session() -> requests.Session:
    class _TLSAdapter(HTTPAdapter):
        def init_poolmanager(self, *args, **kwargs):
            ctx = ssl.create_default_context()
            if hasattr(ssl, "OP_IGNORE_UNEXPECTED_EOF"):
                ctx.options |= ssl.OP_IGNORE_UNEXPECTED_EOF
            kwargs["ssl_context"] = ctx
            return super().init_poolmanager(*args, **kwargs)

    session = requests.Session()
    retry = Retry(total=3, backoff_factor=0.25, status_forcelist=[502, 503, 504])
    adapter = _TLSAdapter(max_retries=retry)
    session.mount("https://", adapter)
    return session


_SB_SESSION = _make_sb_session()


def sb_request(
    method: str,
    table_or_path: str,
    params: dict | None = None,
    json_body=None,
    extra_headers: dict | None = None,
):
    global _SB_SESSION
    url = f"{SUPABASE_URL}/rest/v1/{table_or_path.lstrip('/')}"
    last_err = None
    for attempt in range(3):
        try:
            resp = _SB_SESSION.request(
                method,
                url,
                params=params,
                json=json_body,
                headers=sb_headers(extra_headers),
                timeout=15,
            )
            if resp.status_code >= 400:
                raise RuntimeError(f"Supabase {method} {table_or_path} failed ({resp.status_code}): {resp.text}")
            if not resp.text:
                return None
            return resp.json()
        except (requests.exceptions.SSLError, requests.exceptions.ConnectionError) as exc:
            last_err = exc
            _SB_SESSION = _make_sb_session()
    raise last_err


def is_contact_ready(lead: dict) -> bool:
    email = (lead.get("official_email") or "").strip().lower()
    return email != "" and email not in ("not publicly available", "none", "n/a", "contact form only")


def filter_leads(rows: list[dict], args) -> list[dict]:
    q = (args.get("q") or "").strip().lower()
    country = (args.get("country") or "").strip()
    category = (args.get("category") or "").strip()
    status = (args.get("status") or "").strip()
    verification = (args.get("verification") or "").strip()
    owner = (args.get("owner") or "").strip()
    contact_ready = args.get("contact_ready") == "1"
    reminder = (args.get("reminder") or "").strip()
    today = today_str()

    result = []
    for r in rows:
        if q and not any(q in str(r.get(f) or "").lower() for f in SEARCH_FIELDS):
            continue
        if country and (r.get("country") or "") != country:
            continue
        if category and (r.get("primary_category") or "") != category:
            continue
        if status and (r.get("outreach_status") or "") != status:
            continue
        if verification and (r.get("verification_status") or "") != verification:
            continue
        if owner and (r.get("marketing_owner") or "") != owner:
            continue
        if contact_ready and not is_contact_ready(r):
            continue

        nf = (r.get("next_follow_up_date") or "").strip()
        st = r.get("outreach_status") or ""
        if reminder == "overdue":
            if not nf or nf >= today or st in CLOSED_STATUSES:
                continue
        elif reminder == "due_today":
            if nf != today or st in CLOSED_STATUSES:
                continue
        elif reminder == "upcoming":
            if not nf or nf <= today or st in CLOSED_STATUSES:
                continue
        elif reminder == "has_followup":
            if not nf:
                continue

        result.append(r)
    return result


def sort_leads(rows: list[dict], sort_col: str, order: str) -> list[dict]:
    if sort_col not in SORTABLE_COLUMNS:
        sort_col = "record_id"
    reverse = order.lower() == "desc"

    if sort_col == "next_follow_up_date":
        with_date = [r for r in rows if (r.get("next_follow_up_date") or "").strip()]
        without_date = [r for r in rows if not (r.get("next_follow_up_date") or "").strip()]
        with_date.sort(key=lambda r: (r.get("next_follow_up_date") or "", r.get("record_id") or ""), reverse=reverse)
        without_date.sort(key=lambda r: r.get("record_id") or "")
        return with_date + without_date

    return sorted(
        rows,
        key=lambda r: ((r.get(sort_col) or "").lower(), r.get("record_id") or ""),
        reverse=reverse,
    )


@app.route("/login", methods=["GET"])
def login_page():
    if session.get("authenticated"):
        return redirect(url_for("index"))
    return send_from_directory(STATIC_DIR, "login.html")


@app.route("/api/login", methods=["POST"])
def api_login():
    data = request.get_json(silent=True) or {}
    mobile = str(data.get("mobile") or "").strip().replace(" ", "")
    password = str(data.get("password") or "")
    if mobile == LOGIN_MOBILE and password == LOGIN_PASSWORD:
        session["authenticated"] = True
        session.permanent = True
        return jsonify({"status": "ok"})
    return jsonify({"error": "Invalid mobile number or password"}), 401


@app.route("/api/logout", methods=["POST"])
def api_logout():
    session.clear()
    return jsonify({"status": "ok"})


@app.route("/")
def index():
    index_file = STATIC_DIR / "index.html"
    if index_file.exists():
        return send_from_directory(STATIC_DIR, "index.html")
    return jsonify({"status": "ok", "message": "Investor Lead Tracker API (Supabase) is running."})


@app.route("/api/meta", methods=["GET"])
def get_meta():
    today = today_str()
    leads = sb_request("GET", "leads", params={"select": "*", "limit": "2000"}) or []
    excluded_rows = sb_request("GET", "excluded_firms", params={"select": "id", "limit": "2000"}) or []

    orgs = {r.get("organisation_id") for r in leads if r.get("organisation_id")}
    contact_ready = sum(1 for r in leads if is_contact_ready(r))

    overdue = 0
    due_today = 0
    upcoming = 0
    by_status: dict[str, int] = {}
    country_counts: dict[str, int] = {}
    categories_set: set[str] = set()
    verifications_set: set[str] = set()
    owners_set: set[str] = set()

    for r in leads:
        st = r.get("outreach_status") or "Ready for Outreach"
        by_status[st] = by_status.get(st, 0) + 1

        c = r.get("country")
        if c:
            country_counts[c] = country_counts.get(c, 0) + 1
        cat = r.get("primary_category")
        if cat:
            categories_set.add(cat)
        ver = r.get("verification_status")
        if ver:
            verifications_set.add(ver)
        own = (r.get("marketing_owner") or "").strip()
        if own:
            owners_set.add(own)

        nf = (r.get("next_follow_up_date") or "").strip()
        if nf and st not in CLOSED_STATUSES:
            if nf < today:
                overdue += 1
            elif nf == today:
                due_today += 1
            elif nf > today:
                upcoming += 1

    return jsonify(
        {
            "today": today,
            "statuses": ALLOWED_STATUSES,
            "countries": [{"country": k, "count": country_counts[k]} for k in sorted(country_counts)],
            "categories": sorted(categories_set),
            "verifications": sorted(verifications_set),
            "owners": sorted(owners_set),
            "counts": {
                "total": len(leads),
                "organisations": len(orgs),
                "contact_ready": contact_ready,
                "overdue": overdue,
                "due_today": due_today,
                "upcoming": upcoming,
                "excluded": len(excluded_rows),
                "by_status": by_status,
            },
        }
    )


@app.route("/api/leads", methods=["GET"])
def list_leads():
    rows = sb_request("GET", "leads", params={"select": "*", "limit": "2000"}) or []
    filtered = filter_leads(rows, request.args)
    sorted_rows = sort_leads(
        filtered,
        request.args.get("sort", "record_id"),
        request.args.get("order", "asc"),
    )
    return jsonify({"count": len(sorted_rows), "leads": sorted_rows})


@app.route("/api/leads/<record_id>", methods=["GET"])
def get_lead(record_id: str):
    rows = sb_request("GET", "leads", params={"record_id": f"eq.{record_id}", "select": "*"}) or []
    if not rows:
        return jsonify({"error": "Lead not found"}), 404
    lead = rows[0]

    logs = (
        sb_request(
            "GET",
            "follow_up_logs",
            params={"record_id": f"eq.{record_id}", "order": "id.desc", "select": "*"},
        )
        or []
    )

    siblings = (
        sb_request(
            "GET",
            "leads",
            params={
                "organisation_id": f"eq.{lead.get('organisation_id')}",
                "record_id": f"neq.{record_id}",
                "select": "record_id,contact_person_name,designation,contact_priority,official_email,outreach_status",
                "order": "record_id.asc",
            },
        )
        or []
    )

    return jsonify({"lead": lead, "logs": logs, "sibling_contacts": siblings})


@app.route("/api/leads/<record_id>", methods=["PATCH"])
def update_lead(record_id: str):
    data = request.get_json(silent=True) or {}
    now_ts = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    today = today_str()

    rows = sb_request("GET", "leads", params={"record_id": f"eq.{record_id}", "select": "*"}) or []
    if not rows:
        return jsonify({"error": "Lead not found"}), 404
    existing = rows[0]

    new_status = data.get("outreach_status", existing.get("outreach_status"))
    if new_status not in ALLOWED_STATUSES:
        return jsonify({"error": f"Invalid status: {new_status}"}), 400

    def clean(v):
        if v is None:
            return None
        s = str(v).strip()
        return s if s != "" else None

    date_first = clean(data.get("date_first_contacted", existing.get("date_first_contacted")))
    last_followup = clean(data.get("last_follow_up_date", existing.get("last_follow_up_date")))
    next_followup = clean(data.get("next_follow_up_date", existing.get("next_follow_up_date")))
    owner = clean(data.get("marketing_owner", existing.get("marketing_owner")))
    notes = clean(data.get("marketing_notes", existing.get("marketing_notes")))

    status_changed = new_status != existing.get("outreach_status")
    if status_changed and new_status in ACTIVE_OUTREACH_STATUSES:
        if not date_first:
            date_first = today
        if "last_follow_up_date" not in data:
            last_followup = today

    updated_rows = sb_request(
        "PATCH",
        "leads",
        params={"record_id": f"eq.{record_id}"},
        json_body={
            "outreach_status": new_status,
            "date_first_contacted": date_first,
            "last_follow_up_date": last_followup,
            "next_follow_up_date": next_followup,
            "marketing_owner": owner,
            "marketing_notes": notes,
            "updated_at": now_ts,
        },
        extra_headers={"Prefer": "return=representation"},
    )

    log_note = clean(data.get("log_note"))
    should_log = status_changed or log_note or (next_followup != existing.get("next_follow_up_date"))
    if should_log and data.get("add_log", True):
        action_type = "Status Update" if status_changed else "Follow-up Updated"
        sb_request(
            "POST",
            "follow_up_logs",
            json_body={
                "record_id": record_id,
                "action_type": action_type,
                "old_status": existing.get("outreach_status"),
                "new_status": new_status,
                "note": log_note or (f"Status changed to {new_status}" if status_changed else "Follow-up details updated"),
                "owner": owner,
                "next_follow_up_date": next_followup,
                "created_at": now_ts,
            },
        )

    logs = (
        sb_request(
            "GET",
            "follow_up_logs",
            params={"record_id": f"eq.{record_id}", "order": "id.desc", "select": "*"},
        )
        or []
    )

    return jsonify({"lead": updated_rows[0], "logs": logs})


@app.route("/api/leads/<record_id>/logs", methods=["POST"])
def add_lead_log(record_id: str):
    data = request.get_json(silent=True) or {}
    note = (data.get("note") or "").strip()
    if not note:
        return jsonify({"error": "Note is required"}), 400

    action_type = (data.get("action_type") or "Follow-up Note").strip()
    owner = (data.get("owner") or "").strip() or None
    next_followup = (data.get("next_follow_up_date") or "").strip() or None
    now_ts = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    today = today_str()

    rows = sb_request("GET", "leads", params={"record_id": f"eq.{record_id}", "select": "*"}) or []
    if not rows:
        return jsonify({"error": "Lead not found"}), 404
    existing = rows[0]

    sb_request(
        "POST",
        "follow_up_logs",
        json_body={
            "record_id": record_id,
            "action_type": action_type,
            "old_status": existing.get("outreach_status"),
            "new_status": existing.get("outreach_status"),
            "note": note,
            "owner": owner or existing.get("marketing_owner"),
            "next_follow_up_date": next_followup if next_followup is not None else existing.get("next_follow_up_date"),
            "created_at": now_ts,
        },
    )

    patch_payload = {
        "last_follow_up_date": today,
        "updated_at": now_ts,
    }
    if next_followup is not None:
        patch_payload["next_follow_up_date"] = next_followup
    if owner is not None:
        patch_payload["marketing_owner"] = owner

    updated_rows = sb_request(
        "PATCH",
        "leads",
        params={"record_id": f"eq.{record_id}"},
        json_body=patch_payload,
        extra_headers={"Prefer": "return=representation"},
    )

    logs = (
        sb_request(
            "GET",
            "follow_up_logs",
            params={"record_id": f"eq.{record_id}", "order": "id.desc", "select": "*"},
        )
        or []
    )

    return jsonify({"lead": updated_rows[0], "logs": logs}), 201


@app.route("/api/export/<fmt>", methods=["GET"])
def export_leads(fmt: str):
    if fmt not in ("csv", "xlsx", "pdf"):
        return jsonify({"error": "Format must be csv, xlsx, or pdf"}), 400

    all_rows = sb_request("GET", "leads", params={"select": "*", "limit": "2000"}) or []
    rows = sort_leads(filter_leads(all_rows, request.args), "country", "asc")

    headers = [excel_col for excel_col, _ in EXCEL_COLUMNS]
    db_cols = [db_col for _, db_col in EXCEL_COLUMNS]
    timestamp = datetime.datetime.now().strftime("%Y%m%d_%H%M")

    if fmt == "csv":
        output = io.StringIO()
        writer = csv.writer(output)
        writer.writerow(headers)
        for r in rows:
            writer.writerow([r.get(col) or "" for col in db_cols])
        return Response(
            output.getvalue(),
            mimetype="text/csv",
            headers={"Content-Disposition": f"attachment; filename=investor_leads_{timestamp}.csv"},
        )

    if fmt == "pdf":
        def pdf_safe(val, max_len=None):
            text = str(val or "").replace("\n", " ").replace("\r", " ").strip()
            if max_len and len(text) > max_len:
                text = text[: max_len - 3] + "..."
            return text.encode("latin-1", "replace").decode("latin-1")

        pdf = FPDF(orientation="L", unit="mm", format="A4")
        pdf.set_auto_page_break(auto=True, margin=12)
        pdf.add_page()

        pdf.set_font("Helvetica", "B", 14)
        pdf.cell(0, 8, "Investor Leads Report", new_x="LMARGIN", new_y="NEXT")
        pdf.set_font("Helvetica", "", 9)
        filter_bits = []
        for k in ("country", "category", "status", "verification", "reminder", "q"):
            v = (request.args.get(k) or "").strip()
            if v:
                filter_bits.append(f"{k}: {v}")
        if request.args.get("contact_ready") == "1":
            filter_bits.append("Has Email only")
        scope_label = " | ".join(filter_bits) if filter_bits else "Entire Database (All Leads)"
        pdf.cell(
            0,
            6,
            pdf_safe(f"Generated: {today_str()}   |   Total Leads: {len(rows)}   |   Scope: {scope_label}"),
            new_x="LMARGIN",
            new_y="NEXT",
        )
        pdf.ln(2)

        col_specs = [
            ("ID", 23),
            ("Firm", 44),
            ("Country / City", 34),
            ("Category", 30),
            ("Contact", 42),
            ("Email / Phone", 50),
            ("Status", 24),
            ("Next", 20),
            ("Admin", 16),
        ]

        def draw_table_header():
            pdf.set_fill_color(241, 245, 249)
            pdf.set_font("Helvetica", "B", 8)
            for label, width in col_specs:
                pdf.cell(width, 7, label, border=1, fill=True)
            pdf.ln()

        draw_table_header()
        pdf.set_font("Helvetica", "", 7.5)
        for r in rows:
            if pdf.get_y() > 186:
                pdf.add_page()
                draw_table_header()
                pdf.set_font("Helvetica", "", 7.5)

            location = ", ".join(p for p in [r.get("country"), r.get("city")] if p)
            contact = " - ".join(p for p in [r.get("contact_person_name"), r.get("designation")] if p)
            reach = r.get("official_email") or r.get("public_phone") or r.get("email_type") or ""
            vals = [
                pdf_safe(r.get("record_id"), 14),
                pdf_safe(r.get("company_name"), 28),
                pdf_safe(location, 22),
                pdf_safe(r.get("primary_category"), 19),
                pdf_safe(contact, 27),
                pdf_safe(reach, 33),
                pdf_safe(r.get("outreach_status"), 15),
                pdf_safe(r.get("next_follow_up_date"), 12),
                pdf_safe(r.get("marketing_owner"), 10),
            ]
            for (_, width), val in zip(col_specs, vals):
                pdf.cell(width, 6, val, border=1)
            pdf.ln()

        return Response(
            bytes(pdf.output()),
            mimetype="application/pdf",
            headers={"Content-Disposition": f"attachment; filename=investor_leads_{timestamp}.pdf"},
        )

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Investor Leads"
    ws.append(headers)
    for r in rows:
        ws.append([r.get(col) for col in db_cols])

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    return Response(
        buf.getvalue(),
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename=investor_leads_{timestamp}.xlsx"},
    )


@app.route("/api/excluded", methods=["GET"])
def list_excluded():
    q = (request.args.get("q") or "").strip().lower()
    country = (request.args.get("country") or "").strip().lower()

    rows = (
        sb_request(
            "GET",
            "excluded_firms",
            params={"select": "*", "order": "country.asc,organisation_name.asc", "limit": "1000"},
        )
        or []
    )

    filtered = []
    for r in rows:
        if q:
            hay = " ".join(
                str(r.get(f) or "")
                for f in ("organisation_name", "country", "category_considered", "exclusion_reason", "remarks")
            ).lower()
            if q not in hay:
                continue
        if country:
            c_val = (r.get("country") or "").lower()
            s_val = (r.get("source_file") or "").lower()
            if country not in c_val and country.replace(" ", "_") not in s_val:
                continue
        filtered.append(r)

    return jsonify({"count": len(filtered), "excluded": filtered})


@app.route("/api/sync", methods=["POST"])
def sync_excels():
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        init_db(conn)
        summary = import_excel_files(conn)
        local_leads = [dict(r) for r in conn.execute("SELECT * FROM leads").fetchall()]
        local_excluded = [dict(r) for r in conn.execute("SELECT * FROM excluded_firms").fetchall()]

    # Upsert static research fields into Supabase without overwriting remote follow-up progress
    existing_sb = sb_request("GET", "leads", params={"select": "record_id", "limit": "2000"}) or []
    existing_ids = {r["record_id"] for r in existing_sb}

    to_insert = []
    to_update = []
    for row in local_leads:
        if row["record_id"] in existing_ids:
            static_row = {k: v for k, v in row.items() if k not in FOLLOW_UP_FIELDS and k != "created_at"}
            to_update.append(static_row)
        else:
            to_insert.append(row)

    if to_insert:
        sb_request(
            "POST",
            "leads",
            params={"on_conflict": "record_id"},
            json_body=to_insert,
            extra_headers={"Prefer": "resolution=merge-duplicates"},
        )
    if to_update:
        sb_request(
            "POST",
            "leads",
            params={"on_conflict": "record_id"},
            json_body=to_update,
            extra_headers={"Prefer": "resolution=merge-duplicates"},
        )

    # Refresh excluded_firms in Supabase
    sb_request("DELETE", "excluded_firms", params={"id": "gt.0"})
    if local_excluded:
        clean_ex = [{k: v for k, v in r.items() if k != "id"} for r in local_excluded]
        sb_request("POST", "excluded_firms", json_body=clean_ex)

    return jsonify({"status": "ok", "summary": summary})


if __name__ == "__main__":
    print(f"Starting Investor Lead Tracker (Supabase: {SUPABASE_URL}) at http://127.0.0.1:5050")
    app.run(host="127.0.0.1", port=5050, debug=False)
