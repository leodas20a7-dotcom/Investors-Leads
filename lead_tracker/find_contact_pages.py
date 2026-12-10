"""Discover official Contact Us page URLs for investor firms that have no public email."""

import concurrent.futures
import re
import sqlite3
import urllib.parse
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

DB_PATH = Path(__file__).resolve().parent / "leads.db"
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
CONTACT_KEYWORDS = ("contact-us", "contactus", "contact", "connect", "get-in-touch", "reach-us", "inquir", "enquir")
COMMON_PATHS = ["/contact", "/contact-us", "/contact/", "/contact-us/", "/connect", "/en/contact"]


class LinkExtractor(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self._in_a = False
        self._href = None
        self._text_parts = []

    def handle_starttag(self, tag, attrs):
        if tag.lower() == "a":
            self._in_a = True
            self._href = dict(attrs).get("href")
            self._text_parts = []

    def handle_data(self, data):
        if self._in_a:
            self._text_parts.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "a" and self._in_a:
            if self._href:
                self.links.append((self._href.strip(), " ".join(self._text_parts).strip()))
            self._in_a = False
            self._href = None
            self._text_parts = []


def fetch_url(url: str, timeout: int = 8) -> tuple[int, str, str]:
    """Fetch URL and return (status_code, final_url, html_text)."""
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            ctype = resp.headers.get("Content-Type", "")
            body = ""
            if "text/html" in ctype or "xhtml" in ctype or ctype == "":
                raw = resp.read(300_000)
                body = raw.decode("utf-8", errors="ignore")
            return resp.status, resp.geturl(), body
    except Exception:
        return 0, url, ""


def score_link(href: str, text: str, base_netloc: str) -> tuple[int, str] | None:
    if not href or href.startswith(("#", "mailto:", "tel:", "javascript:")):
        return None
    full = urllib.parse.urljoin(f"https://{base_netloc}/", href)
    parsed = urllib.parse.urlparse(full)
    if parsed.scheme not in ("http", "https"):
        return None
    # Prefer same domain
    same_domain = base_netloc.replace("www.", "") in parsed.netloc.replace("www.", "")
    if not same_domain:
        return None

    path_low = parsed.path.lower()
    text_low = text.lower()
    score = 0
    if re.search(r"/contact(-us)?/?$", path_low):
        score += 100
    elif any(kw in path_low for kw in CONTACT_KEYWORDS):
        score += 60
    if any(kw in text_low for kw in ("contact us", "contact", "connect with us", "get in touch")):
        score += 40
    if score == 0:
        return None
    return score, full


def find_contact_page(website: str) -> str | None:
    website = website.strip()
    if not website.startswith(("http://", "https://")):
        return None

    status, final_url, html = fetch_url(website)
    parsed_base = urllib.parse.urlparse(final_url if status else website)
    base_origin = f"{parsed_base.scheme}://{parsed_base.netloc}"

    if status == 200 and html:
        parser = LinkExtractor()
        try:
            parser.feed(html)
        except Exception:
            pass

        candidates = []
        for href, text in parser.links:
            full = urllib.parse.urljoin(final_url, href)
            scored = score_link(full, text, parsed_base.netloc)
            if scored:
                candidates.append(scored)

        if candidates:
            candidates.sort(key=lambda x: x[0], reverse=True)
            best_url = candidates[0][1]
            st, resolved, _ = fetch_url(best_url)
            if st == 200:
                return resolved

    # Fallback: probe common /contact paths directly
    for path in COMMON_PATHS:
        test_url = base_origin + path
        st, resolved, _ = fetch_url(test_url, timeout=6)
        if st == 200:
            return resolved

    return None


def main() -> None:
    with sqlite3.connect(DB_PATH) as conn:
        conn.row_factory = sqlite3.Row
        cols = {r[1] for r in conn.execute("PRAGMA table_info(leads)").fetchall()}
        if "contact_page_url" not in cols:
            conn.execute("ALTER TABLE leads ADD COLUMN contact_page_url TEXT")

        # First, copy existing valid email_source_url for no-email leads into contact_page_url if not set
        conn.execute(
            """
            UPDATE leads
            SET contact_page_url = email_source_url
            WHERE (contact_page_url IS NULL OR TRIM(contact_page_url) = '')
              AND (official_email IS NULL OR TRIM(official_email) = ''
                   OR LOWER(TRIM(official_email)) IN ('not publicly available', 'none', 'n/a', 'contact form only'))
              AND email_source_url LIKE 'http%'
            """
        )
        conn.commit()

        rows = conn.execute(
            """
            SELECT DISTINCT organisation_id, company_name, official_website
            FROM leads
            WHERE (contact_page_url IS NULL OR TRIM(contact_page_url) = '')
              AND (official_email IS NULL OR TRIM(official_email) = ''
                   OR LOWER(TRIM(official_email)) IN ('not publicly available', 'none', 'n/a', 'contact form only'))
              AND official_website LIKE 'http%'
            ORDER BY organisation_id
            """
        ).fetchall()

    print(f"Checking {len(rows)} no-email organisations for Contact Us pages...")
    found = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
        future_map = {
            pool.submit(find_contact_page, r["official_website"]): (r["organisation_id"], r["company_name"])
            for r in rows
        }
        for fut in concurrent.futures.as_completed(future_map):
            org_id, name = future_map[fut]
            try:
                url = fut.result()
            except Exception:
                url = None
            if url:
                found[org_id] = url
                print(f"  [FOUND] {org_id} ({name}) -> {url}")
            else:
                print(f"  [NONE]  {org_id} ({name})")

    with sqlite3.connect(DB_PATH) as conn:
        for org_id, url in found.items():
            conn.execute(
                "UPDATE leads SET contact_page_url = ? WHERE organisation_id = ?",
                (url, org_id),
            )
        conn.commit()
        total_with_contact_page = conn.execute(
            "SELECT COUNT(*) FROM leads WHERE contact_page_url LIKE 'http%'"
        ).fetchone()[0]

    print(f"\nDone! Newly discovered: {len(found)} / {len(rows)} firms.")
    print(f"Total contact rows now with Contact Page URL: {total_with_contact_page}")


if __name__ == "__main__":
    main()
