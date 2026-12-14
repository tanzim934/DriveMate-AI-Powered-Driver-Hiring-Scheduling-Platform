"""AI (বা fallback) আউটপুট যাচাই-বাছাই: যা-ই আসুক, শুধু বৈধ মানই সিস্টেমে ঢোকে।"""
import re
from datetime import datetime

from drivers.models import VehicleCategory
from drivers.places import canonical_place

SERVICE_TYPES = {"hourly", "one_way", "round_trip"}
PREFERENCES = ["cheap", "experienced", "high_rating"]
TIME_RE = re.compile(r"^\s*(\d{1,2}):(\d{2})(?::\d{2})?\s*$")

FIELD_BN = {
    "service_type": "সার্ভিস টাইপ", "pickup_location": "Pickup", "destination": "Destination",
    "date": "তারিখ", "start_time": "শুরুর সময়", "end_time": "শেষের সময়",
    "return_time": "ফেরার সময়", "vehicle_category": "গাড়ির ধরন",
}


def norm_time(v):
    m = TIME_RE.match(str(v or ""))
    if not m:
        return None
    h, mi = int(m.group(1)), int(m.group(2))
    return f"{h:02d}:{mi:02d}" if h < 24 and mi < 60 else None


def norm_date(v):
    try:
        return datetime.strptime(str(v or "").strip()[:10], "%Y-%m-%d").date().isoformat()
    except ValueError:
        return None


def normalize(raw):
    st = str(raw.get("service_type") or "").strip().lower()
    vc = str(raw.get("vehicle_category") or "").strip().lower()
    prefs = raw.get("preferences") or []
    if not isinstance(prefs, list):
        prefs = []
    return {
        "service_type": st if st in SERVICE_TYPES else "unknown",
        "pickup_location": canonical_place(raw.get("pickup_location")),
        "destination": canonical_place(raw.get("destination")),
        "date": norm_date(raw.get("date")),
        "start_time": norm_time(raw.get("start_time")),
        "end_time": norm_time(raw.get("end_time")),
        "return_time": norm_time(raw.get("return_time")),
        "vehicle_category": vc if vc in VehicleCategory.values else None,
        "preferences": [p for p in PREFERENCES if p in prefs],
        "clarification_question": str(raw.get("clarification_question") or "").strip()[:300],
    }


def compute_missing(p):
    st = p.get("service_type")
    need = ["pickup_location", "date", "start_time", "end_time"] if st == "hourly" else [
        "pickup_location", "destination", "date", "start_time"]
    if st == "round_trip":
        # শেষ পৌঁছানোর সময় রুটের দূরত্ব ও return_time থেকে backend হিসাব করে।
        need.append("return_time")
    if not st or st == "unknown":
        need.insert(0, "service_type")
    if not p.get("vehicle_category"):
        need.append("vehicle_category")
    missing = [f for f in need if not p.get(f) or p.get(f) == "unknown"]
    if st == "round_trip" and p.get("start_time") and p.get("return_time") and p["return_time"] <= p["start_time"]:
        missing.append("return_time")
    return list(dict.fromkeys(missing))


def default_question(missing):
    return "অনুগ্রহ করে জানান: " + ", ".join(FIELD_BN.get(f, f) for f in missing) + "।"
