import time

from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.permissions import IsCustomer

from .models import AIRequestLog
from .services import interpret


class InterpretSerializer(serializers.Serializer):
    message = serializers.CharField(max_length=1000, trim_whitespace=True)
    previous = serializers.DictField(required=False, allow_null=True)  # আগের ধাপে বোঝা তথ্য (clarification-এর জন্য)


class InterpretView(APIView):
    """Phase 3: Bangla/Banglish/English মেসেজ → structured booking info + missing fields + clarification question।"""

    permission_classes = [IsCustomer]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "ai"

    def post(self, request):
        s = InterpretSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        t0 = time.monotonic()
        result, error = interpret(s.validated_data["message"], s.validated_data.get("previous"))
        AIRequestLog.objects.create(
            user=request.user, input_text=s.validated_data["message"], output_json=result,
            source=result["source"], error_message=error[:300], latency_ms=int((time.monotonic() - t0) * 1000),
        )
        # ai_error reports provider failure for debugging; secrets are never included.
        return Response({**result, "ai_error": error})
