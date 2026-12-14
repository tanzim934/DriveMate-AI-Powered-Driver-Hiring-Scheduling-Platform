from django.contrib import admin

from .models import AIRequestLog


@admin.register(AIRequestLog)
class AIRequestLogAdmin(admin.ModelAdmin):
    list_display = ("id", "user", "source", "latency_ms", "error_message", "created_at")
    list_filter = ("source",)
