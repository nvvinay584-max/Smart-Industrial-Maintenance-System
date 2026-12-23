from django.contrib.auth import get_user_model
from rest_framework import permissions

from .models import UserProfile

User = get_user_model()


def get_user_role(user):
    if not user or not user.is_authenticated:
        return None
    if user.is_superuser:
        return UserProfile.Role.MANAGER
    profile = getattr(user, "profile", None)
    return profile.role if profile else UserProfile.Role.TECHNICIAN


class IsManager(permissions.BasePermission):
    message = "Only Factory Managers can perform this action."

    def has_permission(self, request, view):
        return get_user_role(request.user) == UserProfile.Role.MANAGER


class IsManagerOrEngineer(permissions.BasePermission):
    message = "Only Factory Managers or Maintenance Engineers can perform this action."

    def has_permission(self, request, view):
        return get_user_role(request.user) in (
            UserProfile.Role.MANAGER,
            UserProfile.Role.ENGINEER,
        )


class IsManagerOrReadOnly(permissions.BasePermission):
    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return request.user and request.user.is_authenticated
        return get_user_role(request.user) == UserProfile.Role.MANAGER
