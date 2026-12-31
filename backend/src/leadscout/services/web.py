"""Fetch a public web page and boil it down to text, contact emails, useful links and the
tools its scripts reveal."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from urllib.parse import urljoin, urlsplit

import httpx
from bs4 import BeautifulSoup

from leadscout.services.security import UnsafeUrl, check_public_url

UA = "Mozilla/5.0 (compatible; LeadScoutBot/1.0; +https://leadscout.example/bot)"
MAX_BYTES = 1_500_000
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
USEFUL = re.compile(r"about|company|team|careers|jobs|pricing|product|services|customers|contact|locations", re.I)
# Script hosts that show which tools a site uses: "Uses HubSpot" is a strong signal for many sellers.
TOOLS = {
    "hubspot": "HubSpot", "hs-scripts": "HubSpot", "salesforce": "Salesforce", "pardot": "Salesforce",
    "zoho": "Zoho", "shopify": "Shopify", "woocommerce": "WooCommerce", "intercom": "Intercom",
    "zendesk": "Zendesk", "freshdesk": "Freshdesk", "calendly": "Calendly", "typeform": "Typeform",
    "wix": "Wix", "squarespace": "Squarespace", "wordpress": "WordPress", "stripe": "Stripe",
}


@dataclass
class Page:
    url: str
    title: str = ""
    description: str = ""
    text: str = ""
    emails: list[str] = field(default_factory=list)
    links: list[str] = field(default_factory=list)
    tools: list[str] = field(default_factory=list)


def domain_of(url: str) -> str:
    host = (urlsplit(url if "//" in url else f"https://{url}").hostname or "").lower()
    return host[4:] if host.startswith("www.") else host


def normalize(site: str) -> str:
    site = site.strip()
    return site if site.startswith(("http://", "https://")) else f"https://{site}"


def fetch(url: str, client: httpx.Client | None = None) -> Page:
    url = check_public_url(normalize(url))
    own = client is None
    client = client or httpx.Client(timeout=10, follow_redirects=True, headers={"User-Agent": UA})
    try:
        with client.stream("GET", url) as r:
            check_public_url(str(r.url))  # a redirect could point somewhere private
            r.raise_for_status()
            if "html" not in r.headers.get("content-type", "html"):
                return Page(url=str(r.url))
            chunks, size = [], 0
            for chunk in r.iter_bytes():
                chunks.append(chunk)
                size += len(chunk)
                if size > MAX_BYTES:
                    break
            html = b"".join(chunks).decode(r.encoding or "utf-8", errors="replace")
            return parse(str(r.url), html)
    finally:
        if own:
            client.close()


def parse(url: str, html: str) -> Page:
    soup = BeautifulSoup(html, "html.parser")
    scripts = " ".join((s.get("src") or "") + " " + (s.string or "")[:300] for s in soup.find_all("script")).lower()
    tools = sorted({name for key, name in TOOLS.items() if key in scripts})
    emails = {a["href"][7:].split("?")[0] for a in soup.find_all("a", href=True) if a["href"].lower().startswith("mailto:")}
    for tag in soup(["script", "style", "noscript", "svg", "nav", "footer", "form"]):
        tag.decompose()
    text = re.sub(r"\s+", " ", soup.get_text(" ")).strip()
    emails |= set(EMAIL_RE.findall(text))
    host = domain_of(url)
    links = []
    for a in soup.find_all("a", href=True):
        href = urljoin(url, a["href"]).split("#")[0]
        if domain_of(href) == host and USEFUL.search(href) and href not in links and href.rstrip("/") != url.rstrip("/"):
            links.append(href)
    desc = soup.find("meta", attrs={"name": "description"})
    return Page(
        url=url,
        title=(soup.title.string or "").strip() if soup.title and soup.title.string else "",
        description=(desc.get("content") or "").strip() if desc else "",
        text=text[:20000],
        emails=sorted(e for e in emails if not e.lower().endswith((".png", ".jpg", ".webp")))[:5],
        links=links[:12],
        tools=tools,
    )


def best_email(emails: list[str], site_domain: str) -> str | None:
    """Prefer an address on the company's own domain, and a role address over a personal one."""
    own = [e for e in emails if e.lower().endswith("@" + site_domain)]
    pool = own or emails
    for prefix in ("sales", "hello", "info", "contact", "team", "office"):
        for e in pool:
            if e.lower().startswith(prefix + "@"):
                return e
    return pool[0] if pool else None


def read_site(site: str, max_pages: int = 4) -> tuple[Page, dict[str, str]]:
    """Home page plus a few useful inner pages. Returns the home page and {url: text}."""
    with httpx.Client(timeout=10, follow_redirects=True, headers={"User-Agent": UA}) as c:
        home = fetch(site, c)
        pages = {home.url: f"{home.title}. {home.description}. {home.text}"}
        for link in home.links[: max_pages - 1]:
            try:
                p = fetch(link, c)
            except (httpx.HTTPError, UnsafeUrl):
                continue
            pages[p.url] = p.text
            home.emails = sorted(set(home.emails) | set(p.emails))[:5]
            home.tools = sorted(set(home.tools) | set(p.tools))
        return home, pages
