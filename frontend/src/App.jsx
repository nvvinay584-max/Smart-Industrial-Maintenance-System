import React, { useCallback, useEffect, useRef, useState } from "react";
import { Navigate, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { api, clearAuth, getStoredUser, getToken } from "./api";
import { Icon } from "./components/Icons";
import { fmtDateTime, ToastContainer } from "./components/UI";
import BreakdownsPage from "./pages/BreakdownsPage";
import DashboardPage from "./pages/DashboardPage";
import HistoryPage from "./pages/HistoryPage";
import InventoryPage from "./pages/InventoryPage";
import LoginPage from "./pages/LoginPage";
import MachinesPage from "./pages/MachinesPage";
import MaintenancePage from "./pages/MaintenancePage";
import WorkOrdersPage from "./pages/WorkOrdersPage";

const PAGE_META = {
  "/": { title: "Analytics Dashboard", sub: "Real-time plant reliability, downtime & cost overview" },
  "/machines": { title: "Machine Management", sub: "Asset registry, specs, statuses & maintenance history" },
  "/breakdowns": { title: "Breakdown Management", sub: "Report problems, prioritize incidents & assign engineers" },
  "/work-orders": { title: "Work Orders", sub: "Track repairs, issue spare parts & complete work atomically" },
  "/maintenance": { title: "Preventive Maintenance", sub: "Recurring schedules, overdue alerts & compliance tracking" },
  "/inventory": { title: "Spare Parts Inventory", sub: "Stock quantities, reorder thresholds & restock control" },
  "/history": { title: "Repair History", sub: "Centralized audit log of all repairs, parts & expenses" },
};

export default function App() {
  const [user, setUser] = useState(() => (getToken() ? getStoredUser() : null));
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [toasts, setToasts] = useState([]);
  const location = useLocation();
  const notifRef = useRef(null);

  const notify = useCallback((message, type = "info") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const loadNotifications = useCallback(async () => {
    if (!getToken()) return;
    try {
      const res = await api.get("/notifications/");
      setNotifications(res);
    } catch {
      // Ignore silent background poll failures
    }
  }, []);

  useEffect(() => {
    if (user) {
      api
        .get("/auth/me/")
        .then((me) => setUser(me))
        .catch(() => {
          clearAuth();
          setUser(null);
        });
      loadNotifications();
    }
  }, []);

  useEffect(() => {
    setSidebarOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onOutside = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const handleLogout = async () => {
    try {
      await api.post("/auth/logout/");
    } catch {
      // ignore
    }
    clearAuth();
    setUser(null);
    setNotifications([]);
  };

  const handleMarkRead = async (n) => {
    if (n.is_read) return;
    try {
      await api.post(`/notifications/${n.id}/mark_read/`);
      setNotifications((prev) =>
        prev.map((item) => (item.id === n.id ? { ...item, is_read: true } : item))
      );
    } catch {
      // ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.post("/notifications/mark_all_read/");
      setNotifications((prev) => prev.map((item) => ({ ...item, is_read: true })));
    } catch {
      // ignore
    }
  };

  if (!user) {
    return (
      <>
        <LoginPage
          onAuth={(u) => {
            setUser(u);
            notify(`Welcome back, ${u.full_name}!`, "success");
            setTimeout(loadNotifications, 150);
          }}
        />
        <ToastContainer toasts={toasts} />
      </>
    );
  }

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const meta = PAGE_META[location.pathname] || PAGE_META["/"];
  const initials = (user.full_name || user.username || "U")
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="app-shell">
      <div
        className={`sidebar-overlay ${sidebarOpen ? "open" : ""}`}
        onClick={() => setSidebarOpen(false)}
      />

      <aside className={`sidebar ${sidebarOpen ? "open" : ""}`}>
        <div className="sidebar-header">
          <div className="brand-mark" style={{ width: 34, height: 34 }}>
            <Icon.Bolt size={18} />
          </div>
          <div className="sidebar-brand-text">
            <strong>TorqCMMS</strong>
            <span>Maintenance OS</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          <div className="nav-section-label">Overview</div>
          <NavLink to="/" end className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}>
            <Icon.Dashboard size={17} /> Dashboard
          </NavLink>

          <div className="nav-section-label">Operations</div>
          <NavLink to="/machines" className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}>
            <Icon.Machine size={17} /> Machines
          </NavLink>
          <NavLink to="/breakdowns" className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}>
            <Icon.Breakdown size={17} /> Breakdowns
          </NavLink>
          <NavLink to="/work-orders" className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}>
            <Icon.WorkOrder size={17} /> Work Orders
          </NavLink>
          <NavLink to="/maintenance" className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}>
            <Icon.Calendar size={17} /> Preventive Maint.
          </NavLink>

          <div className="nav-section-label">Resources & Audit</div>
          <NavLink to="/inventory" className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}>
            <Icon.Inventory size={17} /> Spare Parts
          </NavLink>
          <NavLink to="/history" className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}>
            <Icon.History size={17} /> Repair History
          </NavLink>
        </nav>

        <div className="sidebar-footer">
          <div className="user-avatar">{initials}</div>
          <div className="sidebar-user-meta">
            <strong>{user.full_name}</strong>
            <span>{user.role_display}</span>
          </div>
          <button
            className="icon-btn"
            style={{ background: "rgba(255,255,255,0.06)", borderColor: "transparent", color: "#cbd5e1" }}
            onClick={handleLogout}
            title="Sign out"
          >
            <Icon.Logout size={16} />
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              className="menu-toggle"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Toggle menu"
            >
              <Icon.Menu />
            </button>
            <div className="topbar-title">
              <h1>{meta.title}</h1>
              <p>{meta.sub}</p>
            </div>
          </div>

          <div className="topbar-actions">
            <div ref={notifRef} style={{ position: "relative" }}>
              <button
                className="icon-btn"
                onClick={() => {
                  setNotifOpen((v) => !v);
                  if (!notifOpen) loadNotifications();
                }}
                aria-label="Notifications"
              >
                <Icon.Bell size={18} />
                {unreadCount > 0 && <span className="notif-dot">{unreadCount}</span>}
              </button>

              {notifOpen && (
                <div className="notif-popover">
                  <div className="notif-header">
                    <strong>Notifications ({unreadCount} unread)</strong>
                    {unreadCount > 0 && (
                      <button className="btn btn-sm btn-ghost" onClick={handleMarkAllRead}>
                        Mark all read
                      </button>
                    )}
                  </div>
                  <div className="notif-list">
                    {notifications.length === 0 ? (
                      <div className="empty-state" style={{ padding: 24 }}>
                        No notifications yet.
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <div
                          key={n.id}
                          className={`notif-item ${n.is_read ? "" : "unread"}`}
                          onClick={() => handleMarkRead(n)}
                        >
                          <strong>{n.title}</strong>
                          <p>{n.message}</p>
                          <time>{fmtDateTime(n.created_at)}</time>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="content">
          <Routes>
            <Route path="/" element={<DashboardPage notify={notify} />} />
            <Route path="/machines" element={<MachinesPage user={user} notify={notify} />} />
            <Route
              path="/breakdowns"
              element={
                <BreakdownsPage
                  user={user}
                  notify={notify}
                  onRefreshAlerts={loadNotifications}
                />
              }
            />
            <Route
              path="/work-orders"
              element={
                <WorkOrdersPage
                  user={user}
                  notify={notify}
                  onRefreshAlerts={loadNotifications}
                />
              }
            />
            <Route
              path="/maintenance"
              element={
                <MaintenancePage notify={notify} onRefreshAlerts={loadNotifications} />
              }
            />
            <Route path="/inventory" element={<InventoryPage notify={notify} />} />
            <Route path="/history" element={<HistoryPage notify={notify} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>

      <ToastContainer toasts={toasts} />
    </div>
  );
}
