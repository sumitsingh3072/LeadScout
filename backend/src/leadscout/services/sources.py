"""Where leads come from. Local businesses: Google Places (New) and OpenStreetMap. B2B: Tavily
web search. Plus RDAP for how long a domain has existed. Each source returns Candidates."""

from __future__ import annotations

import logging
import re
from dataclasses import dataclass, field

import httpx

from leadscout.config import settings
from leadscout.services.web import domain_of

log = logging.getLogger(__name__)

# Sites that list companies rather than being one.
NOT_COMPANIES = {
    "linkedin.com", "facebook.com", "instagram.com", "x.com", "twitter.com", "youtube.com", "wikipedia.org",
    "crunchbase.com", "glassdoor.com", "indeed.com", "naukri.com", "justdial.com", "yelp.com", "clutch.co",
    "g2.com", "capterra.com", "medium.com", "reddit.com", "quora.com", "zoominfo.com", "tracxn.com",
    "google.com", "maps.google.com", "amazon.com", "forbes.com", "bloomberg.com", "reuters.com",
}
OSM_KEYS = {"amenity", "shop", "office", "craft", "healthcare", "leisure", "tourism"}


@dataclass
class Candidate:
    company: str
    source: str
    site: str | None = None
    city: str | None = None
    facts: list[dict] = field(default_factory=list)      # [{k, v}] shown on the lead
    signals: list[dict] = field(default_factory=list)    # [{text, source, when}]
    place_id: str | None = None

    @property
    def dedupe_key(self) -> str:
        return domain_of(self.site) if self.site else f"{self.source}:{self.place_id or self.company.lower()}"


def _client() -> httpx.Client:
    ua = f"LeadScout/1.0 ({settings().contact_email or 'contact via site'})"
    return httpx.Client(timeout=20, headers={"User-Agent": ua})


# ---------- Google Places (New): Text Search ----------

PLACES_FIELDS = ",".join(
    f"places.{f}" for f in ("id", "displayName", "formattedAddress", "websiteUri", "rating", "userRatingCount", "primaryTypeDisplayName", "addressComponents")
)


def places(text: str, location: str, limit: int = 20) -> list[Candidate]:
    key = settings().google_places_key
    if not key:
        return []
    with _client() as c:
        r = c.post(
            "https://places.googleapis.com/v1/places:searchText",
            headers={"X-Goog-Api-Key": key, "X-Goog-FieldMask": PLACES_FIELDS},
            json={"textQuery": f"{text} in {location}" if location else text, "pageSize": min(limit, 20)},
        )
        r.raise_for_status()
    out = []
    for p in r.json().get("places", []):
        city = next((a.get("longText") for a in p.get("addressComponents", []) if "locality" in a.get("types", [])), None)
        facts = [{"k": "Address", "v": p.get("formattedAddress", "")}]
        if p.get("primaryTypeDisplayName"):
            facts.append({"k": "Type", "v": p["primaryTypeDisplayName"].get("text", "")})
        signals = []
        if p.get("rating"):
            signals.append({"text": f"{p['rating']} stars from {p.get('userRatingCount', 0)} reviews", "source": "Google Places", "when": "Current"})
        out.append(Candidate(
            company=p.get("displayName", {}).get("text", "Unknown"), source="places", site=p.get("websiteUri"),
            city=city, facts=facts, signals=signals, place_id=p.get("id"),
        ))
    return out


# ---------- OpenStreetMap: Nominatim for the area, Overpass for businesses with a website ----------

def osm(key: str, value: str, location: str, limit: int = 40) -> list[Candidate]:
    if key not in OSM_KEYS or not re.fullmatch(r"[a-z_;]{2,40}", value or "") or not location:
        return []
    with _client() as c:
        r = c.get("https://nominatim.openstreetmap.org/search", params={"q": location, "format": "jsonv2", "limit": 1})
        r.raise_for_status()
        hits = [h for h in r.json() if h.get("osm_type") == "relation"]
        if not hits:
            return []
        area = 3_600_000_000 + int(hits[0]["osm_id"])
        q = f'[out:json][timeout:25];area(id:{area})->.a;nwr(area.a)["{key}"~"^({value})$"]["website"];out center {limit};'
        r = c.post("https://overpass-api.de/api/interpreter", data={"data": q})
        r.raise_for_status()
    out = []
    for el in r.json().get("elements", []):
        t = el.get("tags", {})
        if not t.get("name"):
            continue
        facts = [{"k": "Type", "v": t.get(key, value).replace("_", " ")}]
        if t.get("opening_hours"):
            facts.append({"k": "Hours", "v": t["opening_hours"]})
        out.append(Candidate(
            company=t["name"], source="osm", site=t.get("website") or t.get("contact:website"),
            city=t.get("addr:city") or location.split(",")[0], facts=facts, place_id=f"{el['type']}/{el['id']}",
        ))
    return out


# ---------- Tavily web search, for B2B ----------

def web(text: str, location: str, limit: int = 10) -> list[Candidate]:
    key = settings().tavily_key
    if not key:
        return []
    with _client() as c:
        r = c.post(
            "https://api.tavily.com/search",
            headers={"Authorization": f"Bearer {key}"},
            json={"query": f"{text} {location}".strip(), "max_results": min(limit, 20), "search_depth": "basic"},
        )
        r.raise_for_status()
    out, seen = [], set()
    for res in r.json().get("results", []):
        d = domain_of(res.get("url", ""))
        if not d or d in seen or any(d == n or d.endswith("." + n) for n in NOT_COMPANIES):
            continue
        seen.add(d)
        name = re.split(r"\s[|\-–:·]\s", res.get("title") or d)[0].strip() or d
        out.append(Candidate(company=name[:120], source="web", site=f"https://{d}", city=location.split(",")[0] if location else None))
    return out


# ---------- RDAP: when the domain was registered ----------

def domain_since(domain: str) -> str | None:
    try:
        with _client() as c:
            r = c.get(f"https://rdap.org/domain/{domain}", follow_redirects=True, timeout=8)
            if r.status_code != 200:
                return None
            for ev in r.json().get("events", []):
                if ev.get("eventAction") == "registration":
                    return ev.get("eventDate", "")[:4] or None
    except (httpx.HTTPError, ValueError):
        return None
    return None
