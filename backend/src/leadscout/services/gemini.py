"""The four Gemini jobs. Each returns a Pydantic model through a response schema, so nothing
parses free text. Every call is counted against the app-wide daily quota first."""

from __future__ import annotations

import json
from functools import lru_cache
from typing import Literal, TypeVar

from google import genai
from google.genai import errors, types
from pydantic import BaseModel

from leadscout.config import settings
from leadscout.services import quota

T = TypeVar("T", bound=BaseModel)

BUSINESS_TYPES = ["b2b", "local", "stores", "partners"]
SIZES = ["1–10", "11–50", "51–200", "201–1,000", "1,000+"]
SIGNALS = {
    "hiring": "Hiring sales or ops roles",
    "funded": "Raised money recently",
    "sites": "Opening new locations",
    "manual": "Still works from email or spreadsheets",
    "competitor": "Uses a competing tool",
    "reviews": "Reviews mention slow service",
}
SEGMENTS = ["New startups", "Growing", "Established", "Enterprise & public", "Local", "Online stores"]
STRONG_FIT = 70


class RateLimited(Exception):
    """Gemini answered 429 (per-minute limit). The job should be retried shortly."""


class Refused(Exception):
    """Gemini returned no usable answer (blocked or empty)."""


@lru_cache
def _client() -> genai.Client:
    return genai.Client(api_key=settings().gemini_api_key)


def _ask(model: str, system: str, prompt: str, schema: type[T], temperature: float = 0.3) -> T:
    quota.reserve()
    try:
        res = _client().models.generate_content(
            model=model,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=system,
                temperature=temperature,
                response_mime_type="application/json",
                response_schema=schema,
                max_output_tokens=2048,
            ),
        )
    except errors.APIError as e:
        if e.code == 429:
            raise RateLimited(str(e)) from e
        raise
    parsed = res.parsed
    if isinstance(parsed, schema):
        return parsed
    if res.text:
        return schema.model_validate(json.loads(res.text))
    raise Refused(str(res.prompt_feedback or "empty response"))


# ---------- 1. Profile from website (Flash) ----------

class ProfileDraft(BaseModel):
    offer: str
    business_type: Literal["b2b", "local", "stores", "partners"]
    industries: list[str]
    sizes: list[Literal["1–10", "11–50", "51–200", "201–1,000", "1,000+"]]
    regions: list[str]
    signals: list[Literal["hiring", "funded", "sites", "manual", "competitor", "reviews"]]


def draft_profile(website: str, pages: dict[str, str]) -> ProfileDraft:
    text = "\n\n".join(f"## {url}\n{body[:4000]}" for url, body in pages.items())
    return _ask(
        settings().gemini_model_flash,
        "You read a company's website and describe who it should sell to. Be concrete and short. "
        "Industries are the customer's industries, not the seller's. Regions are countries or cities "
        "the seller serves; leave the list empty if the site does not say.",
        f"Company website: {website}\n\nSignals to choose from: {json.dumps(SIGNALS)}\n\n"
        f"Write a one-sentence offer, then the ideal customer.\n\n{text}",
        ProfileDraft,
    )


# ---------- 2. Search plan (Flash-Lite) ----------

class Search(BaseModel):
    source: Literal["places", "osm", "web"]
    text: str                     # what to search for, e.g. "dental clinics" or "freight forwarders hiring sales"
    location: str                 # a city or region, e.g. "Pune, India"; empty if none
    osm_key: str                  # for osm: amenity, shop, office, craft or healthcare; else empty
    osm_value: str                # for osm: e.g. dentist, clothes, logistics; else empty


class SearchPlan(BaseModel):
    searches: list[Search]


def plan_searches(profile: dict, limit: int) -> SearchPlan:
    local = profile.get("businessType") in ("local", "partners", "stores")
    return _ask(
        settings().gemini_model_lite,
        "You plan searches that find businesses matching an ideal customer profile. "
        "Use source 'places' and 'osm' for businesses with a physical location, and 'web' for companies "
        "found through web search. Web searches should return company websites, not articles or lists. "
        "At most 6 searches, spread across the regions.",
        f"Profile: {json.dumps(profile)}\nAbout {limit} businesses are needed. "
        f"{'Prefer places and osm.' if local else 'Prefer web.'}",
        SearchPlan,
    )


# ---------- 3. Score and first email (Flash-Lite, one call per lead) ----------

class Reason(BaseModel):
    text: str
    source: str                   # where it was seen: "Careers page", "Google Places", "Site scripts"


class Assessment(BaseModel):
    is_business: bool             # false for directories, articles, marketplaces
    fit: int                      # 0 to 100
    confidence: float             # 0 to 1
    segment: Literal["New startups", "Growing", "Established", "Enterprise & public", "Local", "Online stores"]
    why: str                      # one line, under 90 characters
    reasons: list[Reason]
    industry: str
    size: str
    subject: str                  # empty when fit < 70
    body: str                     # empty when fit < 70


def assess_lead(profile: dict, lead: dict, page_text: str) -> Assessment:
    # The rubric and profile come first and never change within a run, so Gemini's implicit
    # cache can reuse them across leads.
    system = (
        "You score how well a business fits a seller's ideal customer, from 0 to 100, using only the "
        "evidence given. 70 or more means a strong fit. Each reason must point at evidence. "
        "If the fit is 70 or more, also write a first email: under 90 words, plain text, no links, "
        "mention one specific signal, end with a soft question, no sign-off. Otherwise leave subject and body empty."
    )
    a = _ask(
        settings().gemini_model_lite,
        system,
        f"Seller profile: {json.dumps(profile)}\n\nBusiness: {json.dumps(lead)}\n\nWebsite text:\n{page_text[:6000]}",
        Assessment,
    )
    a.fit = max(0, min(100, a.fit if a.is_business else min(a.fit, 20)))
    a.confidence = max(0.0, min(1.0, a.confidence))
    if a.fit < STRONG_FIT:
        a.subject = a.body = ""
    return a


# ---------- 4. Rewrite shorter (Flash-Lite, from the API) ----------

class Draft(BaseModel):
    subject: str
    body: str


def rewrite_shorter(subject: str, body: str) -> Draft:
    return _ask(
        settings().gemini_model_lite,
        "Rewrite this cold email to about half the length. Keep the specific detail and the question. Plain text.",
        f"Subject: {subject}\n\n{body}",
        Draft,
    )
