from datetime import timedelta

from django.core.cache import cache
from django.utils import timezone
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient, APITestCase

from accounts.models import User
from drivers.models import DriverProfile, DriverServiceArea, DriverVehicle


def tomorrow():
    return (timezone.localdate() + timedelta(days=1)).isoformat()


class BaseAPITest(APITestCase):
    def setUp(self):
        cache.clear()  # throttle counter রিসেট
        self.customer = self.make_user("cust", "customer")
        self.customer2 = self.make_user("cust2", "customer")
        self.admin = self.make_user("boss", "admin", is_staff=True, is_superuser=True)
        self.d1 = self.make_driver("rahim", ["Savar", "DIU"], ["sedan", "suv"], status="approved", rating=4.8, exp=8, rates=(350, 900, 1600))
        self.d2 = self.make_driver("karim", ["DIU", "Savar"], ["sedan"], status="approved", rating=4.5, exp=4, rates=(280, 750, 1350))
        self.d_pending = self.make_driver("jamal", ["Savar"], ["sedan"], status="pending")

    def make_user(self, name, role, **extra):
        u = User.objects.create(username=name, role=role, email=f"{name}@x.com", **extra)
        u.set_password("pass12345")
        u.save()
        return u

    def make_driver(self, name, areas, vehicles, status="approved", rating=0, exp=1, rates=(300, 800, 1400)):
        u = self.make_user(name, "driver")
        d = DriverProfile.objects.get(user=u)  # signal দিয়ে তৈরি
        d.status, d.rating, d.experience_years = status, rating, exp
        d.hourly_rate, d.one_way_rate, d.round_trip_rate = rates
        d.license_number = f"LIC-{name}"
        d.save()
        DriverServiceArea.objects.bulk_create([DriverServiceArea(driver=d, name=a) for a in areas])
        DriverVehicle.objects.bulk_create([DriverVehicle(driver=d, category=v) for v in vehicles])
        return d

    def client_for(self, user):
        c = APIClient()
        token, _ = Token.objects.get_or_create(user=user)
        c.credentials(HTTP_AUTHORIZATION=f"Token {token.key}")
        return c

    def trip(self, **over):
        base = {"service_type": "one_way", "vehicle_category": "sedan", "pickup_location": "DIU",
                "destination": "Savar", "date": tomorrow(), "start_time": "15:00"}
        base.update(over)
        return base
