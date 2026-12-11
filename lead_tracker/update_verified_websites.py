"""Update verified official websites, emails, and contact pages for no-website leads in Supabase."""

import sqlite3
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import server

DB_PATH = Path(__file__).resolve().parent / "leads.db"

UPDATES = [
    ("IND-0037-C1", "https://www.truenorth.co.in", "contact@truenorth.co.in", None),
    ("IND-AGRI-LN-12", "https://www.jai-kisan.com", "contact@jai-kisan.com", None),
    ("IND-AGRI-LN-13", "https://www.avantifinance.in", "customerservice@avantifinance.in", None),
    ("IND-AGRI-LN-14", "https://www.maanaveeya.org", "office.in@oikocredit.org", None),
    ("IND-AGRI-DS-01", "https://www.v3.ventures", "hello@v3.ventures", None),
    ("IND-AGRI-DS-07", "https://www.wehventures.com", None, "https://www.wehventures.com"),
    ("IND-AGRI-DS-27", "https://www.ivycapventures.com", "investor-relations@ivycapventures.com", None),
    ("IND-AGRI-DS-28", "https://www.unicornivc.com", "info@unicornivc.com", "https://www.unicornivc.com/submit-your-pitch"),
    ("IND-AGRI-DS-13", "https://www.unicornivc.com", "info@unicornivc.com", "https://www.unicornivc.com/submit-your-pitch"),
    ("IND-AGRI-DS-12", "https://www.jmfl.com", "investor@jmfl.com", None),
    ("IND-AGRI-DS-24", "https://www.faad.in", "info@faad.in", None),
    ("IND-AGRI-DS-25", "https://www.equanimityinvestments.com", "contact@equanimity.vc", None),
    ("IND-AGRI-DS-14", "https://growx.vc", "startups@growx.vc", None),
    ("IND-AGRI-DS-18", "https://climateangels.in", "invest@climateangels.in", None),
    ("IND-AGRI-DS-19", "https://nativelead.org", "vedhaviswanathan@nativelead.org", None),
    ("IND-AGRI-DS-20", "https://www.keiretsuforum.in", "Pitch@keiretsuforum.in", None),
    ("IND-AGRI-DS-22", "https://jitojiif.com", "jan@jitojiif.com", None),
    ("OMN-0006-C1", "https://ominvest.com", "info@ominvest.com", None),
    ("OMN-0006-C2", "https://ominvest.com", "info@ominvest.com", None),
    ("QAT-0003-C1", "https://www.rasmalventures.com", "info@rasmal.vc", None),
    ("MYS-0002-C1", "https://kairous.com", "enquiry@kairous.com", None),
    ("SGP-0002-C1", "https://www.primemoversequity.com", "info@primemoversequity.com", None),
    ("IND-AGRI-DS-04", "https://ev2.vc", "Team@Ev2.vc", None),
    ("IND-AGRI-DS-11", "https://www.bidra.vc", None, "https://www.bidra.vc/"),
    ("IND-AGRI-DS-08", "https://spiral-ventures.com", "contact.asia@spiral-ventures.com", None),
    ("IND-AGRI-DS-21", "https://iim-can.com", "team@iim-can.com", "https://iim-can.com/contact-us"),
]


def main() -> None:
    for rid, site, email, cp in UPDATES:
        patch = {"official_website": site}
        if email:
            patch["official_email"] = email
            patch["email_type"] = "Generic inbox"
        if cp:
            patch["contact_page_url"] = cp
        server.sb_request("PATCH", "leads", params={"record_id": f"eq.{rid}"}, json_body=patch)

    if DB_PATH.exists():
        with sqlite3.connect(DB_PATH) as conn:
            for rid, site, email, cp in UPDATES:
                if email:
                    conn.execute(
                        "UPDATE leads SET official_website = ?, official_email = ?, email_type = ? WHERE record_id = ?",
                        (site, email, "Generic inbox", rid),
                    )
                else:
                    conn.execute("UPDATE leads SET official_website = ? WHERE record_id = ?", (site, rid))
                if cp:
                    conn.execute("UPDATE leads SET contact_page_url = ? WHERE record_id = ?", (cp, rid))
            conn.commit()

    rows = server.sb_request("GET", "leads", params={"select": "record_id,official_email,official_website,email_source_url,contact_page_url", "limit": "2000"})
    still_none = [
        r for r in rows
        if not server.is_contact_ready(r)
        and not (r.get("contact_page_url") or "").startswith("http")
        and not (r.get("email_source_url") or "").startswith("http")
        and not (r.get("official_website") or "").startswith("http")
    ]
    print(f"Updated {len(UPDATES)} records in Supabase.")
    print(f"Remaining records with NO email, NO contact page, and NO website: {len(still_none)}")


if __name__ == "__main__":
    main()
