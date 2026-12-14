"""বুকিং তৈরি ও অবস্থা পরিবর্তন। সব কিছু transaction + row lock-এর ভেতরে, যাতে double booking না হয়।"""
from django.db import transaction
from django.db.models import Avg, Count, F
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied

from accounts.models import User
from config.exceptions import Conflict
from drivers.models import DriverProfile
from drivers.services import calculate_fare, driver_is_eligible, has_conflict

from .models import AuditEvent, Booking, Payment, Review, UserNotification


def notify_user(recipient, kind, title, body, booking=None):
    if recipient and recipient.is_active:
        return UserNotification.objects.create(
            recipient=recipient, kind=kind, title=title, body=body, booking=booking,
        )
    return None


def bookings_for(user):
    qs = Booking.objects.select_related("customer", "driver__user", "review", "payment").prefetch_related("audit_events")
    if user.role == User.Role.CUSTOMER:
        return qs.filter(customer=user)
    if user.role == User.Role.DRIVER:
        return qs.filter(driver__user=user)
    return qs  # admin


def booking_for_participant(booking_id, user):
    booking = Booking.objects.select_related("customer", "driver__user").filter(pk=booking_id).first()
    if booking is None:
        raise NotFound("বুকিং পাওয়া যায়নি।")
    is_customer = user.role == User.Role.CUSTOMER and booking.customer_id == user.id
    is_driver = user.role == User.Role.DRIVER and booking.driver.user_id == user.id
    if not (is_customer or is_driver):
        raise NotFound("বুকিং পাওয়া যায়নি।")
    return booking


@transaction.atomic
def create_booking(customer, data):
    """ড্রাইভারের row lock নিয়ে আবার eligibility + conflict দেখি — একই সময়ে দুটো request এলে একটাই পাবে।"""
    # A real write obtains SQLite's database write lock before eligibility reads.
    DriverProfile.objects.filter(pk=data["driver_id"]).update(booking_lock_version=F("booking_lock_version") + 1)
    try:
        driver = DriverProfile.objects.select_for_update().get(pk=data["driver_id"])
    except DriverProfile.DoesNotExist:
        raise NotFound("ড্রাইভার পাওয়া যায়নি।")
    ok, reason = driver_is_eligible(driver, data)
    if not ok:
        raise Conflict(reason)
    quote = calculate_fare(driver, data["service_type"], data["start_time"], data["end_time"])
    booking = Booking.objects.create(
        customer=customer, driver=driver, service_type=data["service_type"],
        vehicle_category=data["vehicle_category"], pickup_location=data["pickup_location"],
        destination=data["destination"], pickup_lat=data.get("pickup_lat"), pickup_lng=data.get("pickup_lng"),
        destination_lat=data.get("destination_lat"), destination_lng=data.get("destination_lng"),
        date=data["date"], start_time=data["start_time"],
        end_time=data["end_time"], return_time=data.get("return_time"),
        total_fare=quote["total"], fare_breakdown=quote["items"],
    )
    AuditEvent.objects.create(actor=customer, booking=booking, driver=driver, action="booking_created",
                              to_status=Booking.Status.REQUESTED)
    notify_user(driver.user, "new_booking", "নতুন booking অনুরোধ", f"{customer.username} আপনার কাছে একটি booking পাঠিয়েছেন।", booking)
    return booking


STATE_RULES = {
    # action: (allowed current statuses, new status, who)
    "accept": ({Booking.Status.REQUESTED}, Booking.Status.ACCEPTED, "driver"),
    "reject": ({Booking.Status.REQUESTED}, Booking.Status.REJECTED, "driver"),
    "complete": ({Booking.Status.ACCEPTED}, Booking.Status.COMPLETED, "driver"),
    "cancel": ({Booking.Status.REQUESTED, Booking.Status.ACCEPTED}, Booking.Status.CANCELLED, "customer_or_admin"),
}


def apply_action(booking_id, user, action):
    driver_id = Booking.objects.filter(pk=booking_id).values_list("driver_id", flat=True).first()
    if driver_id is None:
        raise NotFound("বুকিং পাওয়া যায়নি।")
    return _apply_action_locked(booking_id, driver_id, user, action)


@transaction.atomic
def _apply_action_locked(booking_id, driver_id, user, action):
    # Lock the driver first so concurrent accept/create flows serialize on SQLite too.
    DriverProfile.objects.filter(pk=driver_id).update(booking_lock_version=F("booking_lock_version") + 1)
    booking = Booking.objects.select_for_update().filter(pk=booking_id).first()
    if booking is None:
        raise NotFound("বুকিং পাওয়া যায়নি।")
    if booking.driver_id != driver_id:
        raise Conflict("বুকিংয়ের ড্রাইভার পরিবর্তিত হয়েছে; আবার চেষ্টা করুন।")
    driver = DriverProfile.objects.select_for_update().get(pk=booking.driver_id)

    allowed, new_status, who = STATE_RULES[action]
    is_owner_driver = user.role == User.Role.DRIVER and driver.user_id == user.id
    is_owner_customer = user.role == User.Role.CUSTOMER and booking.customer_id == user.id
    if who == "driver":
        if user.role == User.Role.DRIVER and not is_owner_driver:
            raise NotFound("বুকিং পাওয়া যায়নি।")
        if not is_owner_driver:
            raise PermissionDenied("শুধু নির্ধারিত ড্রাইভার এটি করতে পারবেন।")
    else:
        if user.role == User.Role.CUSTOMER and not is_owner_customer:
            raise NotFound("বুকিং পাওয়া যায়নি।")
        if not (is_owner_customer or user.role == User.Role.ADMIN):
            raise PermissionDenied("শুধু বুকিংয়ের কাস্টমার বা অ্যাডমিন বাতিল করতে পারবেন।")

    if booking.status not in allowed:
        raise Conflict(f"এই বুকিং এখন এই কাজ করা যাবে না (বর্তমান অবস্থা: {booking.status})।")

    if action == "accept":
        if driver.status != DriverProfile.Status.APPROVED:
            raise PermissionDenied("আপনার প্রোফাইল এখনও অনুমোদিত নয়।")
        if has_conflict(driver, booking.date, booking.start_time, booking.end_time,
                        exclude_booking_id=booking.pk, statuses=(Booking.Status.ACCEPTED,)):
            raise Conflict("সময়ের কনফ্লিক্ট: এই সময়ে আপনার আরেকটি বুকিং আছে।")

    old_status = booking.status
    booking.status = new_status
    booking.save(update_fields=["status", "updated_at"])
    AuditEvent.objects.create(actor=user, booking=booking, driver=driver, action=f"booking_{action}",
                              from_status=old_status, to_status=new_status)
    if action in ("accept", "reject", "complete"):
        titles = {"accept": "Booking গৃহীত হয়েছে", "reject": "Booking প্রত্যাখ্যাত হয়েছে", "complete": "Trip সম্পন্ন হয়েছে"}
        notify_user(booking.customer, f"booking_{action}", titles[action], f"আপনার booking-এর status: {new_status}।", booking)
    elif action == "cancel":
        if user.role == User.Role.CUSTOMER:
            notify_user(driver.user, "booking_cancelled", "Booking বাতিল হয়েছে", f"{booking.customer.username} booking বাতিল করেছেন।", booking)
        else:
            notify_user(booking.customer, "booking_cancelled", "Booking বাতিল হয়েছে", "Admin আপনার booking বাতিল করেছেন।", booking)
            notify_user(driver.user, "booking_cancelled", "Booking বাতিল হয়েছে", "Admin একটি booking বাতিল করেছেন।", booking)

    if action == "complete":
        Payment.objects.get_or_create(
            booking=booking,
            defaults={"amount": booking.total_fare, "method": Payment.Method.CASH,
                      "status": Payment.Status.PAID, "paid_at": timezone.now()},
        )
    return Booking.objects.select_related("customer", "driver__user", "review", "payment").get(pk=booking.pk)


@transaction.atomic
def update_payment(booking_id, user, method, paid):
    booking = Booking.objects.select_for_update().filter(pk=booking_id).first()
    if booking is None:
        raise NotFound("বুকিং পাওয়া যায়নি।")
    if booking.status != Booking.Status.COMPLETED:
        raise Conflict("সম্পন্ন booking-এর payment-ই আপডেট করা যাবে।")
    if user.role == User.Role.CUSTOMER and booking.customer_id != user.id:
        raise NotFound("বুকিং পাওয়া যায়নি।")
    if user.role == User.Role.DRIVER and booking.driver.user_id != user.id:
        raise NotFound("বুকিং পাওয়া যায়নি।")
    if user.role not in (User.Role.CUSTOMER, User.Role.DRIVER, User.Role.ADMIN):
        raise PermissionDenied("অনুমতি নেই।")
    payment, _ = Payment.objects.get_or_create(booking=booking, defaults={"amount": booking.total_fare})
    payment.method = method
    payment.status = Payment.Status.PAID if paid else Payment.Status.PENDING
    payment.paid_at = timezone.now() if paid else None
    payment.save(update_fields=["method", "status", "paid_at"])
    if user.role == User.Role.CUSTOMER:
        notify_user(booking.driver.user, "payment_updated", "Payment status বদলেছে", f"Payment এখন {payment.status}।", booking)
    elif user.role == User.Role.DRIVER:
        notify_user(booking.customer, "payment_updated", "Payment status বদলেছে", f"Payment এখন {payment.status}।", booking)
    AuditEvent.objects.create(actor=user, booking=booking, driver=booking.driver,
                              action="payment_updated", details={"method": method, "status": payment.status})
    return Booking.objects.select_related("customer", "driver__user", "review", "payment").get(pk=booking.pk)


@transaction.atomic
def add_review(booking_id, user, rating, comment):
    booking = Booking.objects.select_for_update().filter(pk=booking_id, customer=user).first()
    if booking is None:
        raise NotFound("বুকিং পাওয়া যায়নি।")
    if booking.status != Booking.Status.COMPLETED:
        raise Conflict("ট্রিপ সম্পন্ন হওয়ার পরেই রিভিউ দেওয়া যাবে।")
    if Review.objects.filter(booking=booking).exists():
        raise Conflict("এই বুকিংয়ে আপনি আগেই রিভিউ দিয়েছেন।")
    driver = DriverProfile.objects.select_for_update().get(pk=booking.driver_id)
    Review.objects.create(booking=booking, customer=user, driver=driver, rating=rating, comment=comment)
    notify_user(driver.user, "review_received", "নতুন review পেয়েছেন", f"{user.username} আপনাকে {rating}/5 rating দিয়েছেন।", booking)
    agg = Review.objects.filter(driver=driver).aggregate(avg=Avg("rating"), n=Count("id"))
    driver.rating = round(agg["avg"], 2)
    driver.rating_count = agg["n"]
    driver.save(update_fields=["rating", "rating_count"])
    return Booking.objects.select_related("customer", "driver__user", "review", "payment").get(pk=booking.pk)
