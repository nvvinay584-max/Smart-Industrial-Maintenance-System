from decimal import Decimal

from django.contrib.auth import get_user_model
from django.db import transaction
from rest_framework import serializers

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

User = get_user_model()


class UserSummarySerializer(serializers.ModelSerializer):
    full_name = serializers.SerializerMethodField()
    role = serializers.SerializerMethodField()
    role_display = serializers.SerializerMethodField()
    department = serializers.SerializerMethodField()
    phone = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "email",
            "first_name",
            "last_name",
            "full_name",
            "role",
            "role_display",
            "department",
            "phone",
        )

    def get_full_name(self, obj):
        name = f"{obj.first_name} {obj.last_name}".strip()
        return name or obj.username

    def get_role(self, obj):
        if obj.is_superuser:
            return UserProfile.Role.MANAGER
        profile = getattr(obj, "profile", None)
        return profile.role if profile else UserProfile.Role.TECHNICIAN

    def get_role_display(self, obj):
        role = self.get_role(obj)
        return dict(UserProfile.Role.choices).get(role, role)

    def get_department(self, obj):
        profile = getattr(obj, "profile", None)
        return profile.department if profile else "Production"

    def get_phone(self, obj):
        profile = getattr(obj, "profile", None)
        return profile.phone if profile else ""


class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=6)
    role = serializers.ChoiceField(
        choices=UserProfile.Role.choices,
        default=UserProfile.Role.TECHNICIAN,
        write_only=True,
    )
    department = serializers.CharField(
        max_length=100, required=False, default="Production", write_only=True
    )
    phone = serializers.CharField(
        max_length=30, required=False, allow_blank=True, default="", write_only=True
    )

    class Meta:
        model = User
        fields = (
            "username",
            "email",
            "first_name",
            "last_name",
            "password",
            "role",
            "department",
            "phone",
        )

    def validate_username(self, value):
        if User.objects.filter(username__iexact=value).exists():
            raise serializers.ValidationError("A user with this username already exists.")
        return value

    def create(self, validated_data):
        role = validated_data.pop("role", UserProfile.Role.TECHNICIAN)
        department = validated_data.pop("department", "Production")
        phone = validated_data.pop("phone", "")
        with transaction.atomic():
            user = User.objects.create_user(**validated_data)
            UserProfile.objects.create(
                user=user, role=role, department=department, phone=phone
            )
        return user


class MachineSerializer(serializers.ModelSerializer):
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    criticality_display = serializers.CharField(
        source="get_criticality_display", read_only=True
    )
    total_breakdowns = serializers.IntegerField(read_only=True, default=0)
    open_breakdowns = serializers.IntegerField(read_only=True, default=0)
    total_downtime_hours = serializers.DecimalField(
        max_digits=10, decimal_places=2, read_only=True, default=Decimal("0.00")
    )
    total_maintenance_cost = serializers.DecimalField(
        max_digits=12, decimal_places=2, read_only=True, default=Decimal("0.00")
    )

    class Meta:
        model = Machine
        fields = (
            "id",
            "machine_id",
            "name",
            "serial_number",
            "category",
            "location",
            "manufacturer",
            "model_number",
            "installation_date",
            "status",
            "status_display",
            "criticality",
            "criticality_display",
            "hourly_downtime_cost",
            "notes",
            "total_breakdowns",
            "open_breakdowns",
            "total_downtime_hours",
            "total_maintenance_cost",
            "created_at",
            "updated_at",
        )


class BreakdownSerializer(serializers.ModelSerializer):
    machine_code = serializers.CharField(source="machine.machine_id", read_only=True)
    machine_name = serializers.CharField(source="machine.name", read_only=True)
    machine_location = serializers.CharField(source="machine.location", read_only=True)
    reported_by_detail = UserSummarySerializer(source="reported_by", read_only=True)
    assigned_to_detail = UserSummarySerializer(source="assigned_to", read_only=True)
    priority_display = serializers.CharField(source="get_priority_display", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    linked_work_order_id = serializers.SerializerMethodField()
    linked_work_order_number = serializers.SerializerMethodField()

    class Meta:
        model = Breakdown
        fields = (
            "id",
            "ticket_number",
            "machine",
            "machine_code",
            "machine_name",
            "machine_location",
            "reported_by",
            "reported_by_detail",
            "assigned_to",
            "assigned_to_detail",
            "title",
            "description",
            "priority",
            "priority_display",
            "status",
            "status_display",
            "reported_at",
            "started_at",
            "resolved_at",
            "downtime_hours",
            "root_cause",
            "linked_work_order_id",
            "linked_work_order_number",
            "created_at",
            "updated_at",
        )
        read_only_fields = ("ticket_number", "reported_by", "created_at", "updated_at")

    def get_linked_work_order_id(self, obj):
        wo = obj.work_orders.order_by("-id").first()
        return wo.id if wo else None

    def get_linked_work_order_number(self, obj):
        wo = obj.work_orders.order_by("-id").first()
        return wo.order_number if wo else None


class MaintenanceScheduleSerializer(serializers.ModelSerializer):
    machine_code = serializers.CharField(source="machine.machine_id", read_only=True)
    machine_name = serializers.CharField(source="machine.name", read_only=True)
    assigned_to_detail = UserSummarySerializer(source="assigned_to", read_only=True)
    frequency_display = serializers.CharField(
        source="get_frequency_display", read_only=True
    )
    computed_status = serializers.CharField(read_only=True)

    class Meta:
        model = MaintenanceSchedule
        fields = (
            "id",
            "machine",
            "machine_code",
            "machine_name",
            "assigned_to",
            "assigned_to_detail",
            "title",
            "description",
            "frequency",
            "frequency_display",
            "next_due_date",
            "last_completed_date",
            "estimated_duration_hours",
            "estimated_cost",
            "status",
            "computed_status",
            "completed_at",
            "completion_notes",
            "created_at",
            "updated_at",
        )


class SparePartSerializer(serializers.ModelSerializer):
    quantity_available = serializers.IntegerField(min_value=0, required=False, default=0)
    reorder_level = serializers.IntegerField(min_value=0, required=False, default=5)
    max_stock_level = serializers.IntegerField(min_value=1, required=False, default=100)
    is_low_stock = serializers.SerializerMethodField()
    stock_value = serializers.SerializerMethodField()
    last_restocked_at = serializers.SerializerMethodField()
    total_used_qty = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = SparePart
        fields = (
            "id",
            "part_number",
            "name",
            "category",
            "description",
            "supplier",
            "unit_cost",
            "unit",
            "location_bin",
            "quantity_available",
            "reorder_level",
            "max_stock_level",
            "is_low_stock",
            "stock_value",
            "last_restocked_at",
            "total_used_qty",
            "created_at",
            "updated_at",
        )

    def to_representation(self, instance):
        data = super().to_representation(instance)
        inv = getattr(instance, "inventory", None)
        if inv:
            data["quantity_available"] = inv.quantity_available
            data["reorder_level"] = inv.reorder_level
            data["max_stock_level"] = inv.max_stock_level
        return data

    def get_is_low_stock(self, obj):
        inv = getattr(obj, "inventory", None)
        return inv.is_low_stock if inv else False

    def get_stock_value(self, obj):
        inv = getattr(obj, "inventory", None)
        return float(inv.stock_value) if inv else 0.0

    def get_last_restocked_at(self, obj):
        inv = getattr(obj, "inventory", None)
        return inv.last_restocked_at.isoformat() if (inv and inv.last_restocked_at) else None

    def create(self, validated_data):
        qty = validated_data.pop("quantity_available", 0)
        reorder = validated_data.pop("reorder_level", 5)
        max_stock = validated_data.pop("max_stock_level", 100)
        with transaction.atomic():
            part = SparePart.objects.create(**validated_data)
            Inventory.objects.create(
                spare_part=part,
                quantity_available=qty,
                reorder_level=reorder,
                max_stock_level=max(max_stock, qty, 1),
            )
        return part

    def update(self, instance, validated_data):
        qty = validated_data.pop("quantity_available", None)
        reorder = validated_data.pop("reorder_level", None)
        max_stock = validated_data.pop("max_stock_level", None)
        with transaction.atomic():
            part = super().update(instance, validated_data)
            inv, _ = Inventory.objects.get_or_create(spare_part=part)
            if qty is not None:
                inv.quantity_available = qty
            if reorder is not None:
                inv.reorder_level = reorder
            if max_stock is not None:
                inv.max_stock_level = max_stock
            inv.save()
        return part


class WorkOrderPartSerializer(serializers.ModelSerializer):
    part_number = serializers.CharField(source="spare_part.part_number", read_only=True)
    part_name = serializers.CharField(source="spare_part.name", read_only=True)
    unit = serializers.CharField(source="spare_part.unit", read_only=True)
    line_total = serializers.SerializerMethodField()
    added_by_name = serializers.SerializerMethodField()

    class Meta:
        model = WorkOrderPart
        fields = (
            "id",
            "work_order",
            "spare_part",
            "part_number",
            "part_name",
            "unit",
            "quantity_used",
            "unit_cost_at_use",
            "line_total",
            "added_by_name",
            "added_at",
        )

    def get_line_total(self, obj):
        return float(obj.line_total)

    def get_added_by_name(self, obj):
        if not obj.added_by:
            return "System"
        return obj.added_by.get_full_name() or obj.added_by.username


class WorkOrderSerializer(serializers.ModelSerializer):
    machine_code = serializers.CharField(source="machine.machine_id", read_only=True)
    machine_name = serializers.CharField(source="machine.name", read_only=True)
    breakdown_ticket = serializers.CharField(
        source="breakdown.ticket_number", read_only=True, default=None
    )
    assigned_engineer_detail = UserSummarySerializer(
        source="assigned_engineer", read_only=True
    )
    created_by_detail = UserSummarySerializer(source="created_by", read_only=True)
    work_type_display = serializers.CharField(
        source="get_work_type_display", read_only=True
    )
    priority_display = serializers.CharField(source="get_priority_display", read_only=True)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    used_parts = WorkOrderPartSerializer(many=True, read_only=True)

    class Meta:
        model = WorkOrder
        fields = (
            "id",
            "order_number",
            "machine",
            "machine_code",
            "machine_name",
            "breakdown",
            "breakdown_ticket",
            "maintenance_schedule",
            "assigned_engineer",
            "assigned_engineer_detail",
            "created_by",
            "created_by_detail",
            "title",
            "description",
            "diagnosis",
            "work_type",
            "work_type_display",
            "priority",
            "priority_display",
            "status",
            "status_display",
            "labor_hours",
            "labor_cost",
            "parts_cost",
            "total_cost",
            "due_date",
            "started_at",
            "completed_at",
            "used_parts",
            "created_at",
            "updated_at",
        )
        read_only_fields = (
            "order_number",
            "created_by",
            "parts_cost",
            "total_cost",
            "created_at",
            "updated_at",
        )


class RepairHistorySerializer(serializers.ModelSerializer):
    machine_code = serializers.CharField(source="machine.machine_id", read_only=True)
    machine_name = serializers.CharField(source="machine.name", read_only=True)
    performed_by_name = serializers.SerializerMethodField()
    repair_type_display = serializers.CharField(
        source="get_repair_type_display", read_only=True
    )
    work_order_number = serializers.CharField(
        source="work_order.order_number", read_only=True, default=None
    )
    breakdown_ticket = serializers.CharField(
        source="breakdown.ticket_number", read_only=True, default=None
    )

    class Meta:
        model = RepairHistory
        fields = (
            "id",
            "machine",
            "machine_code",
            "machine_name",
            "breakdown",
            "breakdown_ticket",
            "work_order",
            "work_order_number",
            "maintenance_schedule",
            "performed_by",
            "performed_by_name",
            "repair_type",
            "repair_type_display",
            "summary",
            "root_cause",
            "parts_used_summary",
            "downtime_hours",
            "labor_cost",
            "parts_cost",
            "total_cost",
            "completed_at",
        )

    def get_performed_by_name(self, obj):
        if not obj.performed_by:
            return "System"
        return obj.performed_by.get_full_name() or obj.performed_by.username


class NotificationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = (
            "id",
            "user",
            "category",
            "severity",
            "title",
            "message",
            "is_read",
            "created_at",
        )
