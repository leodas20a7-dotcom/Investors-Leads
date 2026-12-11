"""Check missing Contact Us pages in Supabase and update contact_page_url."""

import concurrent.futures
import re
import sqlite3
import ssl
import sys
import urllib.parse
from html.parser import HTMLParser
from pathlib import Path

import requests
from requests.adapters import HTTPAdapter

sys.path.insert(0, str(Path(__file__).resolve().parent))
import server

DB_PATH = Path(__file__).resolve().parent / "leads.db"
USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"
CONTACT_KEYWORDS = ("contact-us", "contactus", "contact", "kontakt", "reach-us", "get-in-touch")
COMMON_PATHS = ["/contact", "/contact-us", "/contact/", "/contact-us/", "/en/contact", "/en/contact-us", "/kontakt", "/reach-us"]


class LinkExtractor(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []
        self._in_a = False
        self._href = None
        self._text = []

    def handle_starttag(self, tag, attrs):
        if tag.lower() == "a":
            self._in_a = True
            self._href = dict(attrs).get("href")
            self._text = []

    def handle_data(self, data):
        if self._in_a:
            self._text.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "a" and self._in_a:
            if self._href:
                self.links.append((self._href.strip(), " ".join(self._text).strip()))
            self._in_a = False


class _TLSAdapter(HTTPAdapter):
    def init_poolmanager(self, *args, **kwargs):
        ctx = ssl.create_default_context()
        if hasattr(ssl, "OP_IGNORE_UNEXPECTED_EOF"):
            ctx.options |= ssl.OP_IGNORE_UNEXPECTED_EOF
        kwargs["ssl_context"] = ctx
        return super().init_poolmanager(*args, **kwargs)


def make_session():
    s = requests.Session()
    s.mount("https://", _TLSAdapter())
    s.headers.update({"User-Agent": USER_AGENT, "Accept": "text/html,application/xhtml+xml"})
    return s


def find_contact_url(website: str) -> str | None:
    s = make_session()
    try:
        r = s.get(website, timeout=8, allow_redirects=True)
        final_url = r.url
        parsed = urllib.parse.urlparse(final_url)
        origin = f"{parsed.scheme}://{parsed.netloc}"

        if r.status_code == 200 and r.text:
            parser = LinkExtractor()
            try:
                parser.feed(r.text[:300_000])
            except Exception:
                pass
            candidates = []
            for href, text in parser.links:
                if not href or href.startswith(("#", "mailto:", "tel:", "javascript:")):
                    continue
                full = urllib.parse.urljoin(final_url, href)
                p = urllib.parse.urlparse(full)
                if p.scheme not in ("http", "https"):
                    continue
                if parsed.netloc.replace("www.", "") not in p.netloc.replace("www.", ""):
                    continue
                path_low = p.path.lower()
                text_low = text.lower()
                score = 0
                if re.search(r"/(contact|contact-us|kontakt)/?$", path_low):
                    score += 100
                elif any(kw in path_low for kw in CONTACT_KEYWORDS):
                    score += 60
                if any(kw in text_low for kw in ("contact us", "contact", "get in touch", "reach us", "kontakt")):
                    score += 40
                if score > 0:
                    candidates.append((score, full))
            if candidates:
                candidates.sort(key=lambda x: x[0], reverse=True)
                best = candidates[0][1]
                try:
                    chk = s.get(best, timeout=7, allow_redirects=True)
                    if chk.status_code == 200:
                        return chk.url
                except Exception:
                    pass
    except Exception:
        parsed = urllib.parse.urlparse(website)
        origin = f"{parsed.scheme}://{parsed.netloc}"

    for path in COMMON_PATHS:
        try:
            chk = s.get(origin + path, timeout=6, allow_redirects=True)
            if chk.status_code == 200 and chk.url.rstrip("/") != origin.rstrip("/"):
                return chk.url
        except Exception:
            pass
    return None


def main() -> None:
    rows = server.sb_request(
        "GET",
        "leads",
        params={
            "select": "record_id,organisation_id,company_name,official_email,official_website,email_source_url,contact_page_url",
            "limit": "2000",
        },
    )

    orgs_to_check = {}
    for r in rows:
        if server.is_contact_ready(r):
            continue
        site = (r.get("official_website") or "").strip()
        if not site.startswith("http"):
            continue
        cp = (r.get("contact_page_url") or "").strip()
        es = (r.get("email_source_url") or "").strip()
        # Check if missing contact_page_url OR if contact_page_url is just the homepage
        is_homepage_only = cp and cp.rstrip("/") == site.rstrip("/")
        if (not cp.startswith("http") and not es.startswith("http")) or is_homepage_only:
            orgs_to_check[r["organisation_id"]] = (r["company_name"], site)

    print(f"Checking {len(orgs_to_check)} organisations for dedicated Contact Us pages...")
    found = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as pool:
        futs = {pool.submit(find_contact_url, site): (org_id, name) for org_id, (name, site) in orgs_to_check.items()}
        for fut in concurrent.futures.as_completed(futs):
            org_id, name = futs[fut]
            url = fut.result()
            if url:
                found[org_id] = url
                print(f"  [FOUND] {org_id} ({name}) -> {url}")
            else:
                print(f"  [NONE]  {org_id} ({name})")

    # Update Supabase and local leads.db
    for org_id, url in found.items():
        server.sb_request(
            "PATCH",
            "leads",
            params={"organisation_id": f"eq.{org_id}"},
            json_body={"contact_page_url": url},
        )

    if DB_PATH.exists():
        with sqlite3.connect(DB_PATH) as conn:
            for org_id, url in found.items():
                conn.execute("UPDATE leads SET contact_page_url = ? WHERE organisation_id = ?", (url, org_id))
            conn.commit()

    print(f"\nUpdated {len(found)} organisations in Supabase with dedicated Contact Us pages.")


if __name__ == "__main__":
    main()
