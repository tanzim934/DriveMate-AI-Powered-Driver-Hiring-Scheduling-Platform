"""রুট অনুমান ও ড্রাইভারের ছবি আপলোড।"""
import uuid
from django.http import FileResponse
from rest_framework.exceptions import NotFound

from rest_framework import status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.permissions import IsDriver
from bookings.models import AuditEvent

from .models import DriverProfile
from .places import canonical_place
from .routing import RouteError, estimate_route
from .serializers import DriverDetailSerializer

ALLOWED_PHOTO_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
MAX_PHOTO_BYTES = 2 * 1024 * 1024  # ২ MB


class RouteEstimateView(APIView):
    """GET /api/routes/estimate/?pickup=DIU&destination=Savar"""

    permission_classes = [IsAuthenticated]

    def get(self, request):
        pickup = canonical_place(request.query_params.get("pickup"))
        destination = canonical_place(request.query_params.get("destination"))
        if not pickup or not destination:
            return Response({"message": "pickup ও destination দুটোই দিন"}, status=status.HTTP_400_BAD_REQUEST)

        def read_point(prefix):
            lat, lng = request.query_params.get(f"{prefix}_lat"), request.query_params.get(f"{prefix}_lng")
            if lat is None and lng is None:
                return None
            try:
                point = (float(lat), float(lng))
            except (TypeError, ValueError):
                raise ValueError("স্থানাঙ্ক সঠিক নয়")
            if not (20.5 <= point[0] <= 26.7 and 88.0 <= point[1] <= 92.8):
                raise ValueError("শুধু বাংলাদেশের অবস্থান ব্যবহার করা যাবে")
            return point

        try:
            points = (read_point("pickup"), read_point("destination"))
            return Response(estimate_route(pickup, destination, *points))
        except ValueError as e:
            return Response({"message": str(e)}, status=status.HTTP_400_BAD_REQUEST)
        except RouteError as e:
            return Response({"message": str(e)}, status=status.HTTP_422_UNPROCESSABLE_ENTITY)


class DriverPhotoView(APIView):
    """POST /api/drivers/me/photo/ (multipart, field: photo) — শুধু ড্রাইভার।"""

    permission_classes = [IsDriver]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        f = request.FILES.get("photo")
        if not f:
            return Response({"message": "ছবি দিন (field নাম: photo)"}, status=status.HTTP_400_BAD_REQUEST)
        ext = ALLOWED_PHOTO_TYPES.get(f.content_type)
        if not ext:
            return Response({"message": "শুধু JPG, PNG বা WEBP ছবি চলবে"}, status=status.HTTP_400_BAD_REQUEST)
        if f.size > MAX_PHOTO_BYTES:
            return Response({"message": "ছবি ২ MB-এর বেশি হতে পারবে না"}, status=status.HTTP_400_BAD_REQUEST)

        # ফাইলটি সত্যিই ছবি কিনা যাচাই (শুধু extension/content-type যথেষ্ট নয়)
        try:
            from PIL import Image

            Image.open(f).verify()
        except Exception:
            return Response({"message": "ফাইলটি বৈধ ছবি নয়"}, status=status.HTTP_400_BAD_REQUEST)
        f.seek(0)

        profile, _ = DriverProfile.objects.get_or_create(user=request.user)
        if profile.photo:
            profile.photo.delete(save=False)
        profile.photo.save(f"driver_{request.user.id}_{uuid.uuid4().hex[:8]}{ext}", f, save=True)
        return Response(DriverDetailSerializer(profile).data, status=status.HTTP_200_OK)


class DriverLicenseDocumentView(APIView):
    permission_classes = [IsDriver]
    parser_classes = [MultiPartParser, FormParser]
    MAX_BYTES = 5 * 1024 * 1024
    TYPES = {"application/pdf", "image/jpeg", "image/png"}

    def post(self, request):
        f = request.FILES.get("document")
        if not f or f.size > self.MAX_BYTES or f.content_type not in self.TYPES:
            return Response({"message": "PDF/JPG/PNG licence document দিন (সর্বোচ্চ ৫ MB)"}, status=status.HTTP_400_BAD_REQUEST)
        if f.content_type.startswith("image/"):
            try:
                from PIL import Image
                Image.open(f).verify()
            except Exception:
                return Response({"message": "ফাইলটি বৈধ ছবি নয়"}, status=status.HTTP_400_BAD_REQUEST)
            f.seek(0)
        profile, _ = DriverProfile.objects.get_or_create(user=request.user)
        old_status = profile.status
        if profile.license_document:
            profile.license_document.delete(save=False)
        profile.license_document.save(f.name, f, save=True)
        if old_status == DriverProfile.Status.APPROVED:
            profile.status = DriverProfile.Status.PENDING
            profile.save(update_fields=["status"])
        AuditEvent.objects.create(actor=request.user, driver=profile, action="driver_document_uploaded",
                                  from_status=old_status, to_status=profile.status)
        return Response(DriverDetailSerializer(profile).data)


class DriverLicenseDocumentDownloadView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, pk):
        try:
            profile = DriverProfile.objects.select_related("user").get(pk=pk)
        except DriverProfile.DoesNotExist as exc:
            raise NotFound("ড্রাইভার পাওয়া যায়নি") from exc
        if request.user.role != "admin" and profile.user_id != request.user.id:
            raise NotFound("ডকুমেন্ট পাওয়া যায়নি")
        if not profile.license_document:
            raise NotFound("ডকুমেন্ট পাওয়া যায়নি")
        return FileResponse(profile.license_document.open("rb"), as_attachment=True,
                            filename=profile.license_document.name.rsplit("/", 1)[-1])
