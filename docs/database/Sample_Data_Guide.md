# DriveMate Sample Data Guide (Development & Testing Only)

This guide describes safe, fictional dummy data for initializing a local or staging DriveMate database. **Do not use real customer details, phone numbers, addresses, or production database dumps.**

---

## 1. Existing Demo Seed Command

The backend provides a management command at `backend/drivers/management/commands/seed_demo.py` that populates sample users, driver profiles, service areas, and vehicle categories idempotently.

> **Important Code Note:** In the original `backend/drivers/management/commands/seed_demo.py`, line 8 contains a stray token (`ei je`). Remove that line before running `python manage.py seed_demo`.

### Placeholder Accounts Created by `seed_demo`
All demo accounts use the development-only placeholder password `1234` and synthetic `@example.com` emails:

| Username | Role | Driver Status | Purpose |
|---|---|---|---|
| `customer_demo` / `customer1` | `customer` | — | Testing trip booking, chat, payment, and reviews |
| `admin_demo` / `admin` | `admin` | — | Testing driver approval, CSV availability import, and audit logs (`is_staff=True`, `is_superuser=True`) |
| `driver_demo_1` | `driver` | `approved` | Approved driver (`sedan`, `suv`) |
| `driver_demo_2` | `driver` | `approved` | Approved driver (`sedan`, `microbus`) |
| `driver_demo_3` | `driver` | `pending` | Pending driver application for admin approval testing |

---

## 2. Safe Dummy Data via Django Shell (`python manage.py shell`)

You can seed a clean PostgreSQL or SQLite test database safely using the Django ORM without touching any real user records:

```python
from datetime import date, time
from accounts.models import User
from drivers.models import AvailabilitySlot, DriverProfile, DriverServiceArea, DriverVehicle
from bookings.models import Booking, BookingMessage, Payment, Review, UserNotification

# 1. Create dummy users (signals auto-create CustomerProfile / DriverProfile)
customer, _ = User.objects.get_or_create(
    username="demo_customer",
    defaults={
        "role": User.Role.CUSTOMER,
        "email": "demo_customer@example.com",
        "first_name": "Demo",
        "last_name": "Customer",
        "phone": "01000000001",
    },
)
customer.set_password("DemoPass123!")
customer.save()

driver_user, _ = User.objects.get_or_create(
    username="demo_driver",
    defaults={
        "role": User.Role.DRIVER,
        "email": "demo_driver@example.com",
        "first_name": "Demo",
        "last_name": "Driver",
        "phone": "01000000002",
    },
)
driver_user.set_password("DemoPass123!")
driver_user.save()

# 2. Configure DriverProfile, vehicles, areas, and availability
profile = driver_user.driver_profile
profile.license_number = "DEMO-LIC-0001"
profile.experience_years = 5
profile.hourly_rate = 350
profile.one_way_rate = 900
profile.round_trip_rate = 1600
profile.status = DriverProfile.Status.APPROVED
profile.save()

DriverVehicle.objects.get_or_create(driver=profile, category="sedan")
DriverServiceArea.objects.get_or_create(driver=profile, name="Dhanmondi")
DriverServiceArea.objects.get_or_create(driver=profile, name="Savar")

AvailabilitySlot.objects.get_or_create(
    driver=profile,
    date=date(2026, 12, 15),
    start_time=time(9, 0),
    end_time=time(18, 0),
    defaults={"is_available": True},
)

# 3. Create a sample completed booking, payment, and review
booking = Booking.objects.create(
    customer=customer,
    driver=profile,
    service_type=Booking.Service.ONE_WAY,
    vehicle_category="sedan",
    pickup_location="Sample Pickup Point A",
    destination="Sample Destination Point B",
    date=date(2026, 12, 15),
    start_time=time(10, 0),
    end_time=time(12, 0),
    total_fare=900,
    fare_breakdown=[{"label": "One-way base fare", "value": 900}],
    status=Booking.Status.COMPLETED,
)

Payment.objects.get_or_create(
    booking=booking,
    defaults={"amount": 900, "method": Payment.Method.CASH, "status": Payment.Status.PAID},
)

Review.objects.get_or_create(
    booking=booking,
    defaults={"customer": customer, "driver": profile, "rating": 5, "comment": "Sample test review."},
)

BookingMessage.objects.create(
    booking=booking,
    sender=customer,
    body="Sample test message from customer.",
)

UserNotification.objects.create(
    recipient=driver_user,
    booking=booking,
    kind="new_booking",
    title="Sample notification",
    body="Sample booking notification for development testing.",
)
```

---

## 3. Sample Availability CSV (Admin Import)

The admin dashboard accepts CSV imports (`driver_id,date,start_time,end_time,is_available`) for `drivers_availabilityslot`:

```csv
driver_id,date,start_time,end_time,is_available
1,2026-12-15,09:00,13:00,true
1,2026-12-15,14:00,18:00,false
```
