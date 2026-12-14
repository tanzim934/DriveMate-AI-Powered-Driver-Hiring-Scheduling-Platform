from django.db.models.signals import post_save
from django.dispatch import receiver

from .models import CustomerProfile, User


@receiver(post_save, sender=User)
def create_role_profile(sender, instance, created, **kwargs):
    """Role অনুযায়ী profile অটো তৈরি (API বা Django admin — যেখান থেকেই user বানানো হোক)।"""
    if instance.role == User.Role.CUSTOMER:
        CustomerProfile.objects.get_or_create(user=instance)
    elif instance.role == User.Role.DRIVER:
        from drivers.models import DriverProfile

        _, created = DriverProfile.objects.get_or_create(user=instance)
        if created:
            from bookings.services import notify_user

            for admin in User.objects.filter(role=User.Role.ADMIN, is_active=True).iterator():
                notify_user(admin, "driver_application", "নতুন driver আবেদন", f"{instance.username} driver হিসেবে আবেদন করেছেন।")
