from django.core.management.base import BaseCommand

from accounts.models import User
from drivers.models import DriverProfile, DriverServiceArea, DriverVehicle, VehicleCategory
from drivers.places import PLACES

PASSWORD = "1234"  # শুধু ডেভেলপমেন্ট/ডেমোর জন্য
ei je
DRIVERS = [
    ("rahim", 8, 4.8, ["Savar", "Dhanmondi", "Mirpur", "DIU", "Uttara"], ["sedan", "suv"], (350, 900, 1600), "DH-123456", "approved"),
    ("karim", 4, 4.5, ["Savar", "DIU", "Gulshan", "Airport"], ["sedan", "microbus"], (280, 750, 1350), "DH-223344", "approved"),
    ("selim", 11, 4.9, ["Dhanmondi", "Mirpur", "Airport", "Gulshan", "Savar"], ["suv", "sedan", "pickup"], (450, 1200, 2100), "DH-556677", "approved"),
    ("jamal", 3, 0, ["Mirpur", "Uttara"], ["sedan"], (250, 650, 1200), "DH-778899", "pending"),
    ("nasir", 6, 0, ["Savar", "Dhanmondi"], ["microbus", "pickup"], (400, 1000, 1800), "DH-990011", "pending"),
    # Demo-only nationwide profile to exercise matching across all known places and vehicle types.
    ("Heema", 7, 4.8, "ALL", "ALL", (400, 1000, 1800), "DM-HEEMA-0001", "approved"),
    ("Israt", 5, 4.7, "ALL", "ALL", (400, 1000, 1800), "DM-ISRAT-0001", "approved"),
]


class Command(BaseCommand):
    help = "ডেমো ডেটা তৈরি করে (customer1, admin, ৭জন ড্রাইভার; password: 1234)। বারবার চালালেও সমস্যা নেই।"

    def handle(self, *args, **opts):
        def make_user(username, role, **extra):
            u, _ = User.objects.get_or_create(username=username, defaults={"role": role, "email": f"{username}@example.com", **extra})
            u.role = role
            for k, v in extra.items():
                setattr(u, k, v)
            u.set_password(PASSWORD)
            u.save()
            return u

        make_user("customer1", "customer")
        make_user("admin", "admin", is_staff=True, is_superuser=True)

        for name, exp, rating, areas, vehicles, (h, o, r), lic, st in DRIVERS:
            u = make_user(name, "driver")
            d, _ = DriverProfile.objects.get_or_create(user=u)
            d.experience_years, d.rating, d.rating_count = exp, rating, (5 if rating else 0)
            d.hourly_rate, d.one_way_rate, d.round_trip_rate = h, o, r
            d.license_number, d.status = lic, st
            d.save()
            d.areas.all().delete()
            d.vehicles.all().delete()
            area_names = [place for place, _ in PLACES] if areas == "ALL" else areas
            vehicle_categories = VehicleCategory.values if vehicles == "ALL" else vehicles
            DriverServiceArea.objects.bulk_create([DriverServiceArea(driver=d, name=a) for a in area_names])
            DriverVehicle.objects.bulk_create([DriverVehicle(driver=d, category=v) for v in vehicle_categories])

        self.stdout.write(self.style.SUCCESS("Demo data ready. Login: customer1 / rahim / Heema / Israt / admin  (password: 1234)"))
