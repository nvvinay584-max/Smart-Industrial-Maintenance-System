from django.contrib import admin

from .models import (
    Breakdown,
    Inventory,
    Machine,
    MaintenanceSchedule,
    Notification,
    RepairHistory,
    SparePart,
    UserProfile,
    WorkOrder,
    WorkOrderPart,
)


@admin.register(UserProfile)
class UserProfileAdmin(admin.ModelAdmin):
    list_display = ("user", "role", "department", "phone", "created_at")
    list_filter = ("role", "department")
    search_fields = ("user__username", "user__email", "user__first_name", "user__last_name")


@admin.register(Machine)
class MachineAdmin(admin.ModelAdmin):
    list_display = ("machine_id", "name", "category", "location", "status", "criticality", "hourly_downtime_cost")
    list_filter = ("status", "category", "criticality")
    search_fields = ("machine_id", "name", "serial_number", "location")


@admin.register(Breakdown)
class BreakdownAdmin(admin.ModelAdmin):
    list_display = ("ticket_number", "machine", "title", "priority", "status", "reported_by", "assigned_to", "downtime_hours", "reported_at")
    list_filter = ("status", "priority")
    search_fields = ("ticket_number", "title", "machine__machine_id", "machine__name")


@admin.register(MaintenanceSchedule)
class MaintenanceScheduleAdmin(admin.ModelAdmin):
    list_display = ("title", "machine", "frequency", "next_due_date", "status", "assigned_to", "estimated_cost")
    list_filter = ("frequency", "status")
    search_fields = ("title", "machine__machine_id", "machine__name")


class InventoryInline(admin.StackedInline):
    model = Inventory
    can_delete = False


@admin.register(SparePart)
class SparePartAdmin(admin.ModelAdmin):
    list_display = ("part_number", "name", "category", "unit_cost", "unit", "location_bin", "supplier")
    list_filter = ("category",)
    search_fields = ("part_number", "name", "supplier")
    inlines = [InventoryInline]


class WorkOrderPartInline(admin.TabularInline):
    model = WorkOrderPart
    extra = 0


@admin.register(WorkOrder)
class WorkOrderAdmin(admin.ModelAdmin):
    list_display = ("order_number", "machine", "title", "work_type", "priority", "status", "assigned_engineer", "total_cost", "created_at")
    list_filter = ("status", "priority", "work_type")
    search_fields = ("order_number", "title", "machine__machine_id")
    inlines = [WorkOrderPartInline]


@admin.register(RepairHistory)
class RepairHistoryAdmin(admin.ModelAdmin):
    list_display = ("machine", "repair_type", "summary", "performed_by", "downtime_hours", "total_cost", "completed_at")
    list_filter = ("repair_type",)
    search_fields = ("summary", "machine__machine_id", "parts_used_summary")


@admin.register(Notification)
class NotificationAdmin(admin.ModelAdmin):
    list_display = ("title", "category", "severity", "user", "is_read", "created_at")
    list_filter = ("category", "severity", "is_read")
