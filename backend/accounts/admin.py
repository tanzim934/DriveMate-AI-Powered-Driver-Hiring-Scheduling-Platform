from django.contrib import admin
from django.contrib.auth.admin import UserAdmin

from .models import CustomerProfile, User


@admin.register(User)
class DriveMateUserAdmin(UserAdmin):
    fieldsets = UserAdmin.fieldsets + (("DriveMate", {"fields": ("role", "phone")}),)
    add_fieldsets = UserAdmin.add_fieldsets + (("DriveMate", {"fields": ("role", "phone")}),)
    list_display = ("username", "email", "role", "is_active")
    list_filter = ("role", "is_active")


admin.site.register(CustomerProfile)
