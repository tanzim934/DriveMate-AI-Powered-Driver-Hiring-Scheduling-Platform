from django.conf import settings
from django.db import models


class AIRequestLog(models.Model):
    """প্রতিটি AI interpret কলের লগ — debugging ও AI failure rate দেখার জন্য।"""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name="ai_logs")
    input_text = models.TextField()
    output_json = models.JSONField(default=dict)
    source = models.CharField(max_length=10)  # gemini | fallback
    error_message = models.CharField(max_length=300, blank=True)
    latency_ms = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"AI#{self.pk} {self.source}"
