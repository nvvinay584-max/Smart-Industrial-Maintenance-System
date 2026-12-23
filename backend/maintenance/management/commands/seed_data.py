from datetime import date, timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone

from maintenance.models import (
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


class Command(BaseCommand):
    help = "Seed TorqCMMS with realistic factory demo data (idempotent)."

    def handle(self, *args, **options):
        if Machine.objects.exists():
            self.stdout.write(
                self.style.WARNING("Database already contains machines. Skipping seed.")
            )
            return

        now = timezone.now()
        today = timezone.localdate()

        with transaction.atomic():
            # 1. Users & Roles
            manager = self._make_user(
                "manager", "manager123", "Rajesh", "Kulkarni",
                "manager@torqcmms.local", UserProfile.Role.MANAGER,
                "Plant Operations", "+1-555-0101", is_staff=True, is_superuser=True,
            )
            engineer1 = self._make_user(
                "engineer", "engineer123", "Elena", "Rostova",
                "elena@torqcmms.local", UserProfile.Role.ENGINEER,
                "Mechanical Engineering", "+1-555-0102",
            )
            engineer2 = self._make_user(
                "priya", "engineer123", "Priya", "Nair",
                "priya@torqcmms.local", UserProfile.Role.ENGINEER,
                "Electrical & Controls", "+1-555-0103",
            )
            tech1 = self._make_user(
                "technician", "tech123", "Marcus", "Vance",
                "marcus@torqcmms.local", UserProfile.Role.TECHNICIAN,
                "Shop Floor Line A", "+1-555-0104",
            )
            tech2 = self._make_user(
                "sam", "tech123", "Sam", "Patel",
                "sam@torqcmms.local", UserProfile.Role.TECHNICIAN,
                "Shop Floor Line B", "+1-555-0105",
            )

            # 2. 20 Industrial Machines
            machines_data = [
                ("MCH-001", "CNC Milling Center #1", "SN-CNC-88401", "CNC", "Bay A - Line 1", "Haas", "VF-4SS", date(2021, 3, 15), "ACTIVE", "CRITICAL", "420.00"),
                ("MCH-002", "CNC Milling Center #2", "SN-CNC-88402", "CNC", "Bay A - Line 1", "Haas", "VF-4SS", date(2021, 4, 2), "BREAKDOWN", "CRITICAL", "420.00"),
                ("MCH-003", "5-Axis CNC Lathe", "SN-CNC-90112", "CNC", "Bay A - Line 2", "DMG Mori", "NLX-2500", date(2022, 1, 18), "ACTIVE", "HIGH", "380.00"),
                ("MCH-004", "Hydraulic Press 250T", "SN-HYD-33210", "Hydraulic", "Bay B - Line 1", "Schuler", "HP-250", date(2019, 7, 11), "UNDER_MAINTENANCE", "CRITICAL", "510.00"),
                ("MCH-005", "Hydraulic Press 150T", "SN-HYD-33215", "Hydraulic", "Bay B - Line 1", "Schuler", "HP-150", date(2020, 2, 24), "ACTIVE", "HIGH", "340.00"),
                ("MCH-006", "Rotary Screw Compressor #1", "SN-PNE-44001", "Pneumatic", "Utility Room", "Atlas Copco", "GA-90", date(2020, 5, 9), "ACTIVE", "CRITICAL", "480.00"),
                ("MCH-007", "Rotary Screw Compressor #2", "SN-PNE-44002", "Pneumatic", "Utility Room", "Atlas Copco", "GA-75", date(2022, 8, 14), "ACTIVE", "HIGH", "390.00"),
                ("MCH-008", "Robotic Welding Cell #1", "SN-ROB-71021", "Robotics", "Bay C - Line 1", "FANUC", "ARC Mate 120iD", date(2022, 11, 3), "ACTIVE", "CRITICAL", "460.00"),
                ("MCH-009", "Robotic Welding Cell #2", "SN-ROB-71022", "Robotics", "Bay C - Line 1", "FANUC", "ARC Mate 120iD", date(2022, 11, 19), "ACTIVE", "HIGH", "410.00"),
                ("MCH-010", "Laser Cutting System", "SN-CNC-55109", "CNC", "Bay A - Line 3", "Trumpf", "TruLaser 3030", date(2021, 9, 28), "ACTIVE", "CRITICAL", "540.00"),
                ("MCH-011", "Main Assembly Conveyor A", "SN-CNV-12041", "Conveyor", "Bay D - Line 1", "Dorner", "3200 Series", date(2019, 10, 12), "BREAKDOWN", "HIGH", "310.00"),
                ("MCH-012", "Overhead Packaging Conveyor B", "SN-CNV-12042", "Conveyor", "Bay D - Line 2", "Dorner", "2200 Series", date(2020, 12, 5), "ACTIVE", "MEDIUM", "220.00"),
                ("MCH-013", "Automated Palletizer", "SN-PKG-60911", "Packaging", "Bay E - Dispatch", "KUKA", "KR 470 PA", date(2023, 2, 14), "ACTIVE", "HIGH", "290.00"),
                ("MCH-014", "Carton Sealing Machine", "SN-PKG-60915", "Packaging", "Bay E - Dispatch", "3M-Matic", "800r", date(2021, 6, 30), "ACTIVE", "MEDIUM", "140.00"),
                ("MCH-015", "Industrial Chiller Unit", "SN-HVC-20501", "HVAC", "Roof Deck", "Trane", "CGAM-120", date(2018, 8, 22), "ACTIVE", "HIGH", "260.00"),
                ("MCH-016", "Air Handling Unit #2", "SN-HVC-20508", "HVAC", "Bay B - Mezzanine", "Carrier", "39M-08", date(2019, 4, 17), "ACTIVE", "LOW", "120.00"),
                ("MCH-017", "Surface Grinding Machine", "SN-CNC-88920", "CNC", "Bay A - Line 2", "Okamoto", "ACC-1224", date(2020, 3, 19), "ACTIVE", "MEDIUM", "210.00"),
                ("MCH-018", "Powder Coating Booth", "SN-PNT-30114", "Surface Finishing", "Bay F - Coating", "Nordson", "ColorMax 3", date(2021, 11, 29), "ACTIVE", "HIGH", "320.00"),
                ("MCH-019", "Induction Hardening Furnace", "SN-HTR-99104", "Thermal", "Bay F - Heat Treat", "Inductotherm", "Power-Trak", date(2019, 1, 25), "UNDER_MAINTENANCE", "CRITICAL", "490.00"),
                ("MCH-020", "Coordinate Measuring Machine", "SN-QAC-77008", "Quality Lab", "QC Lab 1", "Zeiss", "CONTURA G2", date(2023, 5, 11), "ACTIVE", "HIGH", "275.00"),
            ]
            machines = {}
            for row in machines_data:
                m = Machine.objects.create(
                    machine_id=row[0], name=row[1], serial_number=row[2],
                    category=row[3], location=row[4], manufacturer=row[5],
                    model_number=row[6], installation_date=row[7], status=row[8],
                    criticality=row[9], hourly_downtime_cost=Decimal(row[10]),
                )
                machines[row[0]] = m

            # 3. Spare Parts & Inventory (4 deliberately low stock for alerts!)
            parts_data = [
                ("SP-BRG-101", "SKF Deep Groove Bearing 6208", "Bearings", "Precision steel ball bearing", "SKF Industrial", "42.50", "pcs", "Rack A-01", 3, 8, 40),
                ("SP-BLT-204", "Heavy Duty V-Belt B-68", "Belts & Drives", "Reinforced conveyor drive belt", "Gates Corp", "28.00", "pcs", "Rack A-04", 2, 6, 30),
                ("SP-HYD-310", "Hydraulic Hose Assembly 1200mm", "Hydraulics", "High-pressure 350 bar braided hose", "Parker Hannifin", "115.00", "pcs", "Rack B-02", 14, 6, 25),
                ("SP-OIL-401", "ISO VG 46 Hydraulic Oil", "Lubricants", "Anti-wear industrial hydraulic fluid", "Shell Tellus", "18.50", "liters", "Drum Bay C-01", 120, 40, 200),
                ("SP-FLT-502", "Compressor Air Filter Element", "Filters", "High-efficiency intake filter", "Atlas Copco", "64.00", "pcs", "Rack C-03", 4, 5, 20),
                ("SP-SNS-601", "Inductive Proximity Sensor M12", "Electrical", "24V DC NPN shielded sensor", "Omron", "54.00", "pcs", "Cabinet E-02", 18, 6, 35),
                ("SP-RLY-615", "24V Safety Relay Module", "Electrical", "Dual-channel emergency stop relay", "Siemens", "138.00", "pcs", "Cabinet E-04", 9, 4, 15),
                ("SP-NOZ-701", "Laser Cutting Nozzle 1.5mm", "Consumables", "Copper conical nozzle", "Trumpf", "22.00", "pcs", "Drawer F-01", 32, 12, 80),
                ("SP-WLD-710", "MIG Contact Tip 1.0mm", "Consumables", "Heavy-duty copper alloy contact tip", "Lincoln Electric", "4.80", "pcs", "Drawer F-03", 65, 25, 150),
                ("SP-SEL-802", "Spindle Shaft Mechanical Seal", "Seals", "Viton high-temp rotary seal", "Freudenberg", "86.00", "sets", "Rack B-06", 2, 5, 18),
                ("SP-CLN-810", "CNC Coolant Pump Impeller", "Pumps", "Corrosion-resistant steel impeller", "Grundfos", "145.00", "pcs", "Rack D-02", 7, 3, 12),
                ("SP-FUS-901", "Industrial Ceramic Fuse 32A", "Electrical", "600V fast-acting fuse", "Bussmann", "12.50", "pcs", "Cabinet E-01", 28, 10, 60),
                ("SP-THM-920", "Thermocouple Probe Type K", "Sensors", "High-temp furnace sensor 1200C", "Honeywell", "92.00", "pcs", "Cabinet E-05", 6, 4, 16),
                ("SP-VAL-330", "Proportional Solenoid Valve", "Hydraulics", "24V DC directional control valve", "Bosch Rexroth", "310.00", "pcs", "Rack B-04", 5, 2, 10),
            ]
            parts = {}
            for p in parts_data:
                sp = SparePart.objects.create(
                    part_number=p[0], name=p[1], category=p[2], description=p[3],
                    supplier=p[4], unit_cost=Decimal(p[5]), unit=p[6], location_bin=p[7],
                )
                Inventory.objects.create(
                    spare_part=sp,
                    quantity_available=p[8],
                    reorder_level=p[9],
                    max_stock_level=p[10],
                    last_restocked_at=now - timedelta(days=14),
                )
                parts[p[0]] = sp

            # 4. Historical Resolved Breakdowns + Work Orders + Repair History (6-month analytics!)
            historical = [
                (155, "MCH-002", tech1, engineer1, "Spindle bearing overheating", "Temperature spiked above 88C during high-RPM milling.", "HIGH", Decimal("5.50"), "Worn deep groove bearing caused excessive friction.", [("SP-BRG-101", 2), ("SP-SEL-802", 1)], Decimal("4.5"), Decimal("360.00")),
                (132, "MCH-011", tech2, engineer1, "Conveyor belt slippage", "Main assembly belt slipping under peak pallet load.", "MEDIUM", Decimal("3.00"), "Elongated V-belt tension drop.", [("SP-BLT-204", 2)], Decimal("2.5"), Decimal("195.00")),
                (110, "MCH-004", tech1, engineer2, "Pressure drop on main ram", "Hydraulic press failed to reach 250T clamping pressure.", "CRITICAL", Decimal("6.50"), "Pin-hole leak in high-pressure hose assembly.", [("SP-HYD-310", 1), ("SP-OIL-401", 15)], Decimal("5.0"), Decimal("440.00")),
                (88, "MCH-002", tech2, engineer1, "Coolant circulation failure", "Low coolant alarm triggered mid-cycle.", "HIGH", Decimal("4.00"), "Clogged impeller blades reduced pump pressure.", [("SP-CLN-810", 1)], Decimal("3.0"), Decimal("240.00")),
                (70, "MCH-010", tech1, engineer2, "Beam alignment fault", "Edge burrs detected on 6mm stainless sheet cuts.", "HIGH", Decimal("3.50"), "Damaged copper cutting nozzle after slag splash.", [("SP-NOZ-701", 3)], Decimal("2.5"), Decimal("210.00")),
                (52, "MCH-006", tech2, engineer1, "Compressor high discharge temp", "Outlet air reached 104C before auto-throttle.", "HIGH", Decimal("4.25"), "Saturated intake air filter restricted airflow.", [("SP-FLT-502", 2)], Decimal("3.0"), Decimal("225.00")),
                (38, "MCH-004", tech1, engineer2, "E-stop safety circuit trip", "Machine halted intermittently on cycle start.", "CRITICAL", Decimal("5.00"), "Faulty dual-channel safety relay contacts.", [("SP-RLY-615", 1), ("SP-FUS-901", 2)], Decimal("4.0"), Decimal("340.00")),
                (21, "MCH-011", tech2, engineer1, "Photo-eye stop misfire", "Conveyor stopped randomly at station #3.", "MEDIUM", Decimal("2.25"), "Damaged proximity sensor wiring.", [("SP-SNS-601", 2)], Decimal("2.0"), Decimal("160.00")),
                (9, "MCH-008", tech1, engineer2, "Arc instability on weld seam", "Porosity detected on batch #402 steel brackets.", "MEDIUM", Decimal("2.00"), "Worn MIG contact tips and spatter buildup.", [("SP-WLD-710", 6)], Decimal("1.5"), Decimal("120.00")),
            ]

            for days_ago, m_code, rep_by, eng, title, desc, prio, dt_hrs, root_cause, used_list, lab_hrs, lab_cost in historical:
                rep_time = now - timedelta(days=days_ago)
                res_time = rep_time + timedelta(hours=float(dt_hrs))
                bd = Breakdown.objects.create(
                    machine=machines[m_code],
                    reported_by=rep_by,
                    assigned_to=eng,
                    title=title,
                    description=desc,
                    priority=prio,
                    status=Breakdown.Status.RESOLVED,
                    reported_at=rep_time,
                    started_at=rep_time + timedelta(minutes=25),
                    resolved_at=res_time,
                    downtime_hours=dt_hrs,
                    root_cause=root_cause,
                )
                wo = WorkOrder.objects.create(
                    machine=machines[m_code],
                    breakdown=bd,
                    assigned_engineer=eng,
                    created_by=manager,
                    title=f"Repair: {title}",
                    description=desc,
                    diagnosis=root_cause,
                    work_type=WorkOrder.WorkType.CORRECTIVE,
                    priority=prio,
                    status=WorkOrder.Status.COMPLETED,
                    labor_hours=lab_hrs,
                    labor_cost=lab_cost,
                    due_date=res_time.date(),
                    started_at=rep_time + timedelta(minutes=25),
                    completed_at=res_time,
                )
                summary_parts = []
                for p_code, qty in used_list:
                    sp = parts[p_code]
                    WorkOrderPart.objects.create(
                        work_order=wo,
                        spare_part=sp,
                        quantity_used=qty,
                        unit_cost_at_use=sp.unit_cost,
                        added_by=eng,
                    )
                    summary_parts.append(f"{sp.name} x{qty}")
                wo.recalculate_costs()
                RepairHistory.objects.create(
                    machine=machines[m_code],
                    breakdown=bd,
                    work_order=wo,
                    performed_by=eng,
                    repair_type=RepairHistory.RepairType.BREAKDOWN_REPAIR,
                    summary=wo.title,
                    root_cause=root_cause,
                    parts_used_summary=", ".join(summary_parts),
                    downtime_hours=dt_hrs,
                    labor_cost=wo.labor_cost,
                    parts_cost=wo.parts_cost,
                    total_cost=wo.total_cost,
                    completed_at=res_time,
                )

            # 5. Active Open / In-Progress Breakdowns & Work Orders (matches machine statuses!)
            bd_active1 = Breakdown.objects.create(
                machine=machines["MCH-002"],
                reported_by=tech1,
                title="Spindle vibration alarm E-412",
                description="Abnormal grinding noise and vibration alarm triggered during aluminum finishing pass. Machine halted for safety.",
                priority=Breakdown.Priority.CRITICAL,
                status=Breakdown.Status.OPEN,
                reported_at=now - timedelta(hours=2),
            )
            bd_active2 = Breakdown.objects.create(
                machine=machines["MCH-011"],
                reported_by=tech2,
                assigned_to=engineer1,
                title="Drive motor belt snapped",
                description="Secondary conveyor drive belt snapped causing Line 1 backup. Production rerouted.",
                priority=Breakdown.Priority.HIGH,
                status=Breakdown.Status.ASSIGNED,
                reported_at=now - timedelta(hours=4),
            )
            WorkOrder.objects.create(
                machine=machines["MCH-011"],
                breakdown=bd_active2,
                assigned_engineer=engineer1,
                created_by=manager,
                title="Repair: Drive motor belt snapped",
                description="Inspect pulley alignment, install new V-belt B-68, and test tension under load.",
                work_type=WorkOrder.WorkType.CORRECTIVE,
                priority=WorkOrder.Priority.HIGH,
                status=WorkOrder.Status.ASSIGNED,
                due_date=today,
            )

            bd_active3 = Breakdown.objects.create(
                machine=machines["MCH-004"],
                reported_by=tech1,
                assigned_to=engineer2,
                title="Solenoid valve slow response",
                description="Ram return stroke delayed by 1.8 seconds, causing cycle time drop.",
                priority=Breakdown.Priority.HIGH,
                status=Breakdown.Status.IN_PROGRESS,
                reported_at=now - timedelta(hours=7),
                started_at=now - timedelta(hours=5),
            )
            wo_active3 = WorkOrder.objects.create(
                machine=machines["MCH-004"],
                breakdown=bd_active3,
                assigned_engineer=engineer2,
                created_by=manager,
                title="Repair: Solenoid valve slow response",
                description="Replace proportional solenoid valve and flush hydraulic pilot line.",
                diagnosis="Coil resistance out of spec; replacement part staged.",
                work_type=WorkOrder.WorkType.CORRECTIVE,
                priority=Breakdown.Priority.HIGH,
                status=WorkOrder.Status.IN_PROGRESS,
                labor_hours=Decimal("2.0"),
                labor_cost=Decimal("180.00"),
                due_date=today,
                started_at=now - timedelta(hours=5),
            )
            WorkOrderPart.objects.create(
                work_order=wo_active3,
                spare_part=parts["SP-OIL-401"],
                quantity_used=5,
                unit_cost_at_use=parts["SP-OIL-401"].unit_cost,
                added_by=engineer2,
            )
            wo_active3.recalculate_costs()

            WorkOrder.objects.create(
                machine=machines["MCH-019"],
                assigned_engineer=engineer2,
                created_by=manager,
                title="Annual thermocouple calibration",
                description="Verify zone 1–4 furnace probes against NIST reference standard.",
                work_type=WorkOrder.WorkType.PREVENTIVE,
                priority=WorkOrder.Priority.MEDIUM,
                status=WorkOrder.Status.IN_PROGRESS,
                labor_hours=Decimal("3.0"),
                labor_cost=Decimal("250.00"),
                due_date=today + timedelta(days=1),
                started_at=now - timedelta(hours=3),
            )

            # 6. Preventive Maintenance Schedules (Overdue, Upcoming, Pending, Completed)
            pm_rows = [
                ("MCH-001", engineer1, "Spindle lubrication & coolant check", "WEEKLY", today - timedelta(days=2), "1.50", "110.00", "PENDING"),
                ("MCH-006", engineer1, "Air filter replacement & oil sampling", "MONTHLY", today + timedelta(days=2), "2.50", "185.00", "PENDING"),
                ("MCH-008", engineer2, "Robot joint grease & cable inspection", "QUARTERLY", today + timedelta(days=4), "4.00", "320.00", "PENDING"),
                ("MCH-010", engineer2, "Optics mirror cleaning & nozzle check", "MONTHLY", today + timedelta(days=6), "2.00", "160.00", "PENDING"),
                ("MCH-005", engineer1, "Hydraulic fluid pressure relief test", "QUARTERLY", today + timedelta(days=14), "3.00", "240.00", "PENDING"),
                ("MCH-015", engineer1, "Condenser coil wash & refrigerant check", "SEMI_ANNUAL", today + timedelta(days=22), "3.50", "275.00", "PENDING"),
                ("MCH-020", engineer2, "CMM laser probe accuracy verification", "ANNUAL", today + timedelta(days=30), "5.00", "450.00", "PENDING"),
                ("MCH-013", tech1, "Safety light curtain alignment test", "MONTHLY", today - timedelta(days=1), "1.00", "85.00", "PENDING"),
                ("MCH-003", engineer1, "Chuck jaw wear & backlash calibration", "MONTHLY", today - timedelta(days=10), "2.00", "175.00", "COMPLETED"),
            ]
            for m_code, eng, title, freq, due, hrs, cost, st in pm_rows:
                pm = MaintenanceSchedule.objects.create(
                    machine=machines[m_code],
                    assigned_to=eng,
                    title=title,
                    description=f"Standard preventive maintenance checklist for {machines[m_code].name}.",
                    frequency=freq,
                    next_due_date=due,
                    last_completed_date=today - timedelta(days=30) if st == "PENDING" else today - timedelta(days=10),
                    estimated_duration_hours=Decimal(hrs),
                    estimated_cost=Decimal(cost),
                    status=st,
                )
                if st == "COMPLETED":
                    RepairHistory.objects.create(
                        machine=machines[m_code],
                        maintenance_schedule=pm,
                        performed_by=eng,
                        repair_type=RepairHistory.RepairType.PREVENTIVE_MAINTENANCE,
                        summary=f"PM: {title}",
                        root_cause="Routine calibration verified within ±0.005mm tolerance.",
                        parts_used_summary="Standard PM consumables",
                        downtime_hours=Decimal("0.00"),
                        labor_cost=Decimal(cost),
                        parts_cost=Decimal("0.00"),
                        total_cost=Decimal(cost),
                        completed_at=now - timedelta(days=10),
                    )

            # 7. Notifications
            Notification.objects.bulk_create(
                [
                    Notification(
                        user=manager,
                        category=Notification.Category.BREAKDOWN,
                        severity=Notification.Severity.CRITICAL,
                        title=f"New Breakdown: {bd_active1.ticket_number}",
                        message="MCH-002 (CNC Milling Center #2) — Spindle vibration alarm E-412 [Critical priority]",
                    ),
                    Notification(
                        user=manager,
                        category=Notification.Category.INVENTORY,
                        severity=Notification.Severity.WARNING,
                        title="Low Stock: SP-BRG-101",
                        message="SKF Deep Groove Bearing 6208 is at 3 pcs (reorder level: 8).",
                    ),
                    Notification(
                        user=manager,
                        category=Notification.Category.INVENTORY,
                        severity=Notification.Severity.WARNING,
                        title="Low Stock: SP-BLT-204",
                        message="Heavy Duty V-Belt B-68 is at 2 pcs (reorder level: 6).",
                    ),
                    Notification(
                        user=manager,
                        category=Notification.Category.MAINTENANCE,
                        severity=Notification.Severity.CRITICAL,
                        title="Overdue PM: MCH-001",
                        message="Spindle lubrication & coolant check is 2 days overdue.",
                    ),
                    Notification(
                        user=engineer1,
                        category=Notification.Category.WORK_ORDER,
                        severity=Notification.Severity.INFO,
                        title="Assigned Work Order: MCH-011",
                        message="You were assigned to repair MCH-011 Drive motor belt snapped.",
                    ),
                ]
            )

        self.stdout.write(
            self.style.SUCCESS(
                "Successfully seeded TorqCMMS: 20 machines, 5 users, 14 spare parts, "
                "12 breakdowns, 9 PM schedules, repair history & notifications."
            )
        )

    def _make_user(
        self, username, password, first, last, email, role, dept, phone,
        is_staff=False, is_superuser=False,
    ):
        user, created = User.objects.get_or_create(
            username=username,
            defaults={
                "first_name": first,
                "last_name": last,
                "email": email,
                "is_staff": is_staff,
                "is_superuser": is_superuser,
            },
        )
        if created:
            user.set_password(password)
            user.save()
        UserProfile.objects.get_or_create(
            user=user,
            defaults={"role": role, "department": dept, "phone": phone},
        )
        return user
