from datetime import datetime, timedelta

from django.utils import timezone
from rest_framework import serializers

from .models import DriverProfile, DriverServiceArea, DriverVehicle, VehicleCategory
from .places import canonical_place
from .routing import RouteError, estimate_route
from .services import resolve_end_time, to_minutes

TIME_INPUT = ["%H:%M", "%H:%M:%S"]


class OptionalTimeField(serializers.TimeField):
    """frontend থেকে '' এলেও null হিসেবে নেয়।"""

    def __init__(self, **kw):
        kw.setdefault("required", False)
        kw.setdefault("allow_null", True)
        kw.setdefault("format", "%H:%M")
        kw.setdefault("input_formats", TIME_INPUT)
        super().__init__(**kw)

    def to_internal_value(self, data):
        if data in ("", None):
            return None
        return super().to_internal_value(data)


class DriverCardSerializer(serializers.ModelSerializer):
    """কাস্টমারকে যা দেখানো যায় (license/status ছাড়া)।"""

    username = serializers.CharField(source="user.username")
    experience = serializers.IntegerField(source="experience_years")
    rating = serializers.SerializerMethodField()
    vehicles = serializers.SerializerMethodField()
    areas = serializers.SerializerMethodField()
    rates = serializers.SerializerMethodField()
    photo = serializers.SerializerMethodField()

    class Meta:
        model = DriverProfile
        fields = ["id", "username", "experience", "rating", "rating_count", "vehicles", "areas", "rates", "photo"]

    def get_photo(self, obj):
        # relative URL (যেমন /media/driver_photos/x.jpg) — frontend নিজের backend origin যোগ করে
        return obj.photo.url if obj.photo else obj.user.profile_image.url if obj.user.profile_image else None

    def get_rating(self, obj):
        return float(obj.rating)

    def get_vehicles(self, obj):
        return sorted(v.category for v in obj.vehicles.all())

    def get_areas(self, obj):
        return sorted(a.name for a in obj.areas.all())

    def get_rates(self, obj):
        return {"hourly": obj.hourly_rate, "one_way": obj.one_way_rate, "round_trip": obj.round_trip_rate}


class DriverDetailSerializer(DriverCardSerializer):
    """ড্রাইভার নিজে ও অ্যাডমিনের জন্য — license ও approval status সহ।"""

    license = serializers.CharField(source="license_number")
    license_document = serializers.SerializerMethodField()
    first_name = serializers.CharField(source="user.first_name", read_only=True)
    last_name = serializers.CharField(source="user.last_name", read_only=True)
    email = serializers.EmailField(source="user.email", read_only=True)
    phone = serializers.CharField(source="user.phone", read_only=True)
    account_created_at = serializers.DateTimeField(source="user.date_joined", read_only=True)

    class Meta(DriverCardSerializer.Meta):
        fields = DriverCardSerializer.Meta.fields + [
            "license", "status", "license_document", "first_name", "last_name", "email", "phone",
            "created_at", "account_created_at",
        ]

    def get_license_document(self, obj):
        return bool(obj.license_document)


class DriverProfileUpdateSerializer(serializers.Serializer):
    license = serializers.CharField(max_length=50, required=False, allow_blank=False)
    experience = serializers.IntegerField(min_value=0, max_value=60, required=False)
    areas = serializers.ListField(child=serializers.CharField(max_length=60), min_length=1, max_length=15, required=False)
    vehicles = serializers.ListField(child=serializers.ChoiceField(choices=VehicleCategory.values), min_length=1, required=False)
    hourly_rate = serializers.IntegerField(min_value=1, max_value=100000, required=False)
    one_way_rate = serializers.IntegerField(min_value=1, max_value=100000, required=False)
    round_trip_rate = serializers.IntegerField(min_value=1, max_value=100000, required=False)

    def update(self, driver, data):
        old_license = driver.license_number
        if "license" in data:
            driver.license_number = data["license"].strip()
        for src, dst in (("experience", "experience_years"), ("hourly_rate", "hourly_rate"),
                         ("one_way_rate", "one_way_rate"), ("round_trip_rate", "round_trip_rate")):
            if src in data:
                setattr(driver, dst, data[src])
        # rejected হলে নতুন তথ্য দিয়ে আবার আবেদন; approved অবস্থায় license বদলালে আবার যাচাই দরকার
        if driver.status == DriverProfile.Status.REJECTED or (
            driver.status == DriverProfile.Status.APPROVED and driver.license_number != old_license
        ):
            driver.status = DriverProfile.Status.PENDING
        driver.save()
        if "areas" in data:
            driver.areas.all().delete()
            names = {canonical_place(a) for a in data["areas"] if canonical_place(a)}
            DriverServiceArea.objects.bulk_create([DriverServiceArea(driver=driver, name=n) for n in names])
        if "vehicles" in data:
            driver.vehicles.all().delete()
            DriverVehicle.objects.bulk_create([DriverVehicle(driver=driver, category=c) for c in set(data["vehicles"])])
        return driver


class TripRequestSerializer(serializers.Serializer):
    """ড্রাইভার খোঁজা ও বুকিং — দুই জায়গাতেই একই validation।"""

    service_type = serializers.ChoiceField(choices=["hourly", "one_way", "round_trip"])
    vehicle_category = serializers.ChoiceField(choices=VehicleCategory.values)
    pickup_location = serializers.CharField(max_length=255)
    destination = serializers.CharField(max_length=255, required=False, allow_blank=True, default="")
    date = serializers.DateField()
    start_time = serializers.TimeField(format="%H:%M", input_formats=TIME_INPUT)
    end_time = OptionalTimeField()
    return_time = OptionalTimeField()
    pickup_lat = serializers.FloatField(required=False, write_only=True)
    pickup_lng = serializers.FloatField(required=False, write_only=True)
    destination_lat = serializers.FloatField(required=False, write_only=True)
    destination_lng = serializers.FloatField(required=False, write_only=True)

    def validate(self, attrs):
        attrs["pickup_location"] = canonical_place(attrs["pickup_location"])
        attrs["destination"] = canonical_place(attrs.get("destination")) or ""
        st = attrs["service_type"]
        if not attrs["pickup_location"]:
            raise serializers.ValidationError("Pickup লিখুন।")
        if st != "hourly" and not attrs["destination"]:
            raise serializers.ValidationError("Destination লিখুন।")
        if st == "hourly" and not attrs.get("end_time"):
            raise serializers.ValidationError("ঘণ্টাভিত্তিক সার্ভিসে শেষের সময় দিতে হবে।")
        if st == "round_trip" and not attrs.get("return_time"):
            raise serializers.ValidationError({"return_time": "রাউন্ড ট্রিপে ফেরার যাত্রা শুরুর সময় দিতে হবে।"})

        points = []
        for prefix in ("pickup", "destination"):
            lat, lng = attrs.get(f"{prefix}_lat"), attrs.get(f"{prefix}_lng")
            if (lat is None) != (lng is None):
                raise serializers.ValidationError({f"{prefix}_lat": "স্থানাঙ্ক জোড়ায় দিতে হবে।"})
            point = (lat, lng) if lat is not None else None
            if point and not (20.5 <= lat <= 26.7 and 88.0 <= lng <= 92.8):
                raise serializers.ValidationError({f"{prefix}_lat": "শুধু বাংলাদেশের অবস্থান ব্যবহার করা যাবে।"})
            points.append(point)

        now = timezone.localtime()
        if attrs["date"] < now.date():
            raise serializers.ValidationError("অতীতের তারিখে বুকিং করা যাবে না।")
        if attrs["date"] == now.date() and to_minutes(attrs["start_time"]) <= now.hour * 60 + now.minute:
            raise serializers.ValidationError("অতীতের সময়ে বুকিং করা যাবে না।")

        if st == "round_trip":
            try:
                route = estimate_route(attrs["pickup_location"], attrs["destination"], *points)
            except RouteError as exc:
                raise serializers.ValidationError({"destination": "দূরত্ব হিসাব করা যাচ্ছে না। ম্যাপ থেকে pickup ও destination নির্বাচন করুন।"}) from exc
            travel_minutes = max(1, route["duration_min"])
            outbound_arrival = datetime.combine(attrs["date"], attrs["start_time"]) + timedelta(minutes=travel_minutes)
            return_departure = datetime.combine(attrs["date"], attrs["return_time"])
            if return_departure < outbound_arrival:
                raise serializers.ValidationError({"return_time": f"যাওয়ার আনুমানিক সময় {travel_minutes} মিনিট; ফেরার সময় তার পরে দিন।"})
            final_arrival = return_departure + timedelta(minutes=travel_minutes)
            if final_arrival.date() != attrs["date"]:
                raise serializers.ValidationError({"return_time": "ফেরার সময় এমন দিন যাতে আনুমানিক যাত্রা একই দিনের মধ্যে শেষ হয়।"})
            attrs["end_time"] = final_arrival.time().replace(second=0, microsecond=0)

        end = resolve_end_time(st, attrs["start_time"], attrs.get("end_time"), attrs.get("return_time"))
        if to_minutes(end) <= to_minutes(attrs["start_time"]):
            raise serializers.ValidationError("শেষের/ফেরার সময় শুরুর সময়ের পরে হতে হবে।")
        if st == "round_trip" and not (to_minutes(attrs["start_time"]) < to_minutes(attrs["return_time"]) < to_minutes(end)):
            raise serializers.ValidationError({"return_time": "ফেরার যাত্রা শুরুর সময়টি প্রথম যাত্রা ও final drop-off-এর মাঝখানে হতে হবে।"})
        attrs["end_time"] = end
        if st != "round_trip":
            attrs["return_time"] = None
        return attrs


class MatchRequestSerializer(TripRequestSerializer):
    preferences = serializers.ListField(
        child=serializers.ChoiceField(choices=["cheap", "experienced", "high_rating"]),
        required=False, default=list, max_length=3,
    )


class AvailabilityRowSerializer(serializers.Serializer):
    driver_id = serializers.IntegerField()
    date = serializers.DateField()
    start_time = serializers.TimeField(input_formats=TIME_INPUT)
    end_time = serializers.TimeField(input_formats=TIME_INPUT)
    is_available = serializers.BooleanField(default=True)

    def validate(self, attrs):
        if attrs["start_time"] >= attrs["end_time"]:
            raise serializers.ValidationError("start_time অবশ্যই end_time-এর আগে হতে হবে")
        if attrs["date"] < timezone.localdate():
            raise serializers.ValidationError({"date": "অতীতের তারিখে availability দেওয়া যাবে না"})
        return attrs
