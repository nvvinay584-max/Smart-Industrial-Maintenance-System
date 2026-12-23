from datetime import date, timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from maintenance.models import (
    Breakdown,
    Inventory,
    Machine,
    MaintenanceSchedule,
    RepairHistory,
    SparePart,
    UserProfile,
    WorkOrder,
)

User = get_user_model()


class MaintenanceWorkflowTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.manager = User.objects.create_user(
            username="mgr", password="password123", first_name="Rajesh"
        )
        UserProfile.objects.create(user=self.manager, role=UserProfile.Role.MANAGER)

        self.engineer = User.objects.create_user(
            username="eng", password="password123", first_name="Elena"
        )
        UserProfile.objects.create(user=self.engineer, role=UserProfile.Role.ENGINEER)

        self.tech = User.objects.create_user(
            username="tech", password="password123", first_name="Marcus"
        )
        UserProfile.objects.create(user=self.tech, role=UserProfile.Role.TECHNICIAN)

        self.machine = Machine.objects.create(
            machine_id="MCH-T01",
            name="Test CNC Mill",
            serial_number="SN-TEST-001",
            category="CNC",
            location="Bay A",
            installation_date=date.today() - timedelta(days=365),
            status=Machine.Status.ACTIVE,
            hourly_downtime_cost=Decimal("400.00"),
        )
        self.part = SparePart.objects.create(
            part_number="SP-T01",
            name="Test Bearing",
            category="Bearings",
            unit_cost=Decimal("50.00"),
            unit="pcs",
        )
        self.inv = Inventory.objects.create(
            spare_part=self.part,
            quantity_available=5,
            reorder_level=3,
            max_stock_level=20,
        )

    def _auth(self, user):
        self.client.force_authenticate(user=user)

    def test_unauthenticated_requests_rejected(self):
        res = self.client.get("/api/machines/")
        self.assertEqual(res.status_code, 401)

    def test_login_returns_token_and_role(self):
        res = self.client.post(
            "/api/auth/login/", {"username": "mgr", "password": "password123"}
        )
        self.assertEqual(res.status_code, 200)
        self.assertIn("token", res.data)
        self.assertEqual(res.data["user"]["role"], "MANAGER")

    def test_complete_breakdown_to_repair_workflow_with_atomic_inventory(self):
        # 1. Technician reports breakdown -> machine status becomes BREAKDOWN
        self._auth(self.tech)
        res = self.client.post(
            "/api/breakdowns/",
            {
                "machine": self.machine.id,
                "title": "Spindle seizure",
                "description": "Stopped mid-operation.",
                "priority": "CRITICAL",
            },
        )
        self.assertEqual(res.status_code, 201)
        bd_id = res.data["id"]
        self.machine.refresh_from_db()
        self.assertEqual(self.machine.status, Machine.Status.BREAKDOWN)

        # 2. Manager assigns engineer -> auto-generates WorkOrder
        self._auth(self.manager)
        res = self.client.post(
            f"/api/breakdowns/{bd_id}/assign/",
            {"assigned_to": self.engineer.id, "priority": "CRITICAL"},
        )
        self.assertEqual(res.status_code, 200)
        wo_id = res.data["work_order"]["id"]
        self.assertEqual(res.data["breakdown"]["status"], "ASSIGNED")

        # 3. Engineer starts work order -> machine UNDER_MAINTENANCE
        self._auth(self.engineer)
        res = self.client.post(f"/api/work-orders/{wo_id}/start/")
        self.assertEqual(res.status_code, 200)
        self.machine.refresh_from_db()
        self.assertEqual(self.machine.status, Machine.Status.UNDER_MAINTENANCE)

        # 4. Insufficient stock check MUST fail atomically without altering inventory
        res = self.client.post(
            f"/api/work-orders/{wo_id}/add-part/",
            {"spare_part": self.part.id, "quantity": 99},
        )
        self.assertEqual(res.status_code, 400)
        self.inv.refresh_from_db()
        self.assertEqual(self.inv.quantity_available, 5)

        # 5. Valid part issuance decrements inventory & updates parts_cost
        res = self.client.post(
            f"/api/work-orders/{wo_id}/add-part/",
            {"spare_part": self.part.id, "quantity": 3},
        )
        self.assertEqual(res.status_code, 200)
        self.inv.refresh_from_db()
        self.assertEqual(self.inv.quantity_available, 2)
        self.assertEqual(Decimal(str(res.data["parts_cost"])), Decimal("150.00"))
        self.assertTrue(self.inv.is_low_stock)

        # 6. Complete repair -> resolves breakdown, restores machine ACTIVE, logs RepairHistory
        res = self.client.post(
            f"/api/work-orders/{wo_id}/complete/",
            {
                "diagnosis": "Replaced seized bearings.",
                "labor_hours": "2.5",
                "labor_cost": "200.00",
                "downtime_hours": "4.0",
            },
        )
        self.assertEqual(res.status_code, 200)
        self.machine.refresh_from_db()
        self.assertEqual(self.machine.status, Machine.Status.ACTIVE)

        bd = Breakdown.objects.get(pk=bd_id)
        self.assertEqual(bd.status, Breakdown.Status.RESOLVED)
        self.assertEqual(bd.downtime_hours, Decimal("4.00"))

        history = RepairHistory.objects.filter(work_order_id=wo_id).first()
        self.assertIsNotNone(history)
        self.assertEqual(history.total_cost, Decimal("350.00"))
        self.assertIn("Test Bearing x3", history.parts_used_summary)

    def test_remove_part_restores_inventory(self):
        self._auth(self.engineer)
        wo = WorkOrder.objects.create(
            machine=self.machine, title="Quick fix", created_by=self.engineer
        )
        res = self.client.post(
            f"/api/work-orders/{wo.id}/add-part/",
            {"spare_part": self.part.id, "quantity": 2},
        )
        self.assertEqual(res.status_code, 200)
        usage_id = res.data["used_parts"][0]["id"]
        self.inv.refresh_from_db()
        self.assertEqual(self.inv.quantity_available, 3)

        res = self.client.post(
            f"/api/work-orders/{wo.id}/remove-part/", {"usage_id": usage_id}
        )
        self.assertEqual(res.status_code, 200)
        self.inv.refresh_from_db()
        self.assertEqual(self.inv.quantity_available, 5)
        self.assertEqual(Decimal(str(res.data["parts_cost"])), Decimal("0.00"))

    def test_recurring_pm_completion_advances_due_date_and_logs_history(self):
        self._auth(self.engineer)
        pm = MaintenanceSchedule.objects.create(
            machine=self.machine,
            assigned_to=self.engineer,
            title="Monthly greasing",
            frequency=MaintenanceSchedule.Frequency.MONTHLY,
            next_due_date=date.today(),
            estimated_cost=Decimal("80.00"),
        )
        res = self.client.post(
            f"/api/maintenance-schedules/{pm.id}/complete/",
            {"completion_notes": "All bearings greased.", "actual_cost": "95.00"},
        )
        self.assertEqual(res.status_code, 200)
        pm.refresh_from_db()
        self.assertEqual(pm.next_due_date, date.today() + timedelta(days=30))
        self.assertEqual(pm.status, MaintenanceSchedule.Status.PENDING)
        self.assertEqual(
            RepairHistory.objects.filter(maintenance_schedule=pm).count(), 1
        )

    def test_dashboard_analytics_endpoint(self):
        self._auth(self.manager)
        res = self.client.get("/api/dashboard/analytics/")
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["kpis"]["total_machines"], 1)
        self.assertEqual(len(res.data["monthly_trends"]), 6)
