from rest_framework import serializers

from drivers.serializers import TripRequestSerializer

from .models import Booking, BookingMessage, UserNotification


class BookingCreateSerializer(TripRequestSerializer):
    driver_id = serializers.IntegerField()


class ReviewCreateSerializer(serializers.Serializer):
    rating = serializers.IntegerField(min_value=1, max_value=5)
    comment = serializers.CharField(max_length=500, required=False, allow_blank=True, default="")


class PaymentUpdateSerializer(serializers.Serializer):
    method = serializers.ChoiceField(choices=["cash", "pay_later"])
    paid = serializers.BooleanField()


class BookingMessageCreateSerializer(serializers.Serializer):
    body = serializers.CharField(max_length=1000, trim_whitespace=True)


class BookingMessageSerializer(serializers.ModelSerializer):
    sender = serializers.CharField(source="sender.username")
    sender_role = serializers.CharField(source="sender.role")
    is_mine = serializers.SerializerMethodField()

    class Meta:
        model = BookingMessage
        fields = ["id", "sender", "sender_role", "body", "created_at", "is_mine"]

    def get_is_mine(self, obj):
        request = self.context.get("request")
        return bool(request and request.user.is_authenticated and obj.sender_id == request.user.id)


class UserNotificationSerializer(serializers.ModelSerializer):
    booking_id = serializers.IntegerField(read_only=True)

    class Meta:
        model = UserNotification
        fields = ["id", "kind", "title", "body", "booking_id", "created_at", "read_at"]


class BookingSerializer(serializers.ModelSerializer):
    customer = serializers.CharField(source="customer.username")
    driver_name = serializers.CharField(source="driver.user.username")
    start_time = serializers.TimeField(format="%H:%M")
    end_time = serializers.TimeField(format="%H:%M")
    return_time = serializers.TimeField(format="%H:%M", allow_null=True)
    review = serializers.SerializerMethodField()
    payment = serializers.SerializerMethodField()
    timeline = serializers.SerializerMethodField()

    class Meta:
        model = Booking
        fields = [
            "id", "customer", "driver_id", "driver_name", "service_type", "vehicle_category",
            "pickup_location", "destination", "pickup_lat", "pickup_lng", "destination_lat", "destination_lng",
            "date", "start_time", "end_time", "return_time",
            "total_fare", "fare_breakdown", "status", "created_at", "review", "payment",
            "updated_at", "timeline",
        ]

    def get_review(self, obj):
        r = getattr(obj, "review", None)
        return {"rating": r.rating, "comment": r.comment} if r else None

    def get_payment(self, obj):
        p = getattr(obj, "payment", None)
        return {"amount": p.amount, "method": p.method, "status": p.status} if p else None

    def get_timeline(self, obj):
        events = sorted(obj.audit_events.all(), key=lambda event: (event.created_at, event.id))
        return [
            {"status": event.to_status, "action": event.action, "created_at": event.created_at}
            for event in events if event.to_status
        ]
