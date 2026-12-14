from django.contrib import admin

from .models import AvailabilitySlot, DriverProfile, DriverServiceArea, DriverVehicle


class VehicleInline(admin.TabularInline):
    model = DriverVehicle
    extra = 0


class AreaInline(admin.TabularInline):
    model = DriverServiceArea
    extra = 0


@admin.register(DriverProfile)
class DriverProfileAdmin(admin.ModelAdmin):
    list_display = ("user", "license_number", "experience_years", "rating", "status")
    list_filter = ("status",)
    inlines = [VehicleInline, AreaInline]


@admin.register(AvailabilitySlot)
class AvailabilitySlotAdmin(admin.ModelAdmin):
    list_display = ("driver", "date", "start_time", "end_time", "is_available")
    list_filter = ("is_available", "date")
