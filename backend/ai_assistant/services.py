import logging
import re

from django.conf import settings
from django.utils import timezone

from . import fallback, gemini, groq, openrouter, xai
from .normalize import compute_missing, default_question, normalize

log = logging.getLogger(__name__)

SCALARS = ["service_type", "pickup_location", "destination", "date", "start_time", "end_time", "return_time", "vehicle_category"]


def _empty(v):
    return v in (None, "", "unknown", [])


def _merge(previous, new, fill_only):
    """আগের তথ্য + নতুন উত্তর। fill_only=True হলে (fallback) আগের জানা তথ্য বদলায় না, শুধু ফাঁকা ঘর ভরে।"""
    out = dict(previous)
    for k in SCALARS:
        if _empty(new.get(k)):
            continue
        if fill_only and not _empty(previous.get(k)):
            continue
        out[k] = new[k]
    out["preferences"] = sorted(set(previous.get("preferences", [])) | set(new.get("preferences", [])))
    return out


def _assign_lone_time(previous, new, merged, message):
    """fallback: follow-up-এর একক সময়টি round-trip-এর পরের অনুপস্থিত সময়ে বসাই।"""
    only_start = new.get("start_time") and not new.get("end_time") and not new.get("return_time")
    if not only_start:
        return
    if merged.get("service_type") == "round_trip" and not merged.get("return_time") and merged.get("start_time") != new["start_time"]:
        merged["return_time"] = new["start_time"]
    elif merged.get("service_type") == "round_trip" and not merged.get("end_time"):
        candidate = new["start_time"]
        return_time = merged.get("return_time") or merged.get("start_time") or ""
        explicit_morning = bool(re.search(r"সকাল|ভোর|sokal|shokal|morning|\bam\b", message, re.I))
        hour = int(candidate[:2])
        # If a short answer like "৬টা" follows a 5 PM return departure, interpret it as 6 PM.
        if candidate <= return_time and 0 < hour < 12 and not explicit_morning:
            candidate = f"{hour + 12:02d}:{candidate[3:]}"
        if candidate > return_time:
            merged["end_time"] = candidate
    elif merged.get("service_type") == "hourly" and not merged.get("end_time") and merged.get("start_time") != new["start_time"]:
        merged["end_time"] = new["start_time"]


def interpret(message, previous=None, today=None):
    """(result, error_text) ফেরত দেয়। AI ব্যর্থ হলেও result সবসময় থাকে (fallback parser)।"""
    today = today or timezone.localdate()
    prev = normalize(previous) if previous else {}
    source, warning, error, raw = "fallback", "", "", None
    if settings.AI_PROVIDER in ("gemini", "groq", "grok", "openrouter"):
        providers = [settings.AI_PROVIDER]
    else:
        providers = ["openrouter", "grok", "gemini", "groq"]
    for provider in providers:
        try:
            if provider == "grok":
                raw = xai.extract(message, prev or None, today)
            elif provider == "groq":
                raw = groq.extract(message, prev or None, today)
            elif provider == "openrouter":
                raw = openrouter.extract(message, prev or None, today)
            else:
                raw = gemini.extract(message, prev or None, today)
            source = provider
            break
        except (gemini.GeminiError, groq.GroqError, groq.GroqNotConfigured, openrouter.OpenRouterError, xai.GrokError) as exc:
            error = str(exc)
        except Exception as exc:
            log.exception("Unexpected %s AI failure", provider)
            error = f"{provider}: {type(exc).__name__}"
    if raw is None:
        if settings.AI_PROVIDER == "openrouter" and not settings.OPENROUTER_API_KEY:
            warning = "OpenRouter API key সেট করা নেই — সাধারণ parser ব্যবহার হয়েছে। backend/.env-এ OPENROUTER_API_KEY যোগ করে backend restart করুন।"
        elif settings.AI_PROVIDER == "openrouter" and settings.OPENROUTER_API_KEY:
            warning = f"OpenRouter উত্তর দেয়নি ({error[:100] or 'unknown error'}) — সাধারণ parser ব্যবহার হয়েছে।"
        elif settings.AI_PROVIDER == "grok" and not settings.GROK_API_KEY:
            warning = "Grok API key সেট করা নেই — দ্রুত সাধারণ parser ব্যবহার হয়েছে। backend/.env-এ GROK_API_KEY যোগ করে backend restart করুন।"
        elif settings.AI_PROVIDER == "grok" and settings.GROK_API_KEY:
            warning = f"Grok API উত্তর দেয়নি ({error[:100] or 'unknown error'}) — সাধারণ parser ব্যবহার হয়েছে।"
        elif not settings.GEMINI_API_KEY and not settings.GROQ_API_KEY and not settings.GROK_API_KEY and not settings.OPENROUTER_API_KEY:
            warning = "AI key সেট করা নেই — সাধারণ parser ব্যবহার হয়েছে। backend/.env-এ OPENROUTER_API_KEY যোগ করে backend restart করুন।"
        elif settings.AI_PROVIDER != "grok" and settings.GEMINI_API_KEY and not settings.GROQ_API_KEY:
            warning = "Gemini API quota/high-demand সমস্যায় উত্তর দেয়নি — সাধারণ পার্সার ব্যবহার হয়েছে। বিকল্প AI চালাতে backend/.env-এ GROQ_API_KEY যোগ করে backend restart করুন।"
        else:
            warning = "AI provider উত্তর দেয়নি — সাধারণ পার্সার ব্যবহার হয়েছে। তথ্য ঠিক আছে কিনা দেখে নিন।"

    if raw is None:
        raw = fallback.parse_message(message, today)
    new = normalize(raw)

    if prev:
        merged = _merge(prev, new, fill_only=(source == "fallback"))
        if source == "fallback":
            _assign_lone_time(prev, new, merged, message)
    else:
        merged = {k: new[k] for k in SCALARS}
        merged["preferences"] = new["preferences"]

    missing = compute_missing(merged)
    question = ""
    if missing:
        question = (new.get("clarification_question") if source in ("gemini", "groq", "grok") else "") or default_question(missing)
        if merged.get("service_type") == "round_trip" and "end_time" in missing:
            question = "ফেরার পর গন্তব্যে পৌঁছানোর সময়টি বলুন (যেমন: সন্ধ্যা ৬টা)।"
    result = {
        **{k: merged.get(k) for k in SCALARS},
        "preferences": merged["preferences"],
        "missing_fields": missing,
        "clarification_question": question,
        "confidence": "high" if not missing else "medium" if len(missing) <= 2 else "low",
        "source": source,
        "warning": warning,
    }
    return result, error
