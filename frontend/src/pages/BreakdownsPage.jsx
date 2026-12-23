import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Icon } from "../components/Icons";
import {
  fmtDateTime,
  Loading,
  Modal,
  PriorityBadge,
  StatusBadge,
} from "../components/UI";

export default function BreakdownsPage({ user, notify, onRefreshAlerts }) {
  const canAssign = user?.role === "MANAGER" || user?.role === "ENGINEER";
  const [items, setItems] = useState([]);
  const [machines, setMachines] = useState([]);
  const [team, setTeam] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");

  const [reportOpen, setReportOpen] = useState(false);
  const [reportForm, setReportForm] = useState({
    machine: "",
    title: "",
    description: "",
    priority: "HIGH",
  });
  const [saving, setSaving] = useState(false);

  const [assignTarget, setAssignTarget] = useState(null);
  const [assignForm, setAssignForm] = useState({
    assigned_to: "",
    priority: "HIGH",
    due_date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (statusFilter) params.set("status", statusFilter);
      if (priorityFilter) params.set("priority", priorityFilter);
      const q = params.toString() ? `?${params.toString()}` : "";
      const [bdRes, mRes, tRes] = await Promise.all([
        api.get(`/breakdowns/${q}`),
        api.get("/machines/"),
        api.get("/team/"),
      ]);
      setItems(bdRes);
      setMachines(mRes);
      setTeam(tRes);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, priorityFilter, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleReport = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post("/breakdowns/", reportForm);
      notify("Breakdown reported! Machine marked as BREAKDOWN.", "success");
      setReportOpen(false);
      setReportForm({ machine: "", title: "", description: "", priority: "HIGH" });
      load();
      onRefreshAlerts?.();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const openAssign = (bd) => {
    setAssignTarget(bd);
    setAssignForm({
      assigned_to: bd.assigned_to || "",
      priority: bd.priority,
      due_date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
    });
  };

  const handleAssign = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.post(`/breakdowns/${assignTarget.id}/assign/`, assignForm);
      notify(
        `Assigned engineer & linked Work Order ${res.work_order.order_number}!`,
        "success"
      );
      setAssignTarget(null);
      load();
      onRefreshAlerts?.();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="toolbar">
        <div className="filter-group">
          <input
            className="input search-input"
            placeholder="Search ticket, machine, problem..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Statuses</option>
            <option value="OPEN">Open</option>
            <option value="ASSIGNED">Assigned</option>
            <option value="IN_PROGRESS">In Progress</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
          </select>
          <select
            className="select"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
          >
            <option value="">All Priorities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
        </div>

        <div className="filter-group">
          <button className="btn btn-outline" onClick={load}>
            <Icon.Refresh /> Refresh
          </button>
          <button
            className="btn btn-danger"
            onClick={() => {
              setReportForm({
                machine: machines[0]?.id || "",
                title: "",
                description: "",
                priority: "HIGH",
              });
              setReportOpen(true);
            }}
          >
            <Icon.Breakdown size={16} /> Report Breakdown
          </button>
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          {loading ? (
            <Loading label="Loading breakdown reports..." />
          ) : items.length === 0 ? (
            <div className="empty-state">
              <strong>No breakdown reports found</strong>
              Everything is running smoothly — or adjust your filters.
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Ticket</th>
                  <th>Machine</th>
                  <th>Problem Description</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Assigned To</th>
                  <th>Work Order</th>
                  <th>Reported</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((bd) => (
                  <tr key={bd.id}>
                    <td className="mono" style={{ fontWeight: 700 }}>
                      {bd.ticket_number}
                    </td>
                    <td>
                      <strong className="mono">{bd.machine_code}</strong>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {bd.machine_name}
                      </div>
                    </td>
                    <td style={{ maxWidth: 280 }}>
                      <strong>{bd.title}</strong>
                      <div
                        style={{
                          fontSize: 12,
                          color: "var(--text-muted)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                        title={bd.description}
                      >
                        {bd.description}
                      </div>
                    </td>
                    <td>
                      <PriorityBadge priority={bd.priority} />
                    </td>
                    <td>
                      <StatusBadge status={bd.status} />
                    </td>
                    <td>{bd.assigned_to_detail?.full_name || "Unassigned"}</td>
                    <td>
                      {bd.linked_work_order_number ? (
                        <Link
                          to="/work-orders"
                          className="mono"
                          style={{ color: "var(--primary)", fontWeight: 600 }}
                        >
                          {bd.linked_work_order_number}
                        </Link>
                      ) : (
                        <span style={{ color: "var(--text-muted)" }}>—</span>
                      )}
                    </td>
                    <td className="tabular">{fmtDateTime(bd.reported_at)}</td>
                    <td>
                      <div className="table-actions">
                        {canAssign &&
                          bd.status !== "RESOLVED" &&
                          bd.status !== "CLOSED" && (
                            <button
                              className="btn btn-sm btn-primary"
                              onClick={() => openAssign(bd)}
                            >
                              {bd.assigned_to ? "Reassign" : "Assign & WO"}
                            </button>
                          )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {reportOpen && (
        <Modal
          title="Report Machine Breakdown"
          onClose={() => setReportOpen(false)}
          footer={
            <>
              <button className="btn btn-outline" onClick={() => setReportOpen(false)}>
                Cancel
              </button>
              <button
                type="submit"
                form="report-form"
                className="btn btn-danger"
                disabled={saving}
              >
                {saving ? "Submitting..." : "Submit Breakdown"}
              </button>
            </>
          }
        >
          <div className="alert alert-info" style={{ marginBottom: 14 }}>
            Submitting this report immediately marks the machine as <strong>Breakdown</strong> and
            alerts the plant manager.
          </div>
          <form id="report-form" onSubmit={handleReport}>
            <div className="form-field">
              <label>Machine *</label>
              <select
                className="select"
                required
                value={reportForm.machine}
                onChange={(e) => setReportForm({ ...reportForm, machine: e.target.value })}
              >
                <option value="">Select machine...</option>
                {machines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.machine_id} — {m.name} ({m.location})
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label>Problem Title *</label>
              <input
                className="input"
                required
                value={reportForm.title}
                onChange={(e) => setReportForm({ ...reportForm, title: e.target.value })}
                placeholder="e.g. Hydraulic leak near main cylinder"
              />
            </div>
            <div className="form-field">
              <label>Priority Level *</label>
              <select
                className="select"
                value={reportForm.priority}
                onChange={(e) => setReportForm({ ...reportForm, priority: e.target.value })}
              >
                <option value="LOW">Low — Minor issue, production unaffected</option>
                <option value="MEDIUM">Medium — Reduced efficiency</option>
                <option value="HIGH">High — Line impact, urgent repair needed</option>
                <option value="CRITICAL">Critical — Safety hazard / full stoppage</option>
              </select>
            </div>
            <div className="form-field">
              <label>Detailed Description *</label>
              <textarea
                className="textarea"
                required
                value={reportForm.description}
                onChange={(e) =>
                  setReportForm({ ...reportForm, description: e.target.value })
                }
                placeholder="Describe alarm codes, abnormal sounds, symptoms, and safety conditions..."
              />
            </div>
          </form>
        </Modal>
      )}

      {assignTarget && (
        <Modal
          title={`Assign Engineer — ${assignTarget.ticket_number}`}
          onClose={() => setAssignTarget(null)}
          footer={
            <>
              <button className="btn btn-outline" onClick={() => setAssignTarget(null)}>
                Cancel
              </button>
              <button
                type="submit"
                form="assign-form"
                className="btn btn-primary"
                disabled={saving}
              >
                {saving ? "Assigning..." : "Assign & Generate Work Order"}
              </button>
            </>
          }
        >
          <p style={{ marginTop: 0, color: "var(--text-secondary)" }}>
            <strong>{assignTarget.machine_code}:</strong> {assignTarget.title}
          </p>
          <form id="assign-form" onSubmit={handleAssign}>
            <div className="form-field">
              <label>Assign Maintenance Engineer / Technician *</label>
              <select
                className="select"
                required
                value={assignForm.assigned_to}
                onChange={(e) => setAssignForm({ ...assignForm, assigned_to: e.target.value })}
              >
                <option value="">Select team member...</option>
                {team.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.full_name} — {u.role_display} ({u.department})
                  </option>
                ))}
              </select>
            </div>
            <div className="form-grid">
              <div className="form-field">
                <label>Priority</label>
                <select
                  className="select"
                  value={assignForm.priority}
                  onChange={(e) => setAssignForm({ ...assignForm, priority: e.target.value })}
                >
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                  <option value="CRITICAL">Critical</option>
                </select>
              </div>
              <div className="form-field">
                <label>Target Due Date</label>
                <input
                  type="date"
                  className="input"
                  value={assignForm.due_date}
                  onChange={(e) => setAssignForm({ ...assignForm, due_date: e.target.value })}
                />
              </div>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
