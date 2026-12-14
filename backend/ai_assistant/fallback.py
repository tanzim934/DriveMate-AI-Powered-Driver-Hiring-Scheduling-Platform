"""Gemini না থাকলে/ব্যর্থ হলে ব্যবহৃত rule-based parser (frontend-এর পুরোনো demo parser-এর Python রূপ)।"""
import re
from datetime import timedelta

from drivers.places import PLACES
from drivers.services import add_hours

BN_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")

VEHICLES = [
    ("suv", re.compile(r"\bsuv\b", re.I)),
    ("microbus", re.compile(r"micro\s*bus|মাইক্রোবাস", re.I)),
    ("pickup", re.compile(r"pick\s*up|পিকআপ", re.I)),
    ("sedan", re.compile(r"sedan|সেডান", re.I)),
]
PERIOD_PM = re.compile(r"(বিকেল|দুপুর|সন্ধ্যা|রাত|dupur|bikel|bikale|sondha|rat\b|evening|afternoon|night|noon)", re.I)
PERIOD_AM = re.compile(r"(সকাল|ভোর|sokal|shokal|bhor|morning)", re.I)
TIME_RE = re.compile(r"(\d{1,2})(?::(\d{2}))?\s*(am|pm|টায়|টা|ta\b|te\b)", re.I)
# Time-only answers are often entered as 24-hour HH:MM (for example, 18:00).
TIME_24H_RE = re.compile(r"(?<!\d)([01]\d|2[0-3]):([0-5]\d)(?!\d)")
DURATION_RE = re.compile(r"(\d+)\s*(ঘণ্টা|ঘন্টা|ghonta|ghanta|hours?|hrs?)", re.I)
WEEKDAYS = [
    (0, r"সোমবার|monday|shombar|sombar"),
    (1, r"মঙ্গলবার|tuesday|mongolbar|mangalbar"),
    (2, r"বুধবার|wednesday|budhbar"),
    (3, r"বৃহস্পতিবার|thursday|brihoshpotibar|brihospotibar"),
    (4, r"শুক্রবার|friday|shukrobar|shukrabar"),
    (5, r"শনিবার|saturday|shonibar|shanibar"),
    (6, r"রবিবার|sunday|robibar|rôbibar"),
]


def _clean_location_segment(value):
    value = TIME_RE.sub(" ", value)
    value = PERIOD_PM.sub(" ", value)
    value = PERIOD_AM.sub(" ", value)
    value = re.sub(r"আজকে?|আগামীকাল|কাল|tomorrow|today|আজ|\b(?:on|at|pickup|pick up|from)\b", " ", value, flags=re.I)
    for _, pattern in WEEKDAYS:
        value = re.sub(pattern, " ", value, flags=re.I)
    value = re.sub(r"\b(?:sedan|suv|microbus|pickup)\b|সেডান|মাইক্রোবাস", " ", value, flags=re.I)
    return re.sub(r"^[\s,;:—-]+|[\s,;:—-]+$", "", re.sub(r"\s+", " ", value)).strip()


def _route_locations(text):
    """Extract place phrases around explicit route words, including unknown Bangladesh addresses."""
    from_match = re.search(r"\bfrom\b", text, re.I)
    if from_match:
        remainder = text[from_match.end():]
        to_match = re.search(r"\bto\b", remainder, re.I)
        if to_match:
            pickup = _clean_location_segment(remainder[:to_match.start()])
            destination_tail = remainder[to_match.end():]
        else:
            pickup, destination_tail = "", remainder
    else:
        separator = re.search(r"থেকে|\btheke\b", text, re.I)
        if not separator:
            return None, None
        pickup = _clean_location_segment(text[:separator.start()])
        destination_tail = text[separator.end():]
    destination_tail = re.split(
        r"\s+(?:যাবো?|যেতে|যাই|যাত্রা|চলে\s*যাবো?|জাবো?|jabo|jabe|go(?:ing)?|drive|drop|and\s+return|আর|তারপর)\b",
        destination_tail, maxsplit=1, flags=re.I,
    )[0]
    destination = _clean_location_segment(destination_tail)
    return pickup or None, destination or None


def parse_message(raw, today):
    text = str(raw).translate(BN_DIGITS).strip()
    out = {
        "service_type": "unknown", "pickup_location": None, "destination": None, "date": None,
        "start_time": None, "end_time": None, "return_time": None, "vehicle_category": None, "preferences": [],
    }

    # ---- date
    if re.search(r"আগামীকাল|(?<!স)কাল(?:কে)?|tomorrow|\bkal\b|\bkaal\b", text, re.I):
        out["date"] = (today + timedelta(days=1)).isoformat()
    elif re.search(r"আজ|today|\baaj\b|\baj\b|aajke|ajke", text, re.I):
        out["date"] = today.isoformat()
    else:
        for weekday, pattern in WEEKDAYS:
            if re.search(pattern, text, re.I):
                days = (weekday - today.weekday()) % 7
                out["date"] = (today + timedelta(days=days or 7)).isoformat()
                break

    # ---- vehicle
    for name, rx in VEHICLES:
        if rx.search(text):
            out["vehicle_category"] = name
            break

    # ---- preferences
    if re.search(r"সস্তা|কম দাম|cheap|sasta|low price", text, re.I):
        out["preferences"].append("cheap")
    if re.search(r"অভিজ্ঞ|experienced|onek experience", text, re.I):
        out["preferences"].append("experienced")
    if re.search(r"ভালো রেটিং|best rated|top rated|good rating", text, re.I):
        out["preferences"].append("high_rating")

    # ---- duration
    hours = None
    dm = DURATION_RE.search(text)
    if dm:
        hours = int(dm.group(1))
        text = text.replace(dm.group(0), " ", 1)

    # ---- times
    matches = []
    spans = []
    for m in TIME_RE.finditer(text):
        matches.append((m.start(), m.end(), int(m.group(1)), int(m.group(2) or 0), m.group(3).lower()))
        spans.append(m.span())
    for m in TIME_24H_RE.finditer(text):
        if any(m.start() < end and m.end() > start for start, end in spans):
            continue
        matches.append((m.start(), m.end(), int(m.group(1)), int(m.group(2)), "24h"))
    matches.sort(key=lambda item: item[0])

    times = []
    for start, end, h, minute, suf in matches:
        ctx = text[max(0, start - 14): end + 6]
        has_pm, has_am = bool(PERIOD_PM.search(ctx)), bool(PERIOD_AM.search(ctx))
        if suf == "pm" and h < 12:
            h += 12
        elif suf == "am" and h == 12:
            h = 0
        elif suf not in ("am", "pm", "24h"):
            if has_pm and h < 12:
                h += 12
            elif has_am and h == 12:
                h = 0
        # period না থাকলে: আগের সময়ের চেয়ে ছোট হলে বিকেল/সন্ধ্যা ধরি ("৩টায় যাব, ৬টায় ফিরব")
        if times and suf not in ("am", "pm", "24h") and not has_pm and not has_am and h < 12:
            if h <= int(times[-1][:2]):
                h += 12
        times.append(f"{h:02d}:{minute:02d}")
    if times:
        out["start_time"] = times[0]

    # ---- service type
    is_return = bool(re.search(r"ফিরব(?:ো)?|ফিরে|ফেরব(?:ো)?|ফেরত|ব্যাক|return|come back|round|firbo|phirbo|ferot|back", text, re.I))
    if is_return:
        out["service_type"] = "round_trip"
        if len(times) > 1:
            out["return_time"] = times[1]
        if len(times) > 2:
            out["end_time"] = times[2]
    elif hours:
        out["service_type"] = "hourly"
    elif times or re.search(r"one\s*way|এক দিক|যাব|যেতে|jabo|যাওয়া|drop|\bto\b", text, re.I):
        out["service_type"] = "one_way"
    if hours and out["start_time"] and not is_return:
        h, m = map(int, out["start_time"].split(":"))
        from datetime import time
        out["end_time"] = add_hours(time(h % 24, m), hours).strftime("%H:%M")
        out["service_type"] = "hourly"

    # ---- places (উল্লেখের ক্রম অনুযায়ী)
    found = []
    for name, rx in PLACES:
        mm = rx.search(text)
        if mm:
            found.append((mm.start(), name))
    names = [n for _, n in sorted(found)]
    if len(names) >= 2:
        out["pickup_location"], out["destination"] = names[0], names[1]
    elif len(names) == 1:
        place_match = next((rx.search(text) for name, rx in PLACES if name == names[0] and rx.search(text)), None)
        place_start = place_match.start() if place_match else 0
        before_place = text[:place_start]
        after_place = text[place_match.end():] if place_match else ""
        explicit_pickup = bool(re.search(r"\bfrom\b|pickup|পিকআপ", before_place, re.I)) or bool(
            re.match(r"\s*(থেকে|theke)\b", after_place, re.I)
        )
        if explicit_pickup:
            out["pickup_location"] = names[0]
        elif out["service_type"] == "hourly" and not re.search(r"যাব|যেতে|jabo", text, re.I):
            out["pickup_location"] = names[0]
        else:
            out["destination"] = names[0]
    route_pickup, route_destination = _route_locations(text)
    if route_pickup:
        out["pickup_location"] = route_pickup
    if route_destination:
        out["destination"] = route_destination
    return out
