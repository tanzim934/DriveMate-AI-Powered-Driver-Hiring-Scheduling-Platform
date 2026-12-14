import io
import tempfile
from unittest.mock import patch

import requests
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from PIL import Image

from drivers.models import AvailabilitySlot
from drivers.routing import RouteError, estimate_route, haversine_km
from drivers.testing import BaseAPITest, tomorrow


def _png_bytes():
    buf = io.BytesIO()
    Image.new("RGB", (10, 10), "blue").save(buf, "PNG")
    return buf.getvalue()


class RouteTests(BaseAPITest):
    def test_haversine_known_distance(self):
        # ঢাকা ↔ চট্টগ্রাম সরল রেখায় প্রায় ২২০ কিমি
        d = haversine_km((23.8103, 90.4125), (22.3569, 91.7832))
        self.assertTrue(200 < d < 240)

    def test_unknown_place_without_network_raises(self):
        with patch("drivers.routing.requests.get", side_effect=requests.ConnectionError("offline")):
            with self.assertRaises(RouteError):
                estimate_route("Atlantis", "Savar")

    def test_osrm_failure_falls_back_to_estimate(self):
        with patch("drivers.routing.requests.get", side_effect=requests.ConnectionError("offline")):
            r = estimate_route("DIU", "Savar")
        self.assertEqual(r["source"], "estimate")
        self.assertGreater(r["distance_km"], 0)
        self.assertEqual(r["pickup"]["name"], "DIU")

    def test_endpoint(self):
        c = self.client_for(self.customer)
        with patch("drivers.routing.requests.get", side_effect=requests.ConnectionError("offline")):
            r = c.get("/api/routes/estimate/", {"pickup": "DIU", "destination": "Savar"})
        self.assertEqual(r.status_code, 200)
        self.assertIn("path", r.data)
        self.assertEqual(c.get("/api/routes/estimate/", {"pickup": "DIU"}).status_code, 400)


class DriverPhotoTests(BaseAPITest):
    @override_settings(MEDIA_ROOT=tempfile.mkdtemp())
    def test_driver_uploads_valid_png(self):
        f = SimpleUploadedFile("p.png", _png_bytes(), content_type="image/png")
        r = self.client_for(self.d1.user).post("/api/drivers/me/photo/", {"photo": f}, format="multipart")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(r.data["photo"].startswith("/media/driver_photos/"))

    @override_settings(MEDIA_ROOT=tempfile.mkdtemp())
    def test_fake_image_rejected(self):
        f = SimpleUploadedFile("p.jpg", b"not an image", content_type="image/jpeg")
        r = self.client_for(self.d1.user).post("/api/drivers/me/photo/", {"photo": f}, format="multipart")
        self.assertEqual(r.status_code, 400)

    def test_wrong_type_rejected(self):
        f = SimpleUploadedFile("p.gif", _png_bytes(), content_type="image/gif")
        r = self.client_for(self.d1.user).post("/api/drivers/me/photo/", {"photo": f}, format="multipart")
        self.assertEqual(r.status_code, 400)

    def test_customer_cannot_upload(self):
        f = SimpleUploadedFile("p.png", _png_bytes(), content_type="image/png")
        r = self.client_for(self.customer).post("/api/drivers/me/photo/", {"photo": f}, format="multipart")
        self.assertEqual(r.status_code, 403)


class CustomerAvailabilityCalendarTests(BaseAPITest):
    def test_customer_sees_free_windows_with_bookings_removed(self):
        target_date = tomorrow()
        AvailabilitySlot.objects.create(
            driver=self.d1, date=target_date, start_time="09:00", end_time="18:00", is_available=True,
        )
        customer = self.client_for(self.customer)
        booking = customer.post("/api/bookings/", {
            **self.trip(), "driver_id": self.d1.id,
        }, format="json")
        self.assertEqual(booking.status_code, 201)

        response = customer.get(f"/api/drivers/{self.d1.id}/availability-calendar/?date={target_date}")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["windows"], [
            {"start_time": "09:00", "end_time": "15:00"},
            {"start_time": "17:00", "end_time": "18:00"},
        ])

    def test_only_customers_can_view_approved_driver_calendar(self):
        url = f"/api/drivers/{self.d1.id}/availability-calendar/?date={tomorrow()}"
        self.assertEqual(self.client_for(self.d1.user).get(url).status_code, 403)
        self.assertEqual(self.client_for(self.admin).get(url).status_code, 403)
