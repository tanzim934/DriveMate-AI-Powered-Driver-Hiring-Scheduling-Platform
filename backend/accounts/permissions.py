from rest_framework.permissions import BasePermission

from .models import User


class _RolePermission(BasePermission):
    role = None
    message = "এই কাজের অনুমতি আপনার নেই।"

    def has_permission(self, request, view):
        u = request.user
        return bool(u and u.is_authenticated and u.role == self.role)


class IsCustomer(_RolePermission):
    role = User.Role.CUSTOMER


class IsDriver(_RolePermission):
    role = User.Role.DRIVER


class IsAdminRole(_RolePermission):
    role = User.Role.ADMIN
