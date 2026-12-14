import json
import logging

import requests
from django.conf import settings

from .gemini import ENDPOINT, GeminiError

log = logging.getLogger(__name__)
REASON_KEYS = {"lowest_rate", "highest_rating", "most_experienced", "balanced"}


def _grounded_reason(driver, quote, reason_key):
    if reason_key == "lowest_rate":
        return f"সার্চের eligible ড্রাইভারদের মধ্যে ভাড়া কম: ৳{quote['total']}।"
    if reason_key == "highest_rating" and driver.rating_count:
        return f"{float(driver.rating):.1f} রেটিং, {driver.rating_count}টি রিভিউ।"
    if reason_key == "most_experienced":
        return f"{driver.experience_years} বছরের অভিজ্ঞতা।"
    return f"আপনার গাড়ির ধরন ও সার্ভিস এলাকায় যোগ্য; ভাড়া ৳{quote['total']}।"


def rank_candidates(matches, preferences):
    """Rank only deterministic eligible matches; all displayed explanations are generated from DB values."""
    if settings.AI_PROVIDER == "grok":
        return matches
    if not matches or not (settings.GEMINI_API_KEY or settings.GROQ_API_KEY):
        return matches
    candidates = [{
        "id": driver.id, "rating": float(driver.rating), "rating_count": driver.rating_count,
        "experience_years": driver.experience_years, "fare": quote["total"],
        "hourly_rate": driver.hourly_rate, "one_way_rate": driver.one_way_rate,
        "round_trip_rate": driver.round_trip_rate,
    } for driver, quote, _ in matches]
    schema = {
        "type": "OBJECT",
        "properties": {
            "candidate_ids": {"type": "ARRAY", "items": {"type": "INTEGER"}},
            "reasons": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
                "id": {"type": "INTEGER"}, "reason_key": {"type": "STRING", "enum": sorted(REASON_KEYS)},
            }, "required": ["id", "reason_key"]}},
        }, "required": ["candidate_ids", "reasons"],
    }
    prompt = ("Order the supplied eligible driver IDs by the customer preferences. Never invent IDs. "
              "Return only IDs from the input. Reasons use only one key: lowest_rate, highest_rating, "
              "most_experienced, balanced. Use rating only when rating_count is meaningful.\n"+
              f"Preferences: {json.dumps(preferences)}\nCandidates: {json.dumps(candidates)}")
    body = {"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {
        "responseMimeType": "application/json", "responseSchema": schema, "temperature": 0.1,
    }}
    result = None
    providers = [settings.AI_PROVIDER] if settings.AI_PROVIDER in ("gemini", "groq") else ["gemini", "groq"]
    for provider in providers:
        try:
            if provider == "groq":
                if not settings.GROQ_API_KEY:
                    continue
                resp = requests.post("https://api.groq.com/openai/v1/chat/completions",
                    headers={"Authorization": f"Bearer {settings.GROQ_API_KEY}", "Content-Type": "application/json"},
                    json={"model": settings.GROQ_MODEL, "temperature": 0,
                        "response_format": {"type": "json_object"},
                        "messages": [{"role": "system", "content": "Return JSON only. Do not invent IDs or facts."},
                                     {"role": "user", "content": prompt}]},
                    timeout=(5, settings.GEMINI_TIMEOUT_SECONDS))
                if resp.status_code != 200:
                    continue
                result = json.loads(resp.json()["choices"][0]["message"]["content"])
            else:
                if not settings.GEMINI_API_KEY:
                    continue
                resp = requests.post(ENDPOINT.format(model=settings.GEMINI_MODEL),
                    headers={"x-goog-api-key": settings.GEMINI_API_KEY, "Content-Type": "application/json"},
                    json=body, timeout=(5, settings.GEMINI_TIMEOUT_SECONDS))
                if resp.status_code != 200:
                    continue
                payload = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
                result = json.loads(payload)
            if isinstance(result, dict):
                break
            result = None
        except Exception:
            log.exception("%s recommendation failed", provider)
            result = None
    if result is None:
        return matches
    try:
        allowed = {d.id for d, _, _ in matches}
        reasons = {int(row["id"]): row["reason_key"] for row in result.get("reasons", [])
                   if int(row.get("id", -1)) in allowed and row.get("reason_key") in REASON_KEYS}
        by_id = {d.id: (d, quote) for d, quote, _ in matches}
        ranked_ids = []
        for candidate_id in result.get("candidate_ids", []):
            try:
                candidate_id = int(candidate_id)
            except (TypeError, ValueError):
                continue
            if candidate_id in allowed and candidate_id not in ranked_ids:
                ranked_ids.append(candidate_id)
        ranked_ids.extend(d.id for d, _, _ in matches if d.id not in ranked_ids)
        return [(by_id[i][0], by_id[i][1], _grounded_reason(*by_id[i], reasons.get(i, "balanced")))
                for i in ranked_ids]
    except Exception:
        log.exception("AI recommendation failed; using deterministic ranking")
        return matches
