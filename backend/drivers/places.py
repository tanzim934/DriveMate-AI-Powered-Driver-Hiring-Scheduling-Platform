"""পরিচিত জায়গার নাম (বাংলা / Banglish / English) → canonical নাম। AI আউটপুট ও ফর্ম ইনপুট দুই জায়গাতেই ব্যবহার হয়।"""
import re

PLACES = [
    ("DIU", re.compile(r"\bdiu\b|ডিআইইউ", re.I)),
    ("Savar", re.compile(r"savar|সাভার", re.I)),
    ("Dhanmondi", re.compile(r"dhanmondi|ধানমন্ডি", re.I)),
    ("Mirpur", re.compile(r"mirpur|মিরপুর", re.I)),
    ("Uttara", re.compile(r"uttara|উত্তরা", re.I)),
    ("Gulshan", re.compile(r"gulshan|গুলশান", re.I)),
    ("Airport", re.compile(r"airport|এয়ারপোর্ট|বিমানবন্দর", re.I)),
    ("Banani", re.compile(r"banani|বনানী", re.I)),
    ("Mohakhali", re.compile(r"mohakhali|মহাখালী", re.I)),
    ("Chittagong", re.compile(r"chittagong|chattogram|চট্টগ্রাম", re.I)),
    ("Gazipur", re.compile(r"\bgazipur\b|গাজীপুর", re.I)),
    ("Narayanganj", re.compile(r"\bnarayanganj\b|নারায়ণগঞ্জ|নারায়ণগঞ্জ", re.I)),
    ("Sylhet", re.compile(r"\bsylhet\b|সিলেট", re.I)),
    ("Rajshahi", re.compile(r"\brajshahi\b|রাজশাহী", re.I)),
    ("Khulna", re.compile(r"\bkhulna\b|খুলনা", re.I)),
    ("Barisal", re.compile(r"\bbarisal\b|বরিশাল", re.I)),
    ("Rangpur", re.compile(r"\brangpur\b|রংপুর", re.I)),
    ("Mymensingh", re.compile(r"\bmymensingh\b|ময়মনসিংহ|ময়মনসিংহ", re.I)),
    ("Cumilla", re.compile(r"\bcumilla\b|কুমিল্লা", re.I)),
    ("Cox's Bazar", re.compile(r"\bcox'?s\s+bazar\b|কক্সবাজার", re.I)),
    ("Tangail", re.compile(r"\btangail\b|টাঙ্গাইল", re.I)),
    ("Bogura", re.compile(r"\bbogura\b|বগুড়া|বগুরা", re.I)),
    ("Jashore", re.compile(r"\bjashore\b|\bjessore\b|যশোর", re.I)),
    ("Dinajpur", re.compile(r"\bdinajpur\b|দিনাজপুর", re.I)),
    ("Pabna", re.compile(r"\bpabna\b|পাবনা", re.I)),
    ("Feni", re.compile(r"\bfeni\b|ফেনী", re.I)),
    ("Narsingdi", re.compile(r"\bnarsingdi\b|নরসিংদী", re.I)),
    ("Faridpur", re.compile(r"\bfaridpur\b|ফরিদপুর", re.I)),
    ("Dhaka", re.compile(r"\bdhaka\b|ঢাকা", re.I)),
]


def canonical_place(value):
    """চেনা জায়গা হলে canonical নাম, নাহলে মূল টেক্সট (trim করা)। ফাঁকা হলে None।"""
    if not value:
        return None
    text = str(value).strip()
    if not text:
        return None
    # Full addresses must survive unchanged for geocoding and driver confirmation.
    address_cue = re.search(
        r"[,#]|\b(house|flat|road|rd\.?|street|sector|block|holding|plot|lane|apartment|building|floor|apt)\b|বাড়ি|বাসা|রোড|সড়ক|সেক্টর|ব্লক|ফ্ল্যাট",
        text, re.I,
    )
    if address_cue or len(text) > 40:
        return text[:255]
    for name, rx in PLACES:
        if rx.search(text):
            return name
    return text[:255]
