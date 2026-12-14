from django.conf import settings
from django.db import models
from django.db.models import F, Q
from .storage import PrivateFileSystemStorage


class VehicleCategory(models.TextChoices):
    SEDAN = "sedan", "Sedan"
    SUV = "suv", "SUV"
    MICROBUS = "microbus", "Microbus"
    PICKUP = "pickup", "Pickup"


class DriverProfile(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        APPROVED = "approved", "Approved"
        REJECTED = "rejected", "Rejected"

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="driver_profile")
    license_number = models.CharField(max_length=50, blank=True)
    experience_years = models.PositiveSmallIntegerField(default=0)
    rating = models.DecimalField(max_digits=3, decimal_places=2, default=0)
    rating_count = models.PositiveIntegerField(default=0)
    # ভাড়া (টাকা) — fare calculation সিস্টেম করে, AI নয়
    hourly_rate = models.PositiveIntegerField(default=300)
    one_way_rate = models.PositiveIntegerField(default=800)
    round_trip_rate = models.PositiveIntegerField(default=1400)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True)
    # ড্রাইভারের প্রোফাইল ছবি (ঐচ্ছিক) — media/driver_photos/ এ সংরক্ষিত হয়
    photo = models.ImageField(upload_to="driver_photos/", blank=True, null=True)
    license_document = models.FileField(upload_to="license_documents/", storage=PrivateFileSystemStorage(), blank=True, null=True)
    booking_lock_version = models.PositiveBigIntegerField(default=0, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"Driver({self.user.username}, {self.status})"


class DriverVehicle(models.Model):
    driver = models.ForeignKey(DriverProfile, on_delete=models.CASCADE, related_name="vehicles")
    category = models.CharField(max_length=10, choices=VehicleCategory.choices)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["driver", "category"], name="uniq_driver_vehicle")]

    def __str__(self):
        return f"{self.driver_id}:{self.category}"


class DriverServiceArea(models.Model):
    driver = models.ForeignKey(DriverProfile, on_delete=models.CASCADE, related_name="areas")
    name = models.CharField(max_length=60)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["driver", "name"], name="uniq_driver_area")]

    def __str__(self):
        return f"{self.driver_id}:{self.name}"


class AvailabilitySlot(models.Model):
    """CSV import থেকে আসা availability। কোনো তারিখে কোনো row না থাকলে ড্রাইভার default-ভাবে available ধরা হয়।"""

    driver = models.ForeignKey(DriverProfile, on_delete=models.CASCADE, related_name="availability_slots")
    date = models.DateField(db_index=True)
    start_time = models.TimeField()
    end_time = models.TimeField()
    is_available = models.BooleanField(default=True)

    class Meta:
        constraints = [models.CheckConstraint(condition=Q(start_time__lt=F("end_time")), name="slot_start_before_end")]
        indexes = [models.Index(fields=["driver", "date"])]

    def __str__(self):
        return f"{self.driver_id} {self.date} {self.start_time}-{self.end_time} ({'free' if self.is_available else 'busy'})"
