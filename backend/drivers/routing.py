"""
রাস্তার রুট ও দূরত্ব হিসাব।

ধাপ:
1. নির্বাচিত Google Place-এর স্থানাঙ্ক, অথবা built-in city-center coordinates।
2. দুই স্থানাঙ্কের মধ্যে রাস্তার রুট → OSRM public server (ইন্টারনেট লাগে)।
3. কোনো network সমস্যা হলে → সরল রেখার দূরত্ব × ১.৩ (আনুমানিক, source="estimate")।

নোট: ভাড়া এখনও আগের নিয়মে (রেট × ঘণ্টা/ট্রিপ) হিসাব হয়, দূরত্ব দিয়ে নয়।
"""
import logging
import math

import requests
from django.core.cache import cache

from .places import PLACES

log = logging.getLogger(__name__)

OSRM_URL = "https://router.project-osrm.org/route/v1/driving/{a};{b}"
TIMEOUT_SECONDS = 6
CACHE_SECONDS = 60 * 60 * 24  # এক দিন
ESTIMATE_DETOUR_FACTOR = 1.3  # সরল রেখা থেকে রাস্তা সাধারণত ~৩০% বেশি
ESTIMATE_AVG_KMH = 20  # ঢাকার ট্রাফিক বিবেচনায় আনুমানিক গড় গতি

# canonical নাম (places.py) → আনুমানিক কেন্দ্র। প্রয়োজনে এখানে ঠিক করে নিতে পারেন।
CITY_COORDS = {
    "DIU": (23.7465, 90.3745),
    "Savar": (23.8583, 90.2667),
    "Dhanmondi": (23.7461, 90.3742),
    "Mirpur": (23.8069, 90.3687),
    "Uttara": (23.8759, 90.3795),
    "Gulshan": (23.7925, 90.4078),
    "Airport": (23.8433, 90.3978),
    "Banani": (23.7940, 90.4043),
    "Mohakhali": (23.7785, 90.4010),
    "Dhaka": (23.8103, 90.4125),
    "Chittagong": (22.3569, 91.7832),
    "Gazipur": (23.9999, 90.4203),
    "Narayanganj": (23.6238, 90.5000),
    "Sylhet": (24.8949, 91.8687),
    "Rajshahi": (24.3745, 88.6042),
    "Khulna": (22.8456, 89.5403),
    "Barisal": (22.7010, 90.3535),
    "Rangpur": (25.7439, 89.2752),
    "Mymensingh": (24.7471, 90.4203),
    "Cumilla": (23.4607, 91.1809),
    "Cox's Bazar": (21.4272, 92.0058),
    "Tangail": (24.2513, 89.9167),
    "Bogura": (24.8465, 89.3773),
    "Jashore": (23.1664, 89.2081),
    "Dinajpur": (25.6279, 88.6332),
    "Pabna": (24.0064, 89.2372),
    "Feni": (23.0159, 91.3976),
    "Narsingdi": (23.9322, 90.7151),
    "Faridpur": (23.6070, 89.8429),
}


class RouteError(Exception):
    pass


def haversine_km(a, b):
    """দুই (lat, lng) বিন্দুর সরল রেখার দূরত্ব, কিলোমিটারে।"""
    r = 6371.0
    lat1, lon1 = map(math.radians, a)
    lat2, lon2 = map(math.radians, b)
    dlat, dlon = lat2 - lat1, lon2 - lon1
    h = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def geocode(name):
    """জায়গার নাম → (lat, lng) বা None।"""
    if name in CITY_COORDS:
        return CITY_COORDS[name]
    for city, pattern in PLACES:
        if city in CITY_COORDS and pattern.search(name):
            return CITY_COORDS[city]
    return None


def estimate_route(pickup, destination, pickup_point=None, destination_point=None):
    """
    pickup ও destination (canonical নাম) → দূরত্ব, সময়, পথের বিন্দু।
    RouteError ছুঁড়ে যদি কোনো জায়গার স্থানাঙ্ক না পাওয়া যায়।
    """
    a = pickup_point or geocode(pickup)
    b = destination_point or geocode(destination)
    if not a or not b:
        raise RouteError("এই এলাকার অবস্থান খুঁজে পাওয়া যায়নি। নামটি একটু বদলে লিখুন।")

    key = f"route:{a[0]:.4f},{a[1]:.4f}:{b[0]:.4f},{b[1]:.4f}"
    cached = cache.get(key)
    if cached:
        result = dict(cached)
    else:
        try:
            url = OSRM_URL.format(a=f"{a[1]},{a[0]}", b=f"{b[1]},{b[0]}")  # OSRM-এ lng,lat ক্রম
            resp = requests.get(url, params={"overview": "full", "geometries": "geojson"}, timeout=TIMEOUT_SECONDS)
            resp.raise_for_status()
            data = resp.json()

            # Validate the response structure
            if "routes" not in data or not data["routes"]:
                raise ValueError("OSRM response missing 'routes' or empty routes list")

            route = data["routes"][0]
            if "geometry" in route and "coordinates" in route["geometry"]:
                result = {
                    "distance_km": round(route["distance"] / 1000, 1),
                    "duration_min": round(route["duration"] / 60),
                    "path": [[lat, lng] for lng, lat in route["geometry"]["coordinates"]],
                    "source": "osrm",
                }
            else:
                log.warning("OSRM response missing 'geometry.coordinates', using estimate")
                raise KeyError("Missing 'geometry.coordinates' in OSRM response")
        except Exception as e:
            log.warning("OSRM route failed, using estimate: %s", str(e), exc_info=True)
            km = haversine_km(a, b) * ESTIMATE_DETOUR_FACTOR
            result = {
                "distance_km": round(km, 1),
                "duration_min": round(km / ESTIMATE_AVG_KMH * 60),
                "path": [list(a), list(b)],
                "source": "estimate",
            }
        cache.set(key, result, CACHE_SECONDS)

    result["pickup"] = {"name": pickup, "lat": a[0], "lng": a[1]}
    result["destination"] = {"name": destination, "lat": b[0], "lng": b[1]}
    return result
