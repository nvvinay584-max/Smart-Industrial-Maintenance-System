from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import authenticate, get_user_model
from django.db import transaction
from django.db.models import Count, F, Q, Sum
from django.utils import timezone
from rest_framework import permissions, status, viewsets
from rest_framework.authtoken.models import Token
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.response import Response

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
from .permissions import IsManagerOrEngineer, IsManagerOrReadOnly
from .serializers import (
    BreakdownSerializer,
    MachineSerializer,
    MaintenanceScheduleSerializer,
    NotificationSerializer,
    RegisterSerializer,
    RepairHistorySerializer,
    SparePartSerializer,
    UserSummarySerializer,
    WorkOrderSerializer,
)

User = get_user_model()


def _notify_managers(category, severity, title, message):
    managers = User.objects.filter(
        Q(is_superuser=True) | Q(profile__role=UserProfile.Role.MANAGER)
    ).distinct()
    if managers.exists():
        Notification.objects.bulk_create(
            [
                Notification(
                    user=m,
                    category=category,
                    severity=severity,
                    title=title,
                    message=message,
                )
                for m in managers
            ]
        )
    else:
        Notification.objects.create(
            user=None,
            category=category,
            severity=severity,
            title=title,
            message=message,
        )


def _advance_due_date(current_date, frequency):
    mapping = {
        MaintenanceSchedule.Frequency.WEEKLY: 7,
        MaintenanceSchedule.Frequency.MONTHLY: 30,
        MaintenanceSchedule.Frequency.QUARTERLY: 90,
        MaintenanceSchedule.Frequency.SEMI_ANNUAL: 182,
        MaintenanceSchedule.Frequency.ANNUAL: 365,
    }
    days = mapping.get(frequency)
    return current_date + timedelta(days=days) if days else None


def _sync_machine_status(machine):
    """Restore machine to ACTIVE only if no active breakdowns or in-progress WOs remain."""
    has_active_wo = machine.work_orders.filter(
        status__in=[WorkOrder.Status.IN_PROGRESS, WorkOrder.Status.WAITING_PARTS]
    ).exists()
    has_open_breakdown = machine.breakdowns.filter(
        status__in=[
            Breakdown.Status.OPEN,
            Breakdown.Status.ASSIGNED,
            Breakdown.Status.IN_PROGRESS,
        ]
    ).exists()
    if has_active_wo:
        machine.status = Machine.Status.UNDER_MAINTENANCE
    elif has_open_breakdown:
        machine.status = Machine.Status.BREAKDOWN
    elif machine.status != Machine.Status.DECOMMISSIONED:
        machine.status = Machine.Status.ACTIVE
    machine.save(update_fields=["status", "updated_at"])


# -------------------- Auth Endpoints --------------------


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
def login_view(request):
    username = (request.data.get("username") or "").strip()
    password = request.data.get("password") or ""
    if not username or not password:
        return Response(
            {"detail": "Username and password are required."},
            status=status.HTTP_400_BAD_REQUEST,
        )
    user = authenticate(request, username=username, password=password)
    if user is None:
        return Response(
            {"detail": "Invalid username or password."},
            status=status.HTTP_401_UNAUTHORIZED,
        )
    token, _ = Token.objects.get_or_create(user=user)
    return Response(
        {"token": token.key, "user": UserSummarySerializer(user).data},
        status=status.HTTP_200_OK,
    )


@api_view(["POST"])
@permission_classes([permissions.AllowAny])
def register_view(request):
    serializer = RegisterSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    user = serializer.save()
    token, _ = Token.objects.get_or_create(user=user)
    return Response(
        {"token": token.key, "user": UserSummarySerializer(user).data},
        status=status.HTTP_201_CREATED,
    )


@api_view(["POST"])
def logout_view(request):
    Token.objects.filter(user=request.user).delete()
    return Response({"detail": "Logged out successfully."})


@api_view(["GET"])
def me_view(request):
    return Response(UserSummarySerializer(request.user).data)


@api_view(["GET"])
def team_list_view(request):
    role_filter = request.query_params.get("role")
    qs = User.objects.select_related("profile").order_by("first_name", "username")
    if role_filter:
        qs = qs.filter(profile__role=role_filter.upper())
    return Response(UserSummarySerializer(qs, many=True).data)


# -------------------- Resource ViewSets --------------------


class MachineViewSet(viewsets.ModelViewSet):
    serializer_class = MachineSerializer
    permission_classes = [IsManagerOrReadOnly]

    def get_queryset(self):
        qs = Machine.objects.annotate(
            total_breakdowns=Count("breakdowns", distinct=True),
            open_breakdowns=Count(
                "breakdowns",
                filter=Q(
                    breakdowns__status__in=[
                        Breakdown.Status.OPEN,
                        Breakdown.Status.ASSIGNED,
                        Breakdown.Status.IN_PROGRESS,
                    ]
                ),
                distinct=True,
            ),
            total_downtime_hours=Sum("repair_history__downtime_hours"),
            total_maintenance_cost=Sum("repair_history__total_cost"),
        )
        status_param = self.request.query_params.get("status")
        category = self.request.query_params.get("category")
        search = self.request.query_params.get("search")
        if status_param:
            qs = qs.filter(status=status_param.upper())
        if category:
            qs = qs.filter(category__iexact=category)
        if search:
            qs = qs.filter(
                Q(machine_id__icontains=search)
                | Q(name__icontains=search)
                | Q(serial_number__icontains=search)
                | Q(location__icontains=search)
            )
        return qs.order_by("machine_id")

    @action(detail=True, methods=["get"])
    def history(self, request, pk=None):
        machine = self.get_object()
        return Response(
            {
                "machine": MachineSerializer(machine).data,
                "breakdowns": BreakdownSerializer(
                    machine.breakdowns.select_related("reported_by", "assigned_to")[:25],
                    many=True,
                ).data,
                "maintenance_schedules": MaintenanceScheduleSerializer(
                    machine.maintenance_schedules.select_related("assigned_to")[:25],
                    many=True,
                ).data,
                "work_orders": WorkOrderSerializer(
                    machine.work_orders.select_related(
                        "assigned_engineer", "breakdown"
                    ).prefetch_related("used_parts__spare_part")[:25],
                    many=True,
                ).data,
                "repair_history": RepairHistorySerializer(
                    machine.repair_history.select_related(
                        "performed_by", "work_order", "breakdown"
                    )[:50],
                    many=True,
                ).data,
            }
        )


class BreakdownViewSet(viewsets.ModelViewSet):
    serializer_class = BreakdownSerializer

    def get_queryset(self):
        qs = Breakdown.objects.select_related(
            "machine", "reported_by", "reported_by__profile", "assigned_to", "assigned_to__profile"
        ).prefetch_related("work_orders")
        status_param = self.request.query_params.get("status")
        priority = self.request.query_params.get("priority")
        machine_id = self.request.query_params.get("machine")
        search = self.request.query_params.get("search")
        if status_param:
            qs = qs.filter(status=status_param.upper())
        if priority:
            qs = qs.filter(priority=priority.upper())
        if machine_id:
            qs = qs.filter(machine_id=machine_id)
        if search:
            qs = qs.filter(
                Q(ticket_number__icontains=search)
                | Q(title__icontains=search)
                | Q(machine__machine_id__icontains=search)
                | Q(machine__name__icontains=search)
            )
        return qs

    def perform_create(self, serializer):
        with transaction.atomic():
            breakdown = serializer.save(
                reported_by=self.request.user, status=Breakdown.Status.OPEN
            )
            machine = breakdown.machine
            if machine.status != Machine.Status.DECOMMISSIONED:
                machine.status = Machine.Status.BREAKDOWN
                machine.save(update_fields=["status", "updated_at"])
            severity = (
                Notification.Severity.CRITICAL
                if breakdown.priority in (Breakdown.Priority.CRITICAL, Breakdown.Priority.HIGH)
                else Notification.Severity.WARNING
            )
            _notify_managers(
                category=Notification.Category.BREAKDOWN,
                severity=severity,
                title=f"New Breakdown: {breakdown.ticket_number}",
                message=(
                    f"{machine.machine_id} ({machine.name}) — {breakdown.title} "
                    f"[{breakdown.get_priority_display()} priority]"
                ),
            )

    @action(
        detail=True,
        methods=["post"],
        permission_classes=[IsManagerOrEngineer],
    )
    def assign(self, request, pk=None):
        """Atomically assign an engineer and generate (or update) a linked Work Order."""
        breakdown = self.get_object()
        engineer_id = request.data.get("assigned_to")
        if not engineer_id:
            return Response(
                {"detail": "Please select a maintenance engineer or technician."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            engineer = User.objects.get(pk=engineer_id)
        except User.DoesNotExist:
            return Response(
                {"detail": "Selected user was not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        due_date = request.data.get("due_date") or None
        priority = request.data.get("priority") or breakdown.priority

        with transaction.atomic():
            breakdown.assigned_to = engineer
            breakdown.priority = priority
            if breakdown.status == Breakdown.Status.OPEN:
                breakdown.status = Breakdown.Status.ASSIGNED
            breakdown.save()

            wo = breakdown.work_orders.exclude(
                status=WorkOrder.Status.CANCELLED
            ).first()
            if wo:
                wo.assigned_engineer = engineer
                wo.priority = priority
                if due_date:
                    wo.due_date = due_date
                if wo.status == WorkOrder.Status.OPEN:
                    wo.status = WorkOrder.Status.ASSIGNED
                wo.save()
            else:
                wo = WorkOrder.objects.create(
                    machine=breakdown.machine,
                    breakdown=breakdown,
                    assigned_engineer=engineer,
                    created_by=request.user,
                    title=f"Repair: {breakdown.title}",
                    description=breakdown.description,
                    work_type=WorkOrder.WorkType.CORRECTIVE,
                    priority=priority,
                    status=WorkOrder.Status.ASSIGNED,
                    due_date=due_date or (timezone.localdate() + timedelta(days=1)),
                )

            Notification.objects.create(
                user=engineer,
                category=Notification.Category.WORK_ORDER,
                severity=Notification.Severity.INFO,
                title=f"Assigned {wo.order_number}",
                message=(
                    f"You were assigned to repair {breakdown.machine.machine_id} "
                    f"({breakdown.ticket_number}): {breakdown.title}"
                ),
            )

        return Response(
            {
                "breakdown": BreakdownSerializer(breakdown).data,
                "work_order": WorkOrderSerializer(wo).data,
            }
        )

    @action(detail=True, methods=["post"])
    def resolve(self, request, pk=None):
        breakdown = self.get_object()
        root_cause = request.data.get("root_cause", breakdown.root_cause)
        downtime_hours = request.data.get("downtime_hours")
        now = timezone.now()
        with transaction.atomic():
            breakdown.status = Breakdown.Status.RESOLVED
            breakdown.resolved_at = now
            breakdown.root_cause = root_cause
            if downtime_hours is not None and downtime_hours != "":
                breakdown.downtime_hours = Decimal(str(downtime_hours))
            elif breakdown.downtime_hours == 0:
                delta_h = (now - breakdown.reported_at).total_seconds() / 3600.0
                breakdown.downtime_hours = Decimal(str(round(max(delta_h, 0.25), 2)))
            breakdown.save()
            _sync_machine_status(breakdown.machine)
        return Response(BreakdownSerializer(breakdown).data)


class MaintenanceScheduleViewSet(viewsets.ModelViewSet):
    serializer_class = MaintenanceScheduleSerializer

    def get_queryset(self):
        qs = MaintenanceSchedule.objects.select_related(
            "machine", "assigned_to", "assigned_to__profile"
        )
        status_param = self.request.query_params.get("status")
        machine_id = self.request.query_params.get("machine")
        if machine_id:
            qs = qs.filter(machine_id=machine_id)
        if status_param:
            st = status_param.upper()
            today = timezone.localdate()
            if st == "OVERDUE":
                qs = qs.exclude(
                    status__in=[
                        MaintenanceSchedule.Status.COMPLETED,
                        MaintenanceSchedule.Status.CANCELLED,
                    ]
                ).filter(next_due_date__lt=today)
            elif st == "UPCOMING":
                qs = qs.exclude(
                    status__in=[
                        MaintenanceSchedule.Status.COMPLETED,
                        MaintenanceSchedule.Status.CANCELLED,
                    ]
                ).filter(
                    next_due_date__gte=today,
                    next_due_date__lte=today + timedelta(days=7),
                )
            elif st == "PENDING":
                qs = qs.exclude(
                    status__in=[
                        MaintenanceSchedule.Status.COMPLETED,
                        MaintenanceSchedule.Status.CANCELLED,
                    ]
                ).filter(next_due_date__gt=today + timedelta(days=7))
            else:
                qs = qs.filter(status=st)
        return qs

    @action(detail=True, methods=["post"])
    def complete(self, request, pk=None):
        """Complete a PM task, log RepairHistory, and advance recurring due date."""
        schedule = self.get_object()
        notes = request.data.get("completion_notes", "").strip()
        actual_cost_raw = request.data.get("actual_cost")
        actual_cost = (
            Decimal(str(actual_cost_raw))
            if actual_cost_raw not in (None, "")
            else schedule.estimated_cost
        )
        today = timezone.localdate()
        now = timezone.now()

        with transaction.atomic():
            RepairHistory.objects.create(
                machine=schedule.machine,
                maintenance_schedule=schedule,
                performed_by=request.user,
                repair_type=RepairHistory.RepairType.PREVENTIVE_MAINTENANCE,
                summary=f"PM: {schedule.title}",
                root_cause=notes or "Scheduled preventive maintenance completed.",
                parts_used_summary="Standard PM consumables",
                downtime_hours=Decimal("0.00"),
                labor_cost=actual_cost,
                parts_cost=Decimal("0.00"),
                total_cost=actual_cost,
                completed_at=now,
            )

            next_date = _advance_due_date(today, schedule.frequency)
            schedule.last_completed_date = today
            schedule.completed_at = now
            schedule.completion_notes = notes
            if next_date and schedule.frequency != MaintenanceSchedule.Frequency.ONE_TIME:
                schedule.next_due_date = next_date
                schedule.status = MaintenanceSchedule.Status.PENDING
            else:
                schedule.status = MaintenanceSchedule.Status.COMPLETED
            schedule.save()

            _notify_managers(
                category=Notification.Category.MAINTENANCE,
                severity=Notification.Severity.INFO,
                title=f"PM Completed: {schedule.machine.machine_id}",
                message=f"{schedule.title} completed by {request.user.get_full_name() or request.user.username}.",
            )

        return Response(MaintenanceScheduleSerializer(schedule).data)

    @action(detail=True, methods=["post"], permission_classes=[IsManagerOrEngineer])
    def create_work_order(self, request, pk=None):
        schedule = self.get_object()
        with transaction.atomic():
            wo = WorkOrder.objects.create(
                machine=schedule.machine,
                maintenance_schedule=schedule,
                assigned_engineer=schedule.assigned_to or request.user,
                created_by=request.user,
                title=f"PM: {schedule.title}",
                description=schedule.description,
                work_type=WorkOrder.WorkType.PREVENTIVE,
                priority=WorkOrder.Priority.MEDIUM,
                status=WorkOrder.Status.ASSIGNED,
                due_date=schedule.next_due_date,
                labor_hours=schedule.estimated_duration_hours,
                labor_cost=schedule.estimated_cost,
            )
        return Response(
            WorkOrderSerializer(wo).data, status=status.HTTP_201_CREATED
        )


class SparePartViewSet(viewsets.ModelViewSet):
    serializer_class = SparePartSerializer

    def get_queryset(self):
        qs = SparePart.objects.select_related("inventory").annotate(
            total_used_qty=Sum("work_order_usages__quantity_used")
        )
        low_stock = self.request.query_params.get("low_stock")
        category = self.request.query_params.get("category")
        search = self.request.query_params.get("search")
        if low_stock and low_stock.lower() in ("1", "true", "yes"):
            qs = qs.filter(inventory__quantity_available__lte=F("inventory__reorder_level"))
        if category:
            qs = qs.filter(category__iexact=category)
        if search:
            qs = qs.filter(
                Q(part_number__icontains=search)
                | Q(name__icontains=search)
                | Q(supplier__icontains=search)
                | Q(location_bin__icontains=search)
            )
        return qs.order_by("part_number")

    @action(detail=True, methods=["post"])
    def restock(self, request, pk=None):
        part = self.get_object()
        qty_raw = request.data.get("quantity")
        try:
            qty = int(qty_raw)
        except (TypeError, ValueError):
            return Response(
                {"detail": "Please enter a valid positive quantity to restock."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if qty <= 0:
            return Response(
                {"detail": "Restock quantity must be greater than zero."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        with transaction.atomic():
            inv, _ = Inventory.objects.select_for_update().get_or_create(spare_part=part)
            inv.quantity_available += qty
            inv.last_restocked_at = timezone.now()
            if inv.quantity_available > inv.max_stock_level:
                inv.max_stock_level = inv.quantity_available
            inv.save()
        part.refresh_from_db()
        return Response(SparePartSerializer(part).data)


class WorkOrderViewSet(viewsets.ModelViewSet):
    serializer_class = WorkOrderSerializer

    def get_queryset(self):
        qs = WorkOrder.objects.select_related(
            "machine",
            "breakdown",
            "maintenance_schedule",
            "assigned_engineer",
            "assigned_engineer__profile",
            "created_by",
            "created_by__profile",
        ).prefetch_related("used_parts__spare_part", "used_parts__added_by")
        status_param = self.request.query_params.get("status")
        priority = self.request.query_params.get("priority")
        work_type = self.request.query_params.get("work_type")
        search = self.request.query_params.get("search")
        if status_param:
            qs = qs.filter(status=status_param.upper())
        if priority:
            qs = qs.filter(priority=priority.upper())
        if work_type:
            qs = qs.filter(work_type=work_type.upper())
        if search:
            qs = qs.filter(
                Q(order_number__icontains=search)
                | Q(title__icontains=search)
                | Q(machine__machine_id__icontains=search)
                | Q(machine__name__icontains=search)
            )
        return qs

    def perform_create(self, serializer):
        serializer.save(created_by=self.request.user)

    @action(detail=True, methods=["post"])
    def start(self, request, pk=None):
        wo = self.get_object()
        if wo.status in (WorkOrder.Status.COMPLETED, WorkOrder.Status.CANCELLED):
            return Response(
                {"detail": "Cannot start a completed or cancelled work order."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        now = timezone.now()
        with transaction.atomic():
            wo.status = WorkOrder.Status.IN_PROGRESS
            wo.started_at = wo.started_at or now
            if not wo.assigned_engineer:
                wo.assigned_engineer = request.user
            wo.save()

            if wo.breakdown and wo.breakdown.status in (
                Breakdown.Status.OPEN,
                Breakdown.Status.ASSIGNED,
            ):
                wo.breakdown.status = Breakdown.Status.IN_PROGRESS
                wo.breakdown.started_at = wo.breakdown.started_at or now
                wo.breakdown.save(update_fields=["status", "started_at", "updated_at"])

            if wo.machine.status != Machine.Status.DECOMMISSIONED:
                wo.machine.status = Machine.Status.UNDER_MAINTENANCE
                wo.machine.save(update_fields=["status", "updated_at"])

        return Response(WorkOrderSerializer(wo).data)

    @action(detail=True, methods=["post"], url_path="add-part")
    def add_part(self, request, pk=None):
        """
        Atomically deduct spare part stock from Inventory and attach it to a WorkOrder.
        Uses transaction.atomic() + select_for_update() so stock & repair records stay 100% consistent.
        """
        wo = self.get_object()
        if wo.status in (WorkOrder.Status.COMPLETED, WorkOrder.Status.CANCELLED):
            return Response(
                {"detail": "Cannot add parts to a closed work order."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        spare_part_id = request.data.get("spare_part")
        qty_raw = request.data.get("quantity")
        try:
            qty = int(qty_raw)
        except (TypeError, ValueError):
            return Response(
                {"detail": "Quantity must be a valid whole number."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not spare_part_id or qty <= 0:
            return Response(
                {"detail": "Select a spare part and enter a quantity greater than 0."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        with transaction.atomic():
            try:
                part = SparePart.objects.get(pk=spare_part_id)
            except SparePart.DoesNotExist:
                return Response(
                    {"detail": "Spare part not found."},
                    status=status.HTTP_404_NOT_FOUND,
                )

            inv, _ = Inventory.objects.select_for_update().get_or_create(spare_part=part)
            if inv.quantity_available < qty:
                return Response(
                    {
                        "detail": (
                            f"Insufficient stock for {part.name}. "
                            f"Available: {inv.quantity_available} {part.unit}, requested: {qty}."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            inv.quantity_available -= qty
            inv.save(update_fields=["quantity_available", "updated_at"])

            WorkOrderPart.objects.create(
                work_order=wo,
                spare_part=part,
                quantity_used=qty,
                unit_cost_at_use=part.unit_cost,
                added_by=request.user,
            )
            wo.recalculate_costs()

            if inv.is_low_stock:
                _notify_managers(
                    category=Notification.Category.INVENTORY,
                    severity=(
                        Notification.Severity.CRITICAL
                        if inv.quantity_available == 0
                        else Notification.Severity.WARNING
                    ),
                    title=f"Low Stock: {part.part_number}",
                    message=(
                        f"{part.name} dropped to {inv.quantity_available} {part.unit} "
                        f"(reorder level: {inv.reorder_level}) after use on {wo.order_number}."
                    ),
                )

        wo = self.get_queryset().get(pk=wo.pk)
        return Response(WorkOrderSerializer(wo).data)

    @action(detail=True, methods=["post"], url_path="remove-part")
    def remove_part(self, request, pk=None):
        """Atomically remove a part usage from an open WorkOrder and restore Inventory stock."""
        wo = self.get_object()
        if wo.status in (WorkOrder.Status.COMPLETED, WorkOrder.Status.CANCELLED):
            return Response(
                {"detail": "Cannot modify parts on a closed work order."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        usage_id = request.data.get("usage_id")
        with transaction.atomic():
            try:
                usage = WorkOrderPart.objects.select_related("spare_part").get(
                    pk=usage_id, work_order=wo
                )
            except WorkOrderPart.DoesNotExist:
                return Response(
                    {"detail": "Part entry not found on this work order."},
                    status=status.HTTP_404_NOT_FOUND,
                )
            inv, _ = Inventory.objects.select_for_update().get_or_create(
                spare_part=usage.spare_part
            )
            inv.quantity_available += usage.quantity_used
            inv.save(update_fields=["quantity_available", "updated_at"])
            usage.delete()
            wo.recalculate_costs()

        wo = self.get_queryset().get(pk=wo.pk)
        return Response(WorkOrderSerializer(wo).data)

    @action(detail=True, methods=["post"])
    def complete(self, request, pk=None):
        """
        Complete a Work Order atomically:
        1) Update WorkOrder costs & diagnosis
        2) Resolve linked Breakdown & compute downtime hours
        3) Sync Machine status back to ACTIVE (if no other active faults)
        4) Advance linked Preventive Maintenance schedule (if any)
        5) Record permanent RepairHistory entry
        """
        wo = self.get_object()
        if wo.status == WorkOrder.Status.COMPLETED:
            return Response(
                {"detail": "Work order is already completed."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        diagnosis = request.data.get("diagnosis", wo.diagnosis)
        labor_hours_raw = request.data.get("labor_hours")
        labor_cost_raw = request.data.get("labor_cost")
        downtime_hours_raw = request.data.get("downtime_hours")
        now = timezone.now()

        with transaction.atomic():
            if labor_hours_raw not in (None, ""):
                wo.labor_hours = Decimal(str(labor_hours_raw))
            if labor_cost_raw not in (None, ""):
                wo.labor_cost = Decimal(str(labor_cost_raw))
            wo.diagnosis = diagnosis or "Repair completed and machine verified."
            wo.status = WorkOrder.Status.COMPLETED
            wo.completed_at = now
            wo.recalculate_costs(save=False)
            wo.save()

            downtime_hours = Decimal("0.00")
            if wo.breakdown:
                bd = wo.breakdown
                bd.status = Breakdown.Status.RESOLVED
                bd.resolved_at = now
                bd.root_cause = wo.diagnosis
                if downtime_hours_raw not in (None, ""):
                    downtime_hours = Decimal(str(downtime_hours_raw))
                else:
                    delta_h = (now - bd.reported_at).total_seconds() / 3600.0
                    downtime_hours = Decimal(str(round(max(delta_h, 0.25), 2)))
                bd.downtime_hours = downtime_hours
                bd.save()
            elif downtime_hours_raw not in (None, ""):
                downtime_hours = Decimal(str(downtime_hours_raw))
            else:
                downtime_hours = wo.labor_hours

            if wo.maintenance_schedule:
                pm = wo.maintenance_schedule
                today = timezone.localdate()
                next_date = _advance_due_date(today, pm.frequency)
                pm.last_completed_date = today
                pm.completed_at = now
                pm.completion_notes = wo.diagnosis
                if next_date and pm.frequency != MaintenanceSchedule.Frequency.ONE_TIME:
                    pm.next_due_date = next_date
                    pm.status = MaintenanceSchedule.Status.PENDING
                else:
                    pm.status = MaintenanceSchedule.Status.COMPLETED
                pm.save()

            parts_summary_list = [
                f"{item.spare_part.name} x{item.quantity_used}"
                for item in WorkOrderPart.objects.filter(work_order_id=wo.pk).select_related("spare_part")
            ]
            parts_summary = ", ".join(parts_summary_list) if parts_summary_list else "None"

            repair_type = (
                RepairHistory.RepairType.PREVENTIVE_MAINTENANCE
                if wo.work_type == WorkOrder.WorkType.PREVENTIVE
                else (
                    RepairHistory.RepairType.INSPECTION
                    if wo.work_type == WorkOrder.WorkType.INSPECTION
                    else RepairHistory.RepairType.BREAKDOWN_REPAIR
                )
            )

            RepairHistory.objects.create(
                machine=wo.machine,
                breakdown=wo.breakdown,
                work_order=wo,
                maintenance_schedule=wo.maintenance_schedule,
                performed_by=wo.assigned_engineer or request.user,
                repair_type=repair_type,
                summary=wo.title,
                root_cause=wo.diagnosis,
                parts_used_summary=parts_summary,
                downtime_hours=downtime_hours,
                labor_cost=wo.labor_cost,
                parts_cost=wo.parts_cost,
                total_cost=wo.total_cost,
                completed_at=now,
            )

            _sync_machine_status(wo.machine)

            _notify_managers(
                category=Notification.Category.WORK_ORDER,
                severity=Notification.Severity.INFO,
                title=f"Completed {wo.order_number}",
                message=(
                    f"{wo.machine.machine_id} repair finished. Total cost: ${wo.total_cost:.2f}, "
                    f"Downtime: {downtime_hours:.2f} hrs."
                ),
            )

        wo = self.get_queryset().get(pk=wo.pk)
        return Response(WorkOrderSerializer(wo).data)


class RepairHistoryViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = RepairHistorySerializer

    def get_queryset(self):
        qs = RepairHistory.objects.select_related(
            "machine", "performed_by", "work_order", "breakdown"
        )
        machine_id = self.request.query_params.get("machine")
        repair_type = self.request.query_params.get("repair_type")
        search = self.request.query_params.get("search")
        if machine_id:
            qs = qs.filter(machine_id=machine_id)
        if repair_type:
            qs = qs.filter(repair_type=repair_type.upper())
        if search:
            qs = qs.filter(
                Q(summary__icontains=search)
                | Q(machine__machine_id__icontains=search)
                | Q(machine__name__icontains=search)
                | Q(parts_used_summary__icontains=search)
            )
        return qs


class NotificationViewSet(viewsets.ReadOnlyModelViewSet):
    serializer_class = NotificationSerializer

    def get_queryset(self):
        return Notification.objects.filter(
            Q(user=self.request.user) | Q(user__isnull=True)
        )[:40]

    @action(detail=True, methods=["post"])
    def mark_read(self, request, pk=None):
        notif = self.get_object()
        notif.is_read = True
        notif.save(update_fields=["is_read"])
        return Response(NotificationSerializer(notif).data)

    @action(detail=False, methods=["post"])
    def mark_all_read(self, request):
        Notification.objects.filter(
            Q(user=request.user) | Q(user__isnull=True), is_read=False
        ).update(is_read=True)
        return Response({"detail": "All notifications marked as read."})


# -------------------- Analytics Dashboard Endpoint --------------------


@api_view(["GET"])
def dashboard_analytics(request):
    today = timezone.localdate()

    # Machine KPIs
    total_machines = Machine.objects.count()
    status_counts = {
        row["status"]: row["count"]
        for row in Machine.objects.values("status").annotate(count=Count("id"))
    }
    category_counts = list(
        Machine.objects.values("category")
        .annotate(count=Count("id"))
        .order_by("-count")
    )

    # Breakdown KPIs
    total_breakdowns = Breakdown.objects.count()
    open_breakdowns = Breakdown.objects.filter(
        status__in=[
            Breakdown.Status.OPEN,
            Breakdown.Status.ASSIGNED,
            Breakdown.Status.IN_PROGRESS,
        ]
    ).count()

    # Work Orders
    active_work_orders = WorkOrder.objects.exclude(
        status__in=[WorkOrder.Status.COMPLETED, WorkOrder.Status.CANCELLED]
    ).count()

    # Preventive Maintenance
    pm_active = MaintenanceSchedule.objects.exclude(
        status__in=[
            MaintenanceSchedule.Status.COMPLETED,
            MaintenanceSchedule.Status.CANCELLED,
        ]
    )
    overdue_pm_count = pm_active.filter(next_due_date__lt=today).count()
    upcoming_pm_count = pm_active.filter(
        next_due_date__gte=today, next_due_date__lte=today + timedelta(days=7)
    ).count()
    upcoming_pm_list = MaintenanceScheduleSerializer(
        pm_active.select_related("machine", "assigned_to").order_by("next_due_date")[:6],
        many=True,
    ).data

    # Inventory KPIs
    total_parts = SparePart.objects.count()
    low_stock_parts_qs = Inventory.objects.filter(
        quantity_available__lte=F("reorder_level")
    ).select_related("spare_part")
    low_stock_count = low_stock_parts_qs.count()
    inventory_value = sum(
        (float(inv.quantity_available * inv.spare_part.unit_cost) for inv in Inventory.objects.select_related("spare_part")),
        0.0,
    )
    low_stock_list = [
        {
            "id": inv.spare_part.id,
            "part_number": inv.spare_part.part_number,
            "name": inv.spare_part.name,
            "quantity_available": inv.quantity_available,
            "reorder_level": inv.reorder_level,
            "unit": inv.spare_part.unit,
        }
        for inv in low_stock_parts_qs[:6]
    ]

    # Expenses & Downtime totals
    agg = RepairHistory.objects.aggregate(
        total_downtime=Sum("downtime_hours"),
        total_labor=Sum("labor_cost"),
        total_parts=Sum("parts_cost"),
        total_cost=Sum("total_cost"),
    )
    total_downtime_hours = float(agg["total_downtime"] or 0)
    total_labor_cost = float(agg["total_labor"] or 0)
    total_parts_cost = float(agg["total_parts"] or 0)
    total_maintenance_expense = float(agg["total_cost"] or 0)

    # Estimated production downtime loss (downtime_hours * machine hourly_downtime_cost)
    estimated_downtime_loss = sum(
        float(h.downtime_hours * h.machine.hourly_downtime_cost)
        for h in RepairHistory.objects.select_related("machine")
    )

    # Frequently failing machines
    failing_machines_qs = (
        Machine.objects.annotate(
            breakdown_count=Count("breakdowns", distinct=True),
            downtime_sum=Sum("repair_history__downtime_hours"),
            cost_sum=Sum("repair_history__total_cost"),
        )
        .filter(breakdown_count__gt=0)
        .order_by("-breakdown_count", "-downtime_sum")[:6]
    )
    frequently_failing = [
        {
            "id": m.id,
            "machine_id": m.machine_id,
            "name": m.name,
            "category": m.category,
            "status": m.status,
            "breakdown_count": m.breakdown_count,
            "downtime_hours": float(m.downtime_sum or 0),
            "maintenance_cost": float(m.cost_sum or 0),
        }
        for m in failing_machines_qs
    ]

    # 6-month trend for Breakdowns & Maintenance Expenses
    monthly_trends = []
    for offset in range(5, -1, -1):
        # Compute month start accurately without dateutil
        year = today.year
        month = today.month - offset
        while month <= 0:
            month += 12
            year -= 1
        month_start = today.replace(year=year, month=month, day=1)
        if month == 12:
            next_month_start = month_start.replace(year=year + 1, month=1, day=1)
        else:
            next_month_start = month_start.replace(month=month + 1, day=1)

        bd_count = Breakdown.objects.filter(
            reported_at__date__gte=month_start, reported_at__date__lt=next_month_start
        ).count()
        cost_agg = RepairHistory.objects.filter(
            completed_at__date__gte=month_start, completed_at__date__lt=next_month_start
        ).aggregate(cost=Sum("total_cost"), downtime=Sum("downtime_hours"))
        monthly_trends.append(
            {
                "month": month_start.strftime("%b %Y"),
                "label": month_start.strftime("%b"),
                "breakdowns": bd_count,
                "expense": float(cost_agg["cost"] or 0),
                "downtime": float(cost_agg["downtime"] or 0),
            }
        )

    unread_notifications = Notification.objects.filter(
        Q(user=request.user) | Q(user__isnull=True), is_read=False
    ).count()

    recent_repairs = RepairHistorySerializer(
        RepairHistory.objects.select_related("machine", "performed_by", "work_order")[:6],
        many=True,
    ).data

    return Response(
        {
            "kpis": {
                "total_machines": total_machines,
                "active_machines": status_counts.get(Machine.Status.ACTIVE, 0),
                "under_maintenance": status_counts.get(Machine.Status.UNDER_MAINTENANCE, 0),
                "breakdown_machines": status_counts.get(Machine.Status.BREAKDOWN, 0),
                "total_breakdowns": total_breakdowns,
                "open_breakdowns": open_breakdowns,
                "active_work_orders": active_work_orders,
                "overdue_pm": overdue_pm_count,
                "upcoming_pm": upcoming_pm_count,
                "total_parts": total_parts,
                "low_stock_parts": low_stock_count,
                "inventory_value": round(inventory_value, 2),
                "total_downtime_hours": round(total_downtime_hours, 2),
                "estimated_downtime_loss": round(estimated_downtime_loss, 2),
                "total_labor_cost": round(total_labor_cost, 2),
                "total_parts_cost": round(total_parts_cost, 2),
                "total_maintenance_expense": round(total_maintenance_expense, 2),
                "unread_notifications": unread_notifications,
            },
            "machine_status_distribution": [
                {"status": "ACTIVE", "label": "Active", "count": status_counts.get("ACTIVE", 0), "color": "#10b981"},
                {"status": "UNDER_MAINTENANCE", "label": "Under Maintenance", "count": status_counts.get("UNDER_MAINTENANCE", 0), "color": "#f59e0b"},
                {"status": "BREAKDOWN", "label": "Breakdown", "count": status_counts.get("BREAKDOWN", 0), "color": "#ef4444"},
                {"status": "DECOMMISSIONED", "label": "Decommissioned", "count": status_counts.get("DECOMMISSIONED", 0), "color": "#64748b"},
            ],
            "category_counts": category_counts,
            "frequently_failing_machines": frequently_failing,
            "monthly_trends": monthly_trends,
            "upcoming_pm_list": upcoming_pm_list,
            "low_stock_list": low_stock_list,
            "recent_repairs": recent_repairs,
        }
    )
