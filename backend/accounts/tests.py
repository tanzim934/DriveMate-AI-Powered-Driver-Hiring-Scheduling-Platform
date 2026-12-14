from rest_framework.test import APIClient

from accounts.models import User
from drivers.models import DriverProfile
from drivers.testing import BaseAPITest


class AuthTests(BaseAPITest):
    def test_register_customer_and_driver_creates_profiles(self):
        c = APIClient()
        r = c.post("/api/auth/register/", {"username": "newc", "email": "n@x.com", "password": "StrongPass123", "role": "customer"}, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.data["user"]["role"], "customer")
        self.assertTrue(r.data["token"])
        r = c.post("/api/auth/register/", {"username": "newd", "email": "d@x.com", "password": "StrongPass123", "role": "driver"}, format="json")
        self.assertEqual(r.status_code, 201)
        self.assertEqual(DriverProfile.objects.get(user__username="newd").status, "pending")

    def test_cannot_self_register_as_admin(self):
        r = APIClient().post("/api/auth/register/", {"username": "x", "email": "x@x.com", "password": "StrongPass123", "role": "admin"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertFalse(User.objects.filter(username="x").exists())

    def test_duplicate_username_and_weak_password_rejected(self):
        c = APIClient()
        r = c.post("/api/auth/register/", {"username": "CUST", "email": "z@x.com", "password": "StrongPass123", "role": "customer"}, format="json")
        self.assertEqual(r.status_code, 400)
        r = c.post("/api/auth/register/", {"username": "ok1", "email": "o@x.com", "password": "12345678", "role": "customer"}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_login_logout_flow(self):
        c = APIClient()
        bad = c.post("/api/auth/login/", {"username": "cust", "password": "wrong"}, format="json")
        self.assertEqual(bad.status_code, 400)
        ok = c.post("/api/auth/login/", {"username": "cust", "password": "pass12345"}, format="json")
        self.assertEqual(ok.status_code, 200)
        c.credentials(HTTP_AUTHORIZATION=f"Token {ok.data['token']}")
        self.assertEqual(c.get("/api/auth/me/").data["username"], "cust")
        self.assertEqual(c.post("/api/auth/logout/").status_code, 204)
        self.assertEqual(c.get("/api/auth/me/").status_code, 401)

    def test_login_portal_rejects_wrong_role_before_issuing_token(self):
        c = APIClient()
        wrong_portal = c.post("/api/auth/login/", {
            "username": "cust", "password": "pass12345", "portal_role": "driver",
        }, format="json")
        self.assertEqual(wrong_portal.status_code, 403)
        self.assertFalse(wrong_portal.data.get("token"))

        right_portal = c.post("/api/auth/login/", {
            "username": "cust", "password": "pass12345", "portal_role": "customer",
        }, format="json")
        self.assertEqual(right_portal.status_code, 200)
        self.assertEqual(right_portal.data["user"]["role"], "customer")

    def test_unauthenticated_and_wrong_role_blocked(self):
        self.assertEqual(APIClient().get("/api/bookings/").status_code, 401)
        cust = self.client_for(self.customer)
        self.assertEqual(cust.get("/api/admin/stats/").status_code, 403)
        self.assertEqual(cust.get("/api/drivers/me/").status_code, 403)
        drv = self.client_for(self.d1.user)
        self.assertEqual(drv.post("/api/drivers/match/", {}, format="json").status_code, 403)
        self.assertEqual(drv.post("/api/ai/interpret/", {"message": "hi"}, format="json").status_code, 403)
