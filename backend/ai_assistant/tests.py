from datetime import date, timedelta
from unittest import mock

import requests
from django.test import override_settings

from ai_assistant import fallback
from ai_assistant.models import AIRequestLog
from drivers.testing import BaseAPITest

TODAY = date(2026, 11, 24)


def gemini_ok(payload):
    import json
    resp = mock.Mock(status_code=200)
    resp.json.return_value = {"candidates": [{"content": {"parts": [{"text": json.dumps(payload)}]}}]}
    return resp


class FallbackParserTests(BaseAPITest):
    def test_four_demo_sentences(self):
        p = fallback.parse_message("আজ বিকেল ৩টায় DIU থেকে Savar যাব, ৬টায় ফিরব", TODAY)
        self.assertEqual((p["service_type"], p["pickup_location"], p["destination"], p["date"], p["start_time"], p["return_time"]),
                         ("round_trip", "DIU", "Savar", "2026-11-24", "15:00", "18:00"))
        p = fallback.parse_message("Tomorrow 10am Dhanmondi to Airport one way, SUV lagbe", TODAY)
        self.assertEqual((p["service_type"], p["pickup_location"], p["destination"], p["date"], p["start_time"], p["vehicle_category"]),
                         ("one_way", "Dhanmondi", "Airport", "2026-11-25", "10:00", "suv"))
        p = fallback.parse_message("আগামীকাল সকাল ৮টা থেকে ৩ ঘণ্টার জন্য চালক দরকার, Dhanmondi, sedan", TODAY)
        self.assertEqual((p["service_type"], p["pickup_location"], p["start_time"], p["end_time"], p["vehicle_category"]),
                         ("hourly", "Dhanmondi", "08:00", "11:00", "sedan"))
        p = fallback.parse_message("kal dupur 12 te Gulshan to Savar, one way, sedan", TODAY)
        self.assertEqual((p["pickup_location"], p["destination"], p["start_time"], p["service_type"]),
                         ("Gulshan", "Savar", "12:00", "one_way"))


@override_settings(AI_PROVIDER="gemini")
class InterpretApiTests(BaseAPITest):
    def call(self, message, previous=None):
        body = {"message": message}
        if previous:
            body["previous"] = previous
        return self.client_for(self.customer).post("/api/ai/interpret/", body, format="json")

    @override_settings(GEMINI_API_KEY="")
    def test_no_key_uses_fallback_and_reports_missing(self):
        r = self.call("kal dupur 12 te Gulshan to Savar, one way")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["source"], "fallback")
        self.assertTrue(r.data["warning"])
        self.assertEqual(r.data["missing_fields"], ["vehicle_category"])
        self.assertIn("গাড়ির ধরন", r.data["clarification_question"])
        self.assertEqual(AIRequestLog.objects.count(), 1)

    @override_settings(GEMINI_API_KEY="k")
    def test_gemini_success_is_validated_and_normalized(self):
        payload = {"service_type": "round_trip", "pickup_location": "ডিআইইউ", "destination": "সাভার", "date": "2026-12-01",
                   "start_time": "15:00", "end_time": "", "return_time": "18:00", "vehicle_category": "SEDAN",
                   "preferences": ["cheap", "hacker"], "clarification_question": ""}
        with mock.patch("ai_assistant.gemini.requests.post", return_value=gemini_ok(payload)) as post:
            r = self.call("test")
        self.assertEqual(r.data["source"], "gemini")
        self.assertEqual(r.data["pickup_location"], "DIU")
        self.assertEqual(r.data["destination"], "Savar")
        self.assertEqual(r.data["vehicle_category"], "sedan")
        self.assertEqual(r.data["preferences"], ["cheap"])
        self.assertEqual(r.data["missing_fields"], [])
        self.assertEqual(r.data["confidence"], "high")
        self.assertEqual(post.call_args.kwargs["headers"]["x-goog-api-key"], "k")  # key header-এ, URL-এ নয়
        self.assertNotIn("key=", post.call_args.args[0])

    @override_settings(GEMINI_API_KEY="k")
    def test_gemini_garbage_values_are_dropped(self):
        payload = {"service_type": "teleport", "pickup_location": "x" * 500, "destination": "", "date": "tomorrow-ish",
                   "start_time": "99:99", "end_time": "", "return_time": "", "vehicle_category": "tank",
                   "preferences": "cheap", "clarification_question": ""}
        with mock.patch("ai_assistant.gemini.requests.post", return_value=gemini_ok(payload)):
            r = self.call("test")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["service_type"], "unknown")
        self.assertIsNone(r.data["date"])
        self.assertIsNone(r.data["start_time"])
        self.assertIsNone(r.data["vehicle_category"])
        self.assertLessEqual(len(r.data["pickup_location"]), 255)
        self.assertIn("service_type", r.data["missing_fields"])

    @override_settings(GEMINI_API_KEY="k")
    def test_ai_failures_fall_back_gracefully(self):
        sentence = "Tomorrow 10am Dhanmondi to Airport one way, SUV lagbe"
        cases = {
            "timeout": mock.Mock(side_effect=requests.Timeout()),
            "http500": mock.Mock(return_value=mock.Mock(status_code=500)),
            "http429": mock.Mock(return_value=mock.Mock(status_code=429)),
            "badjson": mock.Mock(return_value=mock.Mock(status_code=200, json=mock.Mock(return_value={"candidates": [{"content": {"parts": [{"text": "not json {"}]}}]}))),
            "empty": mock.Mock(return_value=mock.Mock(status_code=200, json=mock.Mock(return_value={"promptFeedback": {"blockReason": "SAFETY"}}))),
            "boom": mock.Mock(side_effect=RuntimeError("boom")),
        }
        for name, m in cases.items():
            with self.subTest(name), mock.patch("ai_assistant.gemini.requests.post", m), mock.patch("ai_assistant.gemini.time.sleep"):
                r = self.call(sentence)
                self.assertEqual(r.status_code, 200)
                self.assertEqual(r.data["source"], "fallback")
                self.assertEqual(r.data["destination"], "Airport")
                self.assertTrue(r.data["warning"])
        self.assertTrue(AIRequestLog.objects.filter(source="fallback").exclude(error_message="").exists())

    @override_settings(GEMINI_API_KEY="")
    def test_clarification_followup_merges_previous(self):
        first = self.call("kal dupur 12 te Gulshan to Savar, one way").data
        second = self.call("sedan", previous=first)
        self.assertEqual(second.data["vehicle_category"], "sedan")
        self.assertEqual(second.data["pickup_location"], "Gulshan")
        self.assertEqual(second.data["missing_fields"], [])
        # round-trip-এ শুধু "৬টায়" উত্তর → return_time
        first = self.call("আজ বিকেল ৩টায় DIU থেকে Savar যাব, ফিরব sedan").data
        self.assertIn("return_time", first["missing_fields"])
        second = self.call("সন্ধ্যা ৬টায়", previous=first)
        self.assertEqual(second.data["return_time"], "18:00")
        self.assertEqual(second.data["start_time"], "15:00")

    def test_input_limits(self):
        c = self.client_for(self.customer)
        self.assertEqual(c.post("/api/ai/interpret/", {"message": ""}, format="json").status_code, 400)
        self.assertEqual(c.post("/api/ai/interpret/", {"message": "a" * 1001}, format="json").status_code, 400)
