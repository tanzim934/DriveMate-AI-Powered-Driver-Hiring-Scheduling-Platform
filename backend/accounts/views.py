from django.contrib.auth import authenticate
from django.db.models import Q
from rest_framework import status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.authtoken.models import Token
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from rest_framework.exceptions import ValidationError

from .serializers import LoginSerializer, PasswordChangeSerializer, ProfileUpdateSerializer, RegisterSerializer, UserSerializer


def _auth_payload(user):
    token, _ = Token.objects.get_or_create(user=user)
    return {"token": token.key, "user": UserSerializer(user).data}


class RegisterView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        s = RegisterSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        user = s.save()
        return Response(_auth_payload(user), status=status.HTTP_201_CREATED)


class LoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request):
        s = LoginSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        login_id = s.validated_data["username"].strip()
        from .models import User
        candidate = User.objects.filter(Q(username__iexact=login_id) | Q(email__iexact=login_id)).first()
        user = authenticate(username=candidate.username if candidate else login_id,
                            password=s.validated_data["password"])
        if not user or not user.is_active:
            return Response({"message": "ভুল username বা password"}, status=status.HTTP_400_BAD_REQUEST)
        portal_role = s.validated_data.get("portal_role")
        if portal_role and user.role != portal_role:
            return Response(
                {"message": "এই অ্যাকাউন্টটি নির্বাচিত login portal-এর জন্য নয়। সঠিক portal বেছে নিন।"},
                status=status.HTTP_403_FORBIDDEN,
            )
        return Response(_auth_payload(user))


class LogoutView(APIView):
    def post(self, request):
        Token.objects.filter(user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    def get(self, request):
        return Response(UserSerializer(request.user).data)

    def patch(self, request):
        serializer = ProfileUpdateSerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(UserSerializer(request.user).data)


class PasswordChangeView(APIView):
    def post(self, request):
        serializer = PasswordChangeSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        if not request.user.check_password(serializer.validated_data["current_password"]):
            raise ValidationError({"current_password": ["বর্তমান password সঠিক নয়"]})
        request.user.set_password(serializer.validated_data["new_password"])
        request.user.save(update_fields=["password"])
        Token.objects.filter(user=request.user).delete()
        token, _ = Token.objects.get_or_create(user=request.user)
        return Response({"token": token.key, "message": "Password পরিবর্তন হয়েছে"})


class ProfilePhotoView(APIView):
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        image = request.FILES.get("photo")
        if not image or image.size > 2 * 1024 * 1024 or image.content_type not in {"image/jpeg", "image/png", "image/webp"}:
            raise ValidationError({"photo": ["JPG, PNG বা WEBP ছবি দিন (সর্বোচ্চ ২ MB)"]})
        try:
            from PIL import Image
            Image.open(image).verify()
        except Exception as exc:
            raise ValidationError({"photo": ["ফাইলটি বৈধ ছবি নয়"]}) from exc
        image.seek(0)
        if request.user.profile_image:
            request.user.profile_image.delete(save=False)
        request.user.profile_image.save(image.name, image, save=True)
        return Response(UserSerializer(request.user).data)
