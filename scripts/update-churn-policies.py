"""Refresh public official-policy receipts, never discover or infer new rules.

A changed/missing document is not a verified offer. Human review replaces the
reviewed hash and structured terms; this script only checks identical text.
"""
import datetime as dt
import hashlib
import json
import re
import urllib.request
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit

CATALOG = Path(__file__).resolve().parents[1] / "data/current-churn-policies.json"
HOSTS = {"accountoffers.wellsfargo.com", "www.wellsfargo.com", "account.chase.com", "www.chase.com", "www.usbank.com"}

class PageText(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.skip = 0
        self.parts = []
    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "noscript", "template"}:
            self.skip += 1
    def handle_endtag(self, tag):
        if tag in {"script", "style", "noscript", "template"} and self.skip:
            self.skip -= 1
    def handle_data(self, value):
        if not self.skip:
            self.parts.append(value)

def document_hash(html):
    parser = PageText()
    parser.feed(html)
    text = re.sub(r"\s+", " ", " ".join(parser.parts)).strip()
    if len(text) < 1000:
        raise ValueError("Incomplete source")
    return hashlib.sha256(text.encode()).hexdigest()

def official_url(value):
    try:
        u = urlsplit(value)
        return u.scheme == "https" and u.hostname in HOSTS and not u.username and not u.password and u.port in (None, 443) and not u.fragment
    except (ValueError, TypeError):
        return False

class OfficialRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not official_url(newurl) or urlsplit(newurl).hostname != urlsplit(req.full_url).hostname:
            raise ValueError("Unexpected source redirect")
        return super().redirect_request(req, fp, code, msg, headers, newurl)

def fetch_hash(url):
    if not official_url(url):
        raise ValueError("Source not approved")
    opener = urllib.request.build_opener(OfficialRedirect())
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; BonusTracker public source review)"})
    with opener.open(req, timeout=20) as response:
        if response.geturl() != url:
            raise ValueError("Source URL changed")
        raw = response.read(2_000_001)
        if len(raw) > 2_000_000:
            raise ValueError("Source exceeds limit")
        return document_hash(raw.decode(response.headers.get_content_charset() or "utf-8", errors="strict"))

def refresh(data, now, fetch=fetch_hash):
    if data.get("schemaVersion") != 1 or not isinstance(data.get("records"), list) or len(data["records"]) > 100:
        raise ValueError("Invalid public policy catalog")
    for row in data["records"]:
        if not isinstance(row, dict):
            raise ValueError("Invalid public review record")
        row["checkedAt"] = now.isoformat()
        if not isinstance(row.get("expiresAt"), str) or row["expiresAt"] < now.date().isoformat():
            row["status"], row["observedHash"] = "expired", None
            continue
        try:
            observed = fetch(row["officialUrl"])
            row["observedHash"] = observed
            row["status"] = "verified" if observed == row["reviewedHash"] else "changed"
        except Exception:
            row["status"], row["observedHash"] = "unavailable", None
    return data

if __name__ == "__main__":
    data = json.loads(CATALOG.read_text())
    refresh(data, dt.datetime.now(dt.timezone.utc))
    CATALOG.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    print("Public policy checks:", len(data["records"]))
