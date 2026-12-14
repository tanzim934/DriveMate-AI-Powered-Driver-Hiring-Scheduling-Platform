"""Gemini সংযোগ আছে কিনা তা যাচাই: python manage.py check_gemini

এটি একটি নমুনা বাক্য পাঠিয়ে আসল উত্তর বা আসল error দেখায়।
"""
from datetime import date

from django.conf import settings
from django.core.management.base import BaseCommand

from ai_assistant import gemini

SAMPLE = "কাল বিকেল ৩টায় DIU থেকে Savar যাব, সেডান লাগবে"


class Command(BaseCommand):
    help = "Gemini API key ও model ঠিক কাজ করছে কিনা পরীক্ষা করে"

    def handle(self, *args, **options):
        if not settings.GEMINI_API_KEY:
            self.stdout.write(self.style.ERROR("GEMINI_API_KEY খালি। backend/.env-এ key বসান, তারপর server restart করুন।"))
            return
        self.stdout.write(f"Model: {settings.GEMINI_MODEL}")
        try:
            data = gemini.extract(SAMPLE, None, date.today())
        except gemini.GeminiError as e:
            self.stdout.write(self.style.ERROR(f"FAILED: {e}"))
            self.stdout.write("কারণ অনুযায়ী: 400/403 = key ভুল বা নাম ভুল, 429 = quota শেষ, 404 = model নাম ভুল।")
            return
        self.stdout.write(self.style.SUCCESS("OK, Gemini সাড়া দিয়েছে:"))
        self.stdout.write(str(data))
