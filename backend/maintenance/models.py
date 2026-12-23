from decimal import Decimal

from django.conf import settings
from django.db import models
from django.utils import timezone


class UserProfile(models.Model):
    class Role(models.TextChoices):
        MANAGER = "MANAGER", "Factory Manager"
        ENGINEER = "ENGINEER", "Maintenance Engineer"
        TECHNICIAN = "TECHNICIAN", "Technician"

    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="profile"
    )
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.TECHNICIAN)
    department = models.CharField(max_length=100, blank=True, default="Production")
    phone = models.CharField(max_length=30, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"{self.user.username} ({self.get_role_display()})"


class Machine(models.Model):
    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        UNDER_MAINTENANCE = "UNDER_MAINTENANCE", "Under Maintenance"
        BREAKDOWN = "BREAKDOWN", "Breakdown"
        DECOMMISSIONED = "DECOMMISSIONED", "Decommissioned"

    class Criticality(models.TextChoices):
        LOW = "LOW", "Low"
        MEDIUM = "MEDIUM", "Medium"
        HIGH = "HIGH", "High"
        CRITICAL = "CRITICAL", "Critical"

    machine_id = models.CharField(max_length=30, unique=True)
    name = models.CharField(max_length=150)
    serial_number = models.CharField(max_length=80, unique=True)
    category = models.CharField(max_length=80)
    location = models.CharField(max_length=120, blank=True, default="")
    manufacturer = models.CharField(max_length=100, blank=True, default="")
    model_number = models.CharField(max_length=100, blank=True, default="")
    installation_date = models.DateField(default=timezone.localdate)
    status = models.CharField(
        max_length=25, choices=Status.choices, default=Status.ACTIVE
    )
    criticality = models.CharField(
        max_length=20, choices=Criticality.choices, default=Criticality.MEDIUM
    )
    hourly_downtime_cost = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("150.00")
    )
    notes = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["machine_id"]

    def __str__(self):
        return f"{self.machine_id} — {self.name}"


class Breakdown(models.Model):
    class Priority(models.TextChoices):
        LOW = "LOW", "Low"
        MEDIUM = "MEDIUM", "Medium"
        HIGH = "HIGH", "High"
        CRITICAL = "CRITICAL", "Critical"

    class Status(models.TextChoices):
        OPEN = "OPEN", "Open"
        ASSIGNED = "ASSIGNED", "Assigned"
        IN_PROGRESS = "IN_PROGRESS", "In Progress"
        RESOLVED = "RESOLVED", "Resolved"
        CLOSED = "CLOSED", "Closed"

    ticket_number = models.CharField(max_length=30, unique=True, blank=True)
    machine = models.ForeignKey(
        Machine, on_delete=models.CASCADE, related_name="breakdowns"
    )
    reported_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        related_name="reported_breakdowns",
    )
    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="assigned_breakdowns",
    )
    title = models.CharField(max_length=180)
    description = models.TextField()
    priority = models.CharField(
        max_length=20, choices=Priority.choices, default=Priority.MEDIUM
    )
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.OPEN
    )
    reported_at = models.DateTimeField(default=timezone.now)
    started_at = models.DateTimeField(null=True, blank=True)
    resolved_at = models.DateTimeField(null=True, blank=True)
    downtime_hours = models.DecimalField(
        max_digits=8, decimal_places=2, default=Decimal("0.00")
    )
    root_cause = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-reported_at", "-id"]

    def save(self, *args, **kwargs):
        if not self.ticket_number:
            year = timezone.now().year
            last = Breakdown.objects.order_by("-id").first()
            next_num = (last.id + 1) if last else 1
            candidate = f"BRK-{year}-{next_num:04d}"
            while Breakdown.objects.filter(ticket_number=candidate).exists():
                next_num += 1
                candidate = f"BRK-{year}-{next_num:04d}"
            self.ticket_number = candidate
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.ticket_number} ({self.machine.machine_id})"


class MaintenanceSchedule(models.Model):
    class Frequency(models.TextChoices):
        WEEKLY = "WEEKLY", "Weekly"
        MONTHLY = "MONTHLY", "Monthly"
        QUARTERLY = "QUARTERLY", "Quarterly"
        SEMI_ANNUAL = "SEMI_ANNUAL", "Semi-Annual"
        ANNUAL = "ANNUAL", "Annual"
        ONE_TIME = "ONE_TIME", "One-Time"

    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        UPCOMING = "UPCOMING", "Upcoming"
        OVERDUE = "OVERDUE", "Overdue"
        COMPLETED = "COMPLETED", "Completed"
        CANCELLED = "CANCELLED", "Cancelled"

    machine = models.ForeignKey(
        Machine, on_delete=models.CASCADE, related_name="maintenance_schedules"
    )
    assigned_to = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="maintenance_tasks",
    )
    title = models.CharField(max_length=180)
    description = models.TextField(blank=True, default="")
    frequency = models.CharField(
        max_length=20, choices=Frequency.choices, default=Frequency.MONTHLY
    )
    next_due_date = models.DateField()
    last_completed_date = models.DateField(null=True, blank=True)
    estimated_duration_hours = models.DecimalField(
        max_digits=6, decimal_places=2, default=Decimal("2.00")
    )
    estimated_cost = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00")
    )
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.PENDING
    )
    completed_at = models.DateTimeField(null=True, blank=True)
    completion_notes = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["next_due_date", "id"]

    @property
    def computed_status(self):
        if self.status in (self.Status.COMPLETED, self.Status.CANCELLED):
            return self.status
        today = timezone.localdate()
        if self.next_due_date < today:
            return self.Status.OVERDUE
        if (self.next_due_date - today).days <= 7:
            return self.Status.UPCOMING
        return self.Status.PENDING

    def __str__(self):
        return f"{self.title} — {self.machine.machine_id} (due {self.next_due_date})"


class SparePart(models.Model):
    part_number = models.CharField(max_length=40, unique=True)
    name = models.CharField(max_length=150)
    category = models.CharField(max_length=80)
    description = models.TextField(blank=True, default="")
    supplier = models.CharField(max_length=120, blank=True, default="")
    unit_cost = models.DecimalField(max_digits=10, decimal_places=2)
    unit = models.CharField(max_length=30, default="pcs")
    location_bin = models.CharField(max_length=60, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["part_number"]

    def __str__(self):
        return f"{self.part_number} — {self.name}"


class Inventory(models.Model):
    spare_part = models.OneToOneField(
        SparePart, on_delete=models.CASCADE, related_name="inventory"
    )
    quantity_available = models.PositiveIntegerField(default=0)
    reorder_level = models.PositiveIntegerField(default=5)
    max_stock_level = models.PositiveIntegerField(default=100)
    last_restocked_at = models.DateTimeField(null=True, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name_plural = "Inventories"

    @property
    def is_low_stock(self):
        return self.quantity_available <= self.reorder_level

    @property
    def stock_value(self):
        return self.quantity_available * self.spare_part.unit_cost

    def __str__(self):
        return f"{self.spare_part.part_number}: {self.quantity_available} {self.spare_part.unit}"


class WorkOrder(models.Model):
    class WorkType(models.TextChoices):
        CORRECTIVE = "CORRECTIVE", "Corrective (Breakdown)"
        PREVENTIVE = "PREVENTIVE", "Preventive"
        INSPECTION = "INSPECTION", "Inspection"

    class Priority(models.TextChoices):
        LOW = "LOW", "Low"
        MEDIUM = "MEDIUM", "Medium"
        HIGH = "HIGH", "High"
        CRITICAL = "CRITICAL", "Critical"

    class Status(models.TextChoices):
        OPEN = "OPEN", "Open"
        ASSIGNED = "ASSIGNED", "Assigned"
        IN_PROGRESS = "IN_PROGRESS", "In Progress"
        WAITING_PARTS = "WAITING_PARTS", "Waiting for Parts"
        COMPLETED = "COMPLETED", "Completed"
        CANCELLED = "CANCELLED", "Cancelled"

    order_number = models.CharField(max_length=30, unique=True, blank=True)
    machine = models.ForeignKey(
        Machine, on_delete=models.CASCADE, related_name="work_orders"
    )
    breakdown = models.ForeignKey(
        Breakdown,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="work_orders",
    )
    maintenance_schedule = models.ForeignKey(
        MaintenanceSchedule,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="work_orders",
    )
    assigned_engineer = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="work_orders",
    )
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="created_work_orders",
    )
    title = models.CharField(max_length=180)
    description = models.TextField(blank=True, default="")
    diagnosis = models.TextField(blank=True, default="")
    work_type = models.CharField(
        max_length=20, choices=WorkType.choices, default=WorkType.CORRECTIVE
    )
    priority = models.CharField(
        max_length=20, choices=Priority.choices, default=Priority.MEDIUM
    )
    status = models.CharField(
        max_length=20, choices=Status.choices, default=Status.OPEN
    )
    labor_hours = models.DecimalField(
        max_digits=8, decimal_places=2, default=Decimal("0.00")
    )
    labor_cost = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00")
    )
    parts_cost = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00")
    )
    total_cost = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00")
    )
    due_date = models.DateField(null=True, blank=True)
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def recalculate_costs(self, save=True):
        parts_total = sum(
            (
                item.quantity_used * item.unit_cost_at_use
                for item in WorkOrderPart.objects.filter(work_order_id=self.pk)
            ),
            Decimal("0.00"),
        )
        self.parts_cost = parts_total
        self.total_cost = (self.labor_cost or Decimal("0.00")) + parts_total
        if save:
            self.save(update_fields=["parts_cost", "total_cost", "updated_at"])

    def save(self, *args, **kwargs):
        if not self.order_number:
            year = timezone.now().year
            last = WorkOrder.objects.order_by("-id").first()
            next_num = (last.id + 1) if last else 1
            candidate = f"WO-{year}-{next_num:04d}"
            while WorkOrder.objects.filter(order_number=candidate).exists():
                next_num += 1
                candidate = f"WO-{year}-{next_num:04d}"
            self.order_number = candidate
        self.total_cost = (self.labor_cost or Decimal("0.00")) + (
            self.parts_cost or Decimal("0.00")
        )
        super().save(*args, **kwargs)

    def __str__(self):
        return f"{self.order_number} — {self.title}"


class WorkOrderPart(models.Model):
    work_order = models.ForeignKey(
        WorkOrder, on_delete=models.CASCADE, related_name="used_parts"
    )
    spare_part = models.ForeignKey(
        SparePart, on_delete=models.PROTECT, related_name="work_order_usages"
    )
    quantity_used = models.PositiveIntegerField()
    unit_cost_at_use = models.DecimalField(max_digits=10, decimal_places=2)
    added_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
    )
    added_at = models.DateTimeField(auto_now_add=True)

    @property
    def line_total(self):
        return self.quantity_used * self.unit_cost_at_use

    def __str__(self):
        return f"{self.work_order.order_number}: {self.spare_part.part_number} x{self.quantity_used}"


class RepairHistory(models.Model):
    class RepairType(models.TextChoices):
        BREAKDOWN_REPAIR = "BREAKDOWN_REPAIR", "Breakdown Repair"
        PREVENTIVE_MAINTENANCE = "PREVENTIVE_MAINTENANCE", "Preventive Maintenance"
        INSPECTION = "INSPECTION", "Inspection"

    machine = models.ForeignKey(
        Machine, on_delete=models.CASCADE, related_name="repair_history"
    )
    breakdown = models.ForeignKey(
        Breakdown, on_delete=models.SET_NULL, null=True, blank=True, related_name="history_entries"
    )
    work_order = models.ForeignKey(
        WorkOrder, on_delete=models.SET_NULL, null=True, blank=True, related_name="history_entries"
    )
    maintenance_schedule = models.ForeignKey(
        MaintenanceSchedule,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="history_entries",
    )
    performed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="repairs_performed",
    )
    repair_type = models.CharField(
        max_length=30, choices=RepairType.choices, default=RepairType.BREAKDOWN_REPAIR
    )
    summary = models.CharField(max_length=255)
    root_cause = models.TextField(blank=True, default="")
    parts_used_summary = models.TextField(blank=True, default="")
    downtime_hours = models.DecimalField(
        max_digits=8, decimal_places=2, default=Decimal("0.00")
    )
    labor_cost = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00")
    )
    parts_cost = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00")
    )
    total_cost = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00")
    )
    completed_at = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ["-completed_at", "-id"]
        verbose_name_plural = "Repair Histories"

    def __str__(self):
        return f"{self.machine.machine_id} — {self.summary}"


class Notification(models.Model):
    class Category(models.TextChoices):
        BREAKDOWN = "BREAKDOWN", "Breakdown"
        MAINTENANCE = "MAINTENANCE", "Preventive Maintenance"
        INVENTORY = "INVENTORY", "Inventory"
        WORK_ORDER = "WORK_ORDER", "Work Order"

    class Severity(models.TextChoices):
        INFO = "INFO", "Info"
        WARNING = "WARNING", "Warning"
        CRITICAL = "CRITICAL", "Critical"

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="notifications",
    )
    category = models.CharField(
        max_length=20, choices=Category.choices, default=Category.BREAKDOWN
    )
    severity = models.CharField(
        max_length=20, choices=Severity.choices, default=Severity.INFO
    )
    title = models.CharField(max_length=160)
    message = models.TextField()
    is_read = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at", "-id"]

    def __str__(self):
        return f"[{self.severity}] {self.title}"
