import io

from django.core.files.uploadedfile import SimpleUploadedFile

from drivers.models import AvailabilitySlot, DriverProfile
from drivers.testing import BaseAPITest, tomorrow


class MatchingTests(BaseAPITest):
    def match(self, **over):
        return self.client_for(self.customer).post("/api/drivers/match/", self.trip(**over), format="json")

    def test_only_approved_matching_vehicle_and_area(self):
        r = self.match()
        self.assertEqual(r.status_code, 200)
        names = [d["username"] for d in r.data["drivers"]]
        self.assertEqual(names, ["rahim", "karim"])  # jamal pending বাদ; রেটিং অনুযায়ী সাজানো
        r = self.match(vehicle_category="suv")
        self.assertEqual([d["username"] for d in r.data["drivers"]], ["rahim"])
        r = self.match(pickup_location="Gulshan", destination="Airport")
        self.assertEqual(r.data["count"], 0)

    def test_bangla_place_names_are_canonicalized(self):
        r = self.match(pickup_location="ডিআইইউ", destination="সাভার")
        self.assertEqual(r.data["count"], 2)

    def test_fare_calculation_server_side(self):
        r = self.match(service_type="hourly", pickup_location="Savar", destination="", start_time="08:00", end_time="10:30")
        rahim = next(d for d in r.data["drivers"] if d["username"] == "rahim")
        self.assertEqual(rahim["quote"]["total"], 350 * 3)  # ২.৫ ঘণ্টা → ৩ ঘণ্টা বিল
        r = self.match(service_type="round_trip", return_time="18:00")
        rahim = next(d for d in r.data["drivers"] if d["username"] == "rahim")
        self.assertEqual(rahim["quote"]["total"], 1600)

    def test_preferences_change_ranking(self):
        r = self.client_for(self.customer).post("/api/drivers/match/", {**self.trip(), "preferences": ["cheap"]}, format="json")
        self.assertEqual(r.data["drivers"][0]["username"], "karim")

    def test_validation_errors(self):
        self.assertEqual(self.match(date="2020-01-01").status_code, 400)
        self.assertEqual(self.match(service_type="round_trip").status_code, 400)  # return_time নেই
        self.assertEqual(self.match(service_type="hourly", destination="", end_time="14:00").status_code, 400)  # end < start
        self.assertEqual(self.match(destination="").status_code, 400)  # one_way-তে destination লাগবে

    def test_availability_slots(self):
        d = self.d1
        # unavailable slot overlap করলে বাদ
        AvailabilitySlot.objects.create(driver=d, date=tomorrow(), start_time="14:00", end_time="16:00", is_available=False)
        self.assertEqual([x["username"] for x in self.match().data["drivers"]], ["karim"])
        # available window দেওয়া থাকলে পুরো সময় তার ভেতরে পড়তে হবে
        AvailabilitySlot.objects.filter(driver=d).delete()
        AvailabilitySlot.objects.create(driver=d, date=tomorrow(), start_time="09:00", end_time="15:30", is_available=True)
        self.assertEqual(self.match(start_time="14:00", end_time="15:00").data["count"], 2)
        self.assertEqual([x["username"] for x in self.match(start_time="15:00").data["drivers"]], ["karim"])  # ১৫:০০–১৭:০০ window-এর বাইরে যায়


class DriverProfileAdminTests(BaseAPITest):
    def test_admin_can_open_complete_driver_profile(self):
        AvailabilitySlot.objects.create(driver=self.d1, date=tomorrow(), start_time="09:00", end_time="12:00", is_available=True)
        admin = self.client_for(self.admin)
        response = admin.get(f"/api/admin/drivers/{self.d1.id}/profile/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["username"], "rahim")
        self.assertEqual(response.data["email"], "rahim@x.com")
        self.assertEqual(response.data["license"], "LIC-rahim")
        self.assertEqual(response.data["areas"], ["DIU", "Savar"])
        self.assertEqual(response.data["availability_slots"][0]["start_time"], "09:00")
        self.assertEqual(response.data["booking_summary"], {"total": 0, "completed": 0, "active": 0})
        self.assertEqual(self.client_for(self.customer).get(f"/api/admin/drivers/{self.d1.id}/profile/").status_code, 403)
        self.assertEqual(admin.get("/api/admin/drivers/9999/profile/").status_code, 404)

    def test_driver_updates_profile(self):
        c = self.client_for(self.d1.user)
        r = c.patch("/api/drivers/me/", {"areas": ["savar", "সাভার", "Mirpur"], "vehicles": ["suv"], "hourly_rate": 400, "experience": 9}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["areas"], ["Mirpur", "Savar"])
        self.assertEqual(r.data["vehicles"], ["suv"])
        self.assertEqual(r.data["rates"]["hourly"], 400)
        self.assertEqual(r.data["status"], "approved")
        r = c.patch("/api/drivers/me/", {"license": "NEW-1"}, format="json")
        self.assertEqual(r.data["status"], "pending")  # license বদলালে আবার যাচাই
        self.assertEqual(c.patch("/api/drivers/me/", {"hourly_rate": -5}, format="json").status_code, 400)

    def test_admin_approve_reject(self):
        a = self.client_for(self.admin)
        lst = a.get("/api/admin/drivers/?status=pending")
        self.assertEqual([d["username"] for d in lst.data], ["jamal"])
        # Approval requires an uploaded licence document; this fixture represents one already submitted.
        self.d_pending.license_document = "license_documents/jamal-license.pdf"
        self.d_pending.save(update_fields=["license_document"])
        r = a.post(f"/api/admin/drivers/{self.d_pending.id}/decision/", {"status": "approved"}, format="json")
        self.assertEqual(r.data["status"], "approved")
        self.assertEqual(a.post(f"/api/admin/drivers/{self.d_pending.id}/decision/", {"status": "hack"}, format="json").status_code, 400)
        self.assertEqual(a.post("/api/admin/drivers/9999/decision/", {"status": "approved"}, format="json").status_code, 404)

    def test_csv_import(self):
        a = self.client_for(self.admin)
        csv_text = (
            "driver_id,date,start_time,end_time,is_available\n"
            f"{self.d1.id},2030-01-01,08:00,20:00,true\n"
            "9999,2030-01-01,09:00,18:00,true\n"
            f"{self.d2.id},01-01-2030,09:00,18:00,true\n"
            f"{self.d2.id},2030-01-01,18:00,09:00,true\n"
            f"{self.d2.id},2030-01-02,09:00,12:00,false\n"
        )
        f = SimpleUploadedFile("a.csv", csv_text.encode(), content_type="text/csv")
        r = a.post("/api/admin/availability/import/", {"file": f}, format="multipart")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.data["created"], 2)
        self.assertEqual(len(r.data["errors"]), 3)
        bad = SimpleUploadedFile("a.csv", b"x,y\n1,2\n", content_type="text/csv")
        self.assertEqual(a.post("/api/admin/availability/import/", {"file": bad}, format="multipart").status_code, 400)
        txt = SimpleUploadedFile("a.txt", b"hi", content_type="text/plain")
        self.assertEqual(a.post("/api/admin/availability/import/", {"file": txt}, format="multipart").status_code, 400)
        cust = self.client_for(self.customer)
        self.assertEqual(cust.post("/api/admin/availability/import/", {}, format="multipart").status_code, 403)
