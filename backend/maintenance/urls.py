from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register(r"machines", views.MachineViewSet, basename="machine")
router.register(r"breakdowns", views.BreakdownViewSet, basename="breakdown")
router.register(
    r"maintenance-schedules",
    views.MaintenanceScheduleViewSet,
    basename="maintenance-schedule",
)
router.register(r"spare-parts", views.SparePartViewSet, basename="spare-part")
router.register(r"work-orders", views.WorkOrderViewSet, basename="work-order")
router.register(r"repair-history", views.RepairHistoryViewSet, basename="repair-history")
router.register(r"notifications", views.NotificationViewSet, basename="notification")

urlpatterns = [
    path("auth/login/", views.login_view, name="auth-login"),
    path("auth/register/", views.register_view, name="auth-register"),
    path("auth/logout/", views.logout_view, name="auth-logout"),
    path("auth/me/", views.me_view, name="auth-me"),
    path("team/", views.team_list_view, name="team-list"),
    path("dashboard/analytics/", views.dashboard_analytics, name="dashboard-analytics"),
    path("", include(router.urls)),
]
