"""Driver matching, availability, conflict check ও fare calculation — সব business logic এখানে।"""
import math
from collections import defaultdict
from datetime import time

from .models import AvailabilitySlot, DriverProfile, DriverServiceArea
from .places import PLACES

ACTIVE_STATUSES = ("requested", "accepted")


def to_minutes(t):
    return t.hour * 60 + t.minute


def add_hours(t, hours):
    total = min(23 * 60 + 59, to_minutes(t) + hours * 60)
    return time(total // 60, total % 60)


def resolve_end_time(service_type, start, end, return_time):
    """যে সময় পর্যন্ত ড্রাইভার ব্যস্ত থাকবে। Round trip-এ end হলো final drop-off।"""
    if service_type == "round_trip":
        return end
    if service_type == "one_way" and not end:
        return add_hours(start, 2)
    return end


def overlaps(a_start, a_end, b_start, b_end):
    return to_minutes(a_start) < to_minutes(b_end) and to_minutes(a_end) > to_minutes(b_start)


def has_conflict(driver, date, start, end, exclude_booking_id=None, statuses=ACTIVE_STATUSES):
    from bookings.models import Booking

    qs = Booking.objects.filter(
        driver=driver, status__in=statuses, date=date, start_time__lt=end, end_time__gt=start
    )
    if exclude_booking_id:
        qs = qs.exclude(pk=exclude_booking_id)
    return qs.exists()


def within_availability(slots, start, end):
    """
    - কোনো slot না থাকলে → available (default)
    - 'unavailable' slot-এর সাথে overlap করলে → না
    - 'available' slot থাকলে অনুরোধের পুরো সময় অন্তত একটির ভেতরে পড়তে হবে
    """
    if not slots:
        return True
    for s in slots:
        if not s.is_available and overlaps(start, end, s.start_time, s.end_time):
            return False
    free = [s for s in slots if s.is_available]
    if free:
        return any(to_minutes(s.start_time) <= to_minutes(start) and to_minutes(s.end_time) >= to_minutes(end) for s in free)
    return True


def calculate_fare(driver, service_type, start, end):
    """ভাড়া হিসাব — সবসময় সার্ভারে, AI বা frontend থেকে নয়।"""
    if service_type == "hourly":
        minutes = to_minutes(end) - to_minutes(start)
        hours = max(1, math.ceil(minutes / 60))
        total = driver.hourly_rate * hours
        items = [
            {"label": "রেট / ঘণ্টা", "value": driver.hourly_rate},
            {"label": "বিলযোগ্য ঘণ্টা", "value": f"{hours} ঘণ্টা"},
            {"label": "সার্ভিস ফি", "value": 0},
        ]
    elif service_type == "round_trip":
        total = driver.round_trip_rate
        items = [{"label": "রাউন্ড ট্রিপ রেট", "value": total}, {"label": "সার্ভিস ফি", "value": 0}]
    else:
        total = driver.one_way_rate
        items = [{"label": "ট্রিপ রেট", "value": total}, {"label": "সার্ভিস ফি", "value": 0}]
    return {"total": total, "items": items}


def trip_areas(params):
    known_areas = {name.casefold() for name, _ in PLACES}
    areas = []
    for location in (params.get("pickup_location"), params.get("destination")):
        if not location:
            continue
        # Known areas and driver-defined exact service areas remain strict.
        # A full, unrecognized street address is still a valid booking request;
        # the selected driver confirms whether they can cover it.
        if location.casefold() in known_areas or DriverServiceArea.objects.filter(name__iexact=location).exists():
            areas.append(location)
    return areas


def eligible_queryset(params):
    """Approved + গাড়ির ধরন + এলাকা মিলে এমন ড্রাইভার (availability/conflict আলাদাভাবে দেখা হয়)।"""
    qs = DriverProfile.objects.filter(status=DriverProfile.Status.APPROVED, vehicles__category=params["vehicle_category"])
    for area in trip_areas(params):
        qs = qs.filter(areas__name__iexact=area)
    return qs.distinct().select_related("user").prefetch_related("vehicles", "areas")


def _slots_by_driver(driver_ids, date):
    grouped = defaultdict(list)
    for s in AvailabilitySlot.objects.filter(driver_id__in=driver_ids, date=date):
        grouped[s.driver_id].append(s)
    return grouped


def is_driver_free(driver, params, slots=None):
    """availability + booking conflict দুটোই পাস করলে True।"""
    if slots is None:
        slots = list(AvailabilitySlot.objects.filter(driver=driver, date=params["date"]))
    if not within_availability(slots, params["start_time"], params["end_time"]):
        return False
    return not has_conflict(driver, params["date"], params["start_time"], params["end_time"])


def driver_is_eligible(driver, params):
    """একজন নির্দিষ্ট ড্রাইভার এই ট্রিপের জন্য যোগ্য কিনা (booking তৈরির সময় আবার যাচাই হয়)।"""
    if driver.status != DriverProfile.Status.APPROVED:
        return False, "এই ড্রাইভার এখনও অনুমোদিত নন।"
    if not driver.vehicles.filter(category=params["vehicle_category"]).exists():
        return False, "এই ড্রাইভারের কাছে নির্বাচিত গাড়ির ধরন নেই।"
    if any(not driver.areas.filter(name__iexact=area).exists() for area in trip_areas(params)):
        return False, "এই ড্রাইভার এই এলাকায় সার্ভিস দেন না।"
    if not is_driver_free(driver, params):
        return False, "এই সময়ে ড্রাইভার available নন (অন্য বুকিং বা ছুটি আছে)।"
    return True, ""


def reason_for(driver, prefs):
    if "cheap" in prefs:
        return f"ঘণ্টায় মাত্র ৳{driver.hourly_rate} — সাশ্রয়ী।"
    if "experienced" in prefs:
        return f"{driver.experience_years} বছরের অভিজ্ঞতা।"
    if driver.rating:
        return f"রেটিং {float(driver.rating):.1f}, অভিজ্ঞতা {driver.experience_years} বছর।"
    return f"{driver.experience_years} বছরের অভিজ্ঞতা সম্পন্ন নতুন চালক।"


def find_drivers(params, preferences=()):
    """Matching pipeline: approved → vehicle/area → availability → conflict → rank + fare।"""
    prefs = list(preferences or [])
    candidates = list(eligible_queryset(params))
    slots = _slots_by_driver([d.id for d in candidates], params["date"])
    from bookings.models import Booking

    busy = set(
        Booking.objects.filter(
            status__in=ACTIVE_STATUSES, date=params["date"],
            start_time__lt=params["end_time"], end_time__gt=params["start_time"],
        ).values_list("driver_id", flat=True)
    )
    result = []
    for d in candidates:
        if d.id in busy:
            continue
        if not within_availability(slots.get(d.id, []), params["start_time"], params["end_time"]):
            continue
        quote = calculate_fare(d, params["service_type"], params["start_time"], params["end_time"])
        result.append((d, quote, reason_for(d, prefs)))

    if "cheap" in prefs:
        result.sort(key=lambda r: (r[1]["total"], -float(r[0].rating)))
    elif "experienced" in prefs:
        result.sort(key=lambda r: (-r[0].experience_years, -float(r[0].rating)))
    else:  # high_rating বা কোনো পছন্দ নেই
        result.sort(key=lambda r: (-float(r[0].rating), -r[0].experience_years))
    return result
