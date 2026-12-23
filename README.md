# TorqCMMS — Smart Industrial Maintenance Management System

A full-stack **Computerized Maintenance Management System (CMMS)** built to digitize factory asset operations — replacing manual Excel spreadsheets and paper registers with a centralized platform for **Factory Managers**, **Maintenance Engineers**, and **Technicians**.

Built strictly with **Python, Django, Django REST Framework, HTML, CSS, JavaScript, React.js, `.env`, `venv`, and Django's default SQLite SQL database** (with optional `DATABASE_URL` support for cloud PostgreSQL), ready for **Git/GitHub CI** and **Render** cloud deployment.

---

## Core Modules & End-to-End Business Workflow

1. **Machine Management** — Register machines with Machine ID, Serial Number, Category, Bay Location, Manufacturer, Installation Date, Hourly Downtime Cost, Criticality, and Live Status (`Active`, `Under Maintenance`, `Breakdown`, `Decommissioned`). Click any asset to view its complete breakdown and repair history.
2. **Breakdown Management** — Technicians report machine problems with priority levels. Reporting a breakdown atomically flips the machine status to `BREAKDOWN` and alerts Factory Managers. Managers assign an engineer, automatically generating a linked **Work Order**.
3. **Work Orders & Atomic Spare Parts** — Engineers start investigations (moving the machine to `UNDER_MAINTENANCE`), issue spare parts with **atomic stock deduction** (`transaction.atomic()` + `select_for_update()`), remove unused parts (restoring stock), enter labor hours/costs and root cause, and complete repairs.
4. **Preventive Maintenance (PM)** — Schedule recurring tasks (`Weekly`, `Monthly`, `Quarterly`, `Semi-Annual`, `Annual`, `One-Time`) with automatic `Overdue`, `Due Soon`, and `Scheduled` categorization. Completing a recurring task logs a `RepairHistory` entry and automatically advances `next_due_date`.
5. **Spare Parts Inventory** — Separate `SparePart` and `Inventory` tables tracking quantities, reorder levels, max stock levels, suppliers, bins, and total inventory value with low-stock alert banners and atomic restock actions.
6. **Centralized Repair History** — Immutable maintenance log capturing every breakdown repair and preventive maintenance event, parts used, downtime hours, labor cost, parts cost, and total cost — with **1-click CSV export**.
7. **Analytics Dashboard** — Live KPIs for total machines, breakdowns, downtime hours, estimated production loss, maintenance expenses (labor + parts), low-stock alerts, 6-month trend charts, fleet availability donut chart, frequently failing machines table, and PM watchlist.

---

## Demo Accounts (Pre-Seeded)

| Role | Username | Password | Capabilities |
| :--- | :--- | :--- | :--- |
| **Factory Manager** | `manager` | `manager123` | Full access: register/edit/delete machines, assign engineers, view analytics, Django Admin (`/admin/`) |
| **Maintenance Engineer** | `engineer` | `engineer123` | Manage work orders, issue spare parts, complete repairs & PM schedules |
| **Technician** | `technician` | `tech123` | Report breakdowns, view machines & inventory, complete assigned tasks |

---

## Relational Database Schema (SQLite Default)

| Table | Relationship & Purpose |
| :--- | :--- |
| `User` + `UserProfile` | Role-based accounts (`MANAGER`, `ENGINEER`, `TECHNICIAN`) |
| `Machine` | Master asset registry (1-to-Many with `Breakdown`, `MaintenanceSchedule`, `WorkOrder`, `RepairHistory`) |
| `Breakdown` | Machine fault reports linked to `Machine`, `reported_by`, and `assigned_to` |
| `MaintenanceSchedule` | Preventive maintenance calendar linked to `Machine` |
| `WorkOrder` | Assigned repair tasks linked to `Machine`, optional `Breakdown`, or `MaintenanceSchedule` |
| `SparePart` | Spare parts catalog (SKU, unit cost, supplier, bin) |
| `Inventory` | 1-to-1 stock tracking (`quantity_available`, `reorder_level`, `max_stock_level`) |
| `WorkOrderPart` | Many-to-Many join table between `WorkOrder` and `SparePart` with `unit_cost_at_use` snapshot |
| `RepairHistory` | Permanent historical ledger of downtime and labor/parts expenses |
| `Notification` | In-app alerts for breakdowns, work orders, overdue PMs, and low stock |

---

## Technical Highlight: Atomic Transactions

When a technician issues a spare part on a work order (`POST /api/work-orders/<id>/add-part/`), the backend executes inside **`transaction.atomic()`** with **`select_for_update()`**:
1. Locks the `Inventory` row and verifies `quantity_available >= quantity`.
2. Returns `400 Bad Request` with zero partial updates if stock is insufficient.
3. Decrements `Inventory.quantity_available`.
4. Creates `WorkOrderPart` snapshotting `unit_cost_at_use`.
5. Recomputes `WorkOrder.parts_cost` and `WorkOrder.total_cost`.
6. Creates a low-stock `Notification` if stock falls to or below `reorder_level`.

If any step fails, the entire database transaction rolls back cleanly.

---

## Local Setup (Windows PowerShell)

### 1. Environment & Python `venv`
```powershell
cd C:\Users\nvv27\OneDrive\Desktop\Smart-CMMS
copy .env.example .env
.\venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt
```

### 2. Initialize Default SQL Database & Seed 20 Machines
```powershell
cd backend
python manage.py migrate
python manage.py seed_data
python manage.py test maintenance
```

### 3. Build React Frontend (Optional for single-server mode)
```powershell
cd ..\frontend
npm install
npm run build
```

### 4. Run Servers
- **Dev mode (hot reload):** Double-click `run_dev.bat` or run `.\run_dev.ps1`
  - React UI: `http://localhost:5173`
  - Django REST API: `http://127.0.0.1:8000/api/`
  - Django Admin: `http://127.0.0.1:8000/admin/`
- **Production-style single server (Django + WhiteNoise serving built React):**
  ```powershell
  cd backend
  ..\venv\Scripts\python.exe manage.py runserver 127.0.0.1:8000
  ```
  Then open `http://127.0.0.1:8000/`.

---

## Push to Git & GitHub

Create a new empty repository on GitHub (e.g. `Smart-Industrial-Maintenance-System`), then run:

```powershell
cd C:\Users\nvv27\OneDrive\Desktop\Smart-CMMS
git remote add origin https://github.com/<YOUR-USERNAME>/<YOUR-REPO-NAME>.git
git branch -M main
git push -u origin main
```

GitHub Actions (`.github/workflows/ci.yml`) will automatically run Django system checks, migrations, automated workflow tests, and the React production build on every push.

---

## Deploy to Render Cloud

This repository ships with `render.yaml`, `build.sh`, `Procfile`, `gunicorn`, and `whitenoise` pre-configured so Render builds React, collects static files, runs migrations, seeds the demo factory data, and serves everything from one URL:

1. Push this project to your GitHub repository.
2. Sign in to [Render](https://render.com) → **New +** → **Blueprint**.
3. Select your GitHub repository — Render reads `render.yaml` automatically.
4. Click **Apply** to deploy. Your live app will be available at `https://<your-service>.onrender.com`.
5. **Tip for long-term persistence:** Render's free tier uses an ephemeral disk (SQLite resets on redeploy/restart). To persist live changes permanently, create a free Render PostgreSQL database and set the `DATABASE_URL` environment variable in Render (already wired up in `backend/cmms_project/settings.py` via `dj-database-url`, plus add `psycopg2-binary` to `backend/requirements.txt`).

---

## License

MIT License — free to use, extend, and showcase on your resume/portfolio.
