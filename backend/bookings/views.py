from django.utils import timezone
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole, IsCustomer
from drivers.models import DriverProfile

from . import services
from .models import AuditEvent, Booking, BookingMessage, UserNotification
from .revenue import summarize_fares
from .serializers import (
    BookingCreateSerializer, BookingMessageCreateSerializer, BookingMessageSerializer,
    BookingSerializer, PaymentUpdateSerializer, ReviewCreateSerializer, UserNotificationSerializer,
)


class BookingListCreateView(APIView):
    def get_permissions(self):
        return [IsCustomer()] if self.request.method == "POST" else super().get_permissions()

    def get(self, request):
        qs = services.bookings_for(request.user)
        st = request.query_params.get("status")
        if st in Booking.Status.values:
            qs = qs.filter(status=st)
        return Response(BookingSerializer(qs, many=True).data)

    def post(self, request):
        s = BookingCreateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        booking = services.create_booking(request.user, s.validated_data)
        booking = services.bookings_for(request.user).get(pk=booking.pk)
        return Response(BookingSerializer(booking).data, status=status.HTTP_201_CREATED)


class BookingActionView(APIView):
    """accept / reject / complete / cancel — as_view(action='accept') এভাবে বাঁধা।"""

    action = None

    def post(self, request, pk):
        booking = services.apply_action(pk, request.user, self.action)
        return Response(BookingSerializer(booking).data)


class BookingReviewView(APIView):
    permission_classes = [IsCustomer]

    def post(self, request, pk):
        s = ReviewCreateSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        booking = services.add_review(pk, request.user, s.validated_data["rating"], s.validated_data["comment"])
        return Response(BookingSerializer(booking).data, status=status.HTTP_201_CREATED)


class BookingPaymentView(APIView):
    def post(self, request, pk):
        serializer = PaymentUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        booking = services.update_payment(pk, request.user, **serializer.validated_data)
        return Response(BookingSerializer(booking).data)


class BookingChatView(APIView):
    """Participant-only booking chat. GET supports after_id polling for new messages."""

    def get(self, request, pk):
        booking = services.booking_for_participant(pk, request.user)
        try:
            after_id = max(0, int(request.query_params.get("after_id", "0")))
        except (TypeError, ValueError):
            return Response({"message": "after_id সঠিক সংখ্যা হতে হবে"}, status=status.HTTP_400_BAD_REQUEST)
        messages = booking.messages.select_related("sender").filter(pk__gt=after_id).order_by("id")[:100]
        return Response({"messages": BookingMessageSerializer(messages, many=True, context={"request": request}).data})

    def post(self, request, pk):
        booking = services.booking_for_participant(pk, request.user)
        serializer = BookingMessageCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        message = BookingMessage.objects.create(booking=booking, sender=request.user, **serializer.validated_data)
        recipient = booking.driver.user if booking.customer_id == request.user.id else booking.customer
        services.notify_user(
            recipient,
            "chat_message",
            "নতুন chat message",
            f"{request.user.username}: {message.body[:240]}",
            booking,
        )
        return Response(
            BookingMessageSerializer(message, context={"request": request}).data,
            status=status.HTTP_201_CREATED,
        )


class NotificationListView(APIView):
    def get(self, request):
        notifications = UserNotification.objects.filter(recipient=request.user)[:50]
        unread = UserNotification.objects.filter(recipient=request.user, read_at__isnull=True).count()
        return Response({
            "unread_count": unread,
            "notifications": UserNotificationSerializer(notifications, many=True).data,
        })


class NotificationReadView(APIView):
    def post(self, request, pk):
        notification = UserNotification.objects.filter(recipient=request.user, pk=pk).first()
        if notification is None:
            return Response({"message": "Notification পাওয়া যায়নি"}, status=status.HTTP_404_NOT_FOUND)
        if notification.read_at is None:
            notification.read_at = timezone.now()
            notification.save(update_fields=["read_at"])
        return Response(UserNotificationSerializer(notification).data)


class NotificationReadAllView(APIView):
    def post(self, request):
        UserNotification.objects.filter(recipient=request.user, read_at__isnull=True).update(read_at=timezone.now())
        return Response({"message": "সব notification পড়া হয়েছে"})


class AdminStatsView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        completed_fares = Booking.objects.filter(status=Booking.Status.COMPLETED).values_list("total_fare", flat=True)
        finance = summarize_fares(completed_fares)
        return Response({
            "approved_drivers": DriverProfile.objects.filter(status=DriverProfile.Status.APPROVED).count(),
            "pending_drivers": DriverProfile.objects.filter(status=DriverProfile.Status.PENDING).count(),
            "total_bookings": Booking.objects.count(),
            **finance,
        })


class AdminAuditView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        events = AuditEvent.objects.select_related("actor", "booking", "driver__user")[:200]
        return Response([{
            "id": e.id, "action": e.action, "actor": e.actor.username if e.actor else "—",
            "booking_id": e.booking_id, "driver": e.driver.user.username if e.driver else "—",
            "from_status": e.from_status, "to_status": e.to_status,
            "details": e.details, "created_at": e.created_at,
        } for e in events])
