from django.contrib import admin

from .models import AuditEvent, Booking, Payment, Review

admin.site.register(Booking)
admin.site.register(Review)
admin.site.register(Payment)
admin.site.register(AuditEvent)
