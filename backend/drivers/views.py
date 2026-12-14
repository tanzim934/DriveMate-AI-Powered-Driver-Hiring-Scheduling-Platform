import csv
import io

from django.db import transaction
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsAdminRole, IsCustomer, IsDriver
from bookings.models import AuditEvent, Booking
from bookings.revenue import summarize_fares
from bookings.services import notify_user
from ai_assistant.recommendations import rank_candidates

from .models import AvailabilitySlot, DriverProfile
from .serializers import (
    AvailabilityRowSerializer,
    DriverCardSerializer,
    DriverDetailSerializer,
    DriverProfileUpdateSerializer,
    MatchRequestSerializer,
)
from .services import find_drivers

MAX_CSV_BYTES = 1_000_000
BOOL_TRUE = {"true", "1", "yes", "y", "available"}
BOOL_FALSE = {"false", "0", "no", "n", "unavailable"}


def _with_relations(qs):
    return qs.select_related("user").prefetch_related("vehicles", "areas")


class DriverMeView(APIView):
    permission_classes = [IsDriver]

    def _profile(self, request):
        profile, _ = DriverProfile.objects.get_or_create(user=request.user)
        return _with_relations(DriverProfile.objects.filter(pk=profile.pk)).get()

    def get(self, request):
        return Response(DriverDetailSerializer(self._profile(request)).data)

    def patch(self, request):
        profile = self._profile(request)
        s = DriverProfileUpdateSerializer(data=request.data, partial=True)
        s.is_valid(raise_exception=True)
        with transaction.atomic():
            s.update(profile, s.validated_data)
        return Response(DriverDetailSerializer(self._profile(request)).data)


class DriverEarningsView(APIView):
    permission_classes = [IsDriver]

    def get(self, request):
        fares = Booking.objects.filter(
            driver__user=request.user, status=Booking.Status.COMPLETED,
        ).values_list("total_fare", flat=True)
        return Response(summarize_fares(fares))


class DriverMatchView(APIView):
    """Phase 4: approved → vehicle/area → availability → conflict → ranking + fare।"""

    permission_classes = [IsCustomer]

    def post(self, request):
        s = MatchRequestSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        params = s.validated_data
        matches = rank_candidates(find_drivers(params, params["preferences"]), params["preferences"])
        drivers = []
        for d, quote, reason in matches:
            row = DriverCardSerializer(d).data
            row.update({"quote": quote, "reason": reason})
            drivers.append(row)
        return Response({
            "count": len(drivers),
            "end_time": params["end_time"].strftime("%H:%M"),
            "pickup_location": params["pickup_location"],
            "destination": params["destination"],
            "drivers": drivers,
        })


class DriverAvailabilityView(APIView):
    permission_classes = [IsDriver]

    def get(self, request, pk=None):
        profile, _ = DriverProfile.objects.get_or_create(user=request.user)
        slots = AvailabilitySlot.objects.filter(driver=profile).order_by("date", "start_time")
        return Response([{
            "id": slot.id, "date": slot.date, "start_time": slot.start_time.strftime("%H:%M"),
            "end_time": slot.end_time.strftime("%H:%M"), "is_available": slot.is_available,
        } for slot in slots])

    def post(self, request, pk=None):
        serializer = AvailabilityRowSerializer(data={**request.data, "driver_id": request.user.driver_profile.id})
        serializer.is_valid(raise_exception=True)
        values = serializer.validated_data
        profile = request.user.driver_profile
        duplicate = AvailabilitySlot.objects.filter(driver=profile, date=values["date"],
            start_time=values["start_time"], end_time=values["end_time"], is_available=values["is_available"]).exists()
        if duplicate:
            return Response({"message": "এই availability slot আগেই যোগ করা হয়েছে"}, status=status.HTTP_409_CONFLICT)
        slot = AvailabilitySlot.objects.create(driver=profile, **{k: v for k, v in values.items() if k != "driver_id"})
        return Response({"id": slot.id, "date": slot.date, "start_time": slot.start_time.strftime("%H:%M"),
            "end_time": slot.end_time.strftime("%H:%M"), "is_available": slot.is_available}, status=status.HTTP_201_CREATED)

    def delete(self, request, pk):
        profile, _ = DriverProfile.objects.get_or_create(user=request.user)
        deleted, _ = AvailabilitySlot.objects.filter(pk=pk, driver=profile).delete()
        if not deleted:
            return Response({"message": "Availability slot পাওয়া যায়নি"}, status=status.HTTP_404_NOT_FOUND)
        return Response(status=status.HTTP_204_NO_CONTENT)


class DriverCalendarPreviewView(APIView):
    """Customer-facing, privacy-safe free windows for one approved driver on one date."""

    permission_classes = [IsCustomer]

    def get(self, request, pk):
        try:
            target_date = serializers.DateField().run_validation(request.query_params.get("date"))
        except Exception as exc:
            return Response({"message": "সঠিক YYYY-MM-DD তারিখ দিন"}, status=status.HTTP_400_BAD_REQUEST)
        if target_date < timezone.localdate():
            return Response({"message": "অতীতের তারিখ দেখা যাবে না"}, status=status.HTTP_400_BAD_REQUEST)
        driver = DriverProfile.objects.select_related("user").filter(
            pk=pk, status=DriverProfile.Status.APPROVED,
        ).first()
        if driver is None:
            return Response({"message": "ড্রাইভার পাওয়া যায়নি"}, status=status.HTTP_404_NOT_FOUND)

        slots = list(AvailabilitySlot.objects.filter(driver=driver, date=target_date))
        available = [(0, 1439)] if not any(slot.is_available for slot in slots) else [
            (slot.start_time.hour * 60 + slot.start_time.minute, slot.end_time.hour * 60 + slot.end_time.minute)
            for slot in slots if slot.is_available
        ]
        blocked = [
            (slot.start_time.hour * 60 + slot.start_time.minute, slot.end_time.hour * 60 + slot.end_time.minute)
            for slot in slots if not slot.is_available
        ]
        for booking in Booking.objects.filter(
            driver=driver, date=target_date,
            status__in=(Booking.Status.REQUESTED, Booking.Status.ACCEPTED),
        ).only("start_time", "end_time"):
            blocked.append((booking.start_time.hour * 60 + booking.start_time.minute,
                            booking.end_time.hour * 60 + booking.end_time.minute))

        blocked.sort()
        merged_blocked = []
        for start, end in blocked:
            if merged_blocked and start <= merged_blocked[-1][1]:
                merged_blocked[-1] = (merged_blocked[-1][0], max(merged_blocked[-1][1], end))
            else:
                merged_blocked.append((start, end))

        windows = []
        for start, end in sorted(available):
            cursor = start
            for busy_start, busy_end in merged_blocked:
                if busy_end <= cursor or busy_start >= end:
                    continue
                if busy_start > cursor:
                    windows.append((cursor, min(busy_start, end)))
                cursor = max(cursor, busy_end)
                if cursor >= end:
                    break
            if cursor < end:
                windows.append((cursor, end))

        def hhmm(minutes):
            minutes = min(minutes, 1439)
            return f"{minutes // 60:02d}:{minutes % 60:02d}"

        return Response({
            "driver_id": driver.id,
            "driver_name": driver.user.username,
            "date": target_date,
            "windows": [{"start_time": hhmm(start), "end_time": hhmm(end)} for start, end in windows if end > start],
        })


class AdminDriverListView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request):
        qs = _with_relations(DriverProfile.objects.all()).order_by("id")
        st = request.query_params.get("status")
        if st in DriverProfile.Status.values:
            qs = qs.filter(status=st)
        return Response(DriverDetailSerializer(qs, many=True).data)


class AdminDriverProfileView(APIView):
    permission_classes = [IsAdminRole]

    def get(self, request, pk):
        try:
            driver = _with_relations(
                DriverProfile.objects.filter(pk=pk).prefetch_related("availability_slots")
            ).get()
        except DriverProfile.DoesNotExist:
            return Response({"message": "ড্রাইভার পাওয়া যায়নি"}, status=status.HTTP_404_NOT_FOUND)

        bookings = Booking.objects.filter(driver=driver)
        data = DriverDetailSerializer(driver).data
        data["availability_slots"] = [{
            "id": slot.id,
            "date": slot.date,
            "start_time": slot.start_time.strftime("%H:%M"),
            "end_time": slot.end_time.strftime("%H:%M"),
            "is_available": slot.is_available,
        } for slot in driver.availability_slots.all()]
        data["booking_summary"] = {
            "total": bookings.count(),
            "completed": bookings.filter(status=Booking.Status.COMPLETED).count(),
            "active": bookings.filter(status__in=(Booking.Status.REQUESTED, Booking.Status.ACCEPTED)).count(),
        }
        return Response(data)


class AdminDriverDecisionView(APIView):
    permission_classes = [IsAdminRole]

    def post(self, request, pk):
        new_status = request.data.get("status")
        if new_status not in (DriverProfile.Status.APPROVED, DriverProfile.Status.REJECTED):
            return Response({"message": "status অবশ্যই approved বা rejected হতে হবে"}, status=status.HTTP_400_BAD_REQUEST)
        try:
            driver = _with_relations(DriverProfile.objects.filter(pk=pk)).get()
        except DriverProfile.DoesNotExist:
            return Response({"message": "ড্রাইভার পাওয়া যায়নি"}, status=status.HTTP_404_NOT_FOUND)
        if new_status == DriverProfile.Status.APPROVED and not driver.license_document:
            return Response({"message": "অনুমোদনের আগে licence document জমা দিতে হবে"}, status=status.HTTP_400_BAD_REQUEST)
        old_status = driver.status
        driver.status = new_status
        driver.save(update_fields=["status"])
        AuditEvent.objects.create(actor=request.user, driver=driver, action="driver_approval",
                                  from_status=old_status, to_status=new_status)
        notify_user(
            driver.user, f"driver_{new_status}",
            "Driver profile অনুমোদিত" if new_status == DriverProfile.Status.APPROVED else "Driver আবেদন প্রত্যাখ্যাত",
            "এখন থেকে booking request নিতে পারবেন।" if new_status == DriverProfile.Status.APPROVED
            else "আপনার profile তথ্য দেখে আবার আবেদন করতে পারেন।",
        )
        return Response(DriverDetailSerializer(driver).data)


class AvailabilityImportView(APIView):
    """Admin CSV import: driver_id,date,start_time,end_time[,is_available]"""

    permission_classes = [IsAdminRole]
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    REQUIRED = ["driver_id", "date", "start_time", "end_time"]

    def post(self, request):
        f = request.FILES.get("file")
        if not f:
            return Response({"message": "CSV ফাইল দিন (field নাম: file)"}, status=status.HTTP_400_BAD_REQUEST)
        if not f.name.lower().endswith(".csv"):
            return Response({"message": "শুধু .csv ফাইল চলবে"}, status=status.HTTP_400_BAD_REQUEST)
        if f.size > MAX_CSV_BYTES:
            return Response({"message": "ফাইল ১ MB-এর বেশি হতে পারবে না"}, status=status.HTTP_400_BAD_REQUEST)
        try:
            text = f.read().decode("utf-8-sig")
        except UnicodeDecodeError:
            return Response({"message": "ফাইল UTF-8 এনকোডিংয়ে হতে হবে"}, status=status.HTTP_400_BAD_REQUEST)

        reader = csv.DictReader(io.StringIO(text))
        header = [h.strip() for h in (reader.fieldnames or [])]
        missing = [c for c in self.REQUIRED if c not in header]
        if missing:
            return Response({"message": "CSV-তে এই কলামগুলো থাকতে হবে: " + ", ".join(self.REQUIRED), "created": 0, "errors": []},
                            status=status.HTTP_400_BAD_REQUEST)

        valid_ids = set(DriverProfile.objects.values_list("id", flat=True))
        existing = set(AvailabilitySlot.objects.values_list("driver_id", "date", "start_time", "end_time", "is_available"))
        seen = set(existing)
        to_create, errors = [], []
        for i, raw in enumerate(reader, start=2):
            row = {(k or "").strip(): (v or "").strip() for k, v in raw.items()}
            flag = row.get("is_available", "true").lower() or "true"
            if flag not in BOOL_TRUE | BOOL_FALSE:
                errors.append(f"Row {i}: is_available-এ true/false দিন")
                continue
            row["is_available"] = flag in BOOL_TRUE
            s = AvailabilityRowSerializer(data=row)
            if not s.is_valid():
                msgs = "; ".join(f"{k}: {' '.join(map(str, v))}" for k, v in s.errors.items())
                errors.append(f"Row {i}: {msgs}")
                continue
            d = s.validated_data
            if d["driver_id"] not in valid_ids:
                errors.append(f"Row {i}: Driver ID {d['driver_id']} পাওয়া যায়নি")
                continue
            signature = (d["driver_id"], d["date"], d["start_time"], d["end_time"], d["is_available"])
            if signature in seen:
                errors.append(f"Row {i}: একই availability record আগেই আছে")
                continue
            seen.add(signature)
            to_create.append(AvailabilitySlot(
                driver_id=d["driver_id"], date=d["date"], start_time=d["start_time"],
                end_time=d["end_time"], is_available=d["is_available"],
            ))
        AvailabilitySlot.objects.bulk_create(to_create)
        return Response({"created": len(to_create), "errors": errors})
