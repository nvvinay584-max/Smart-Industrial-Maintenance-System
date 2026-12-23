import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { Icon } from "../components/Icons";
import { fmtCurrency, fmtDate, Loading, Modal, StatusBadge } from "../components/UI";

export default function MaintenancePage({ notify, onRefreshAlerts }) {
  const [schedules, setSchedules] = useState([]);
  const [machines, setMachines] = useState([]);
  const [team, setTeam] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState({
    machine: "",
    assigned_to: "",
    title: "",
    description: "",
    frequency: "MONTHLY",
    next_due_date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    estimated_duration_hours: "2.0",
    estimated_cost: "150.00",
  });
  const [completeTarget, setCompleteTarget] = useState(null);
  const [completeForm, setCompleteForm] = useState({
    completion_notes: "",
    actual_cost: "",
  });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const q = tab ? `?status=${tab}` : "";
      const [sRes, mRes, tRes] = await Promise.all([
        api.get(`/maintenance-schedules/${q}`),
        api.get("/machines/"),
        api.get("/team/"),
      ]);
      setSchedules(sRes);
      setMachines(mRes);
      setTeam(tRes);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [tab, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/maintenance-schedules/", {
        ...form,
        assigned_to: form.assigned_to || null,
      });
      notify("Preventive maintenance schedule created.", "success");
      setCreateOpen(false);
      load();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleComplete = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/maintenance-schedules/${completeTarget.id}/complete/`, completeForm);
      notify(
        completeTarget.frequency === "ONE_TIME"
          ? "PM task completed & recorded in Repair History!"
          : "PM task completed, logged & next due date auto-scheduled!",
        "success"
      );
      setCompleteTarget(null);
      load();
      onRefreshAlerts?.();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="toolbar">
        <div className="tab-bar">
          {[
            ["", "All"],
            ["OVERDUE", "Overdue"],
            ["UPCOMING", "Due Soon (7d)"],
            ["PENDING", "Scheduled"],
            ["COMPLETED", "Completed"],
          ].map(([key, label]) => (
            <button
              key={key}
              className={tab === key ? "active" : ""}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="filter-group">
          <button className="btn btn-outline" onClick={load}>
            <Icon.Refresh /> Refresh
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              setForm({
                machine: machines[0]?.id || "",
                assigned_to: team[0]?.id || "",
                title: "",
                description: "",
                frequency: "MONTHLY",
                next_due_date: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
                estimated_duration_hours: "2.0",
                estimated_cost: "150.00",
              });
              setCreateOpen(true);
            }}
          >
            <Icon.Plus /> Schedule Maintenance
          </button>
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          {loading ? (
            <Loading label="Loading preventive maintenance schedules..." />
          ) : schedules.length === 0 ? (
            <div className="empty-state">
              <strong>No maintenance schedules in this view</strong>
              Schedule recurring maintenance to prevent unexpected breakdowns.
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Machine</th>
                  <th>Maintenance Task</th>
                  <th>Frequency</th>
                  <th>Next Due Date</th>
                  <th>Last Completed</th>
                  <th>Assigned To</th>
                  <th>Est. Cost</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {schedules.map((pm) => (
                  <tr key={pm.id}>
                    <td>
                      <strong className="mono">{pm.machine_code}</strong>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {pm.machine_name}
                      </div>
                    </td>
                    <td>
                      <strong>{pm.title}</strong>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        Est. {pm.estimated_duration_hours} hrs
                      </div>
                    </td>
                    <td>{pm.frequency_display}</td>
                    <td className="tabular">{fmtDate(pm.next_due_date)}</td>
                    <td className="tabular">{fmtDate(pm.last_completed_date)}</td>
                    <td>{pm.assigned_to_detail?.full_name || "Unassigned"}</td>
                    <td className="tabular">{fmtCurrency(pm.estimated_cost)}</td>
                    <td>
                      <StatusBadge status={pm.computed_status} />
                    </td>
                    <td>
                      {pm.status !== "COMPLETED" && pm.status !== "CANCELLED" && (
                        <button
                          className="btn btn-sm btn-success"
                          onClick={() => {
                            setCompleteTarget(pm);
                            setCompleteForm({
                              completion_notes: "",
                              actual_cost: pm.estimated_cost,
                            });
                          }}
                        >
                          Mark Complete
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {createOpen && (
        <Modal
          title="Schedule Preventive Maintenance"
          onClose={() => setCreateOpen(false)}
          footer={
            <>
              <button className="btn btn-outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </button>
              <button
                type="submit"
                form="pm-form"
                className="btn btn-primary"
                disabled={busy}
              >
                {busy ? "Scheduling..." : "Save Schedule"}
              </button>
            </>
          }
        >
          <form id="pm-form" onSubmit={handleCreate}>
            <div className="form-field">
              <label>Machine *</label>
              <select
                className="select"
                required
                value={form.machine}
                onChange={(e) => setForm({ ...form, machine: e.target.value })}
              >
                {machines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.machine_id} — {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label>Maintenance Task Title *</label>
              <input
                className="input"
                required
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Monthly oil change & belt tension check"
              />
            </div>
            <div className="form-grid">
              <div className="form-field">
                <label>Frequency</label>
                <select
                  className="select"
                  value={form.frequency}
                  onChange={(e) => setForm({ ...form, frequency: e.target.value })}
                >
                  <option value="WEEKLY">Weekly</option>
                  <option value="MONTHLY">Monthly</option>
                  <option value="QUARTERLY">Quarterly</option>
                  <option value="SEMI_ANNUAL">Semi-Annual</option>
                  <option value="ANNUAL">Annual</option>
                  <option value="ONE_TIME">One-Time</option>
                </select>
              </div>
              <div className="form-field">
                <label>Next Due Date *</label>
                <input
                  type="date"
                  className="input"
                  required
                  value={form.next_due_date}
                  onChange={(e) => setForm({ ...form, next_due_date: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Assigned To</label>
                <select
                  className="select"
                  value={form.assigned_to}
                  onChange={(e) => setForm({ ...form, assigned_to: e.target.value })}
                >
                  <option value="">Unassigned</option>
                  {team.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.full_name} ({u.role_display})
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label>Estimated Cost ($)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="input"
                  value={form.estimated_cost}
                  onChange={(e) => setForm({ ...form, estimated_cost: e.target.value })}
                />
              </div>
            </div>
            <div className="form-field">
              <label>Checklist / Instructions</label>
              <textarea
                className="textarea"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Lubrication points, safety lockout steps, tolerance values..."
              />
            </div>
          </form>
        </Modal>
      )}

      {completeTarget && (
        <Modal
          title={`Complete PM — ${completeTarget.machine_code}`}
          onClose={() => setCompleteTarget(null)}
          footer={
            <>
              <button className="btn btn-outline" onClick={() => setCompleteTarget(null)}>
                Cancel
              </button>
              <button
                type="submit"
                form="pm-complete-form"
                className="btn btn-success"
                disabled={busy}
              >
                {busy ? "Recording..." : "Complete & Log History"}
              </button>
            </>
          }
        >
          <p style={{ marginTop: 0, color: "var(--text-secondary)" }}>
            <strong>{completeTarget.title}</strong> ({completeTarget.frequency_display})
            {completeTarget.frequency !== "ONE_TIME" &&
              " — Next due date will advance automatically."}
          </p>
          <form id="pm-complete-form" onSubmit={handleComplete}>
            <div className="form-field">
              <label>Actual Cost ($)</label>
              <input
                type="number"
                step="0.01"
                min="0"
                className="input"
                value={completeForm.actual_cost}
                onChange={(e) =>
                  setCompleteForm({ ...completeForm, actual_cost: e.target.value })
                }
              />
            </div>
            <div className="form-field">
              <label>Completion Notes</label>
              <textarea
                className="textarea"
                value={completeForm.completion_notes}
                onChange={(e) =>
                  setCompleteForm({ ...completeForm, completion_notes: e.target.value })
                }
                placeholder="Observations, readings, parts replaced..."
              />
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
