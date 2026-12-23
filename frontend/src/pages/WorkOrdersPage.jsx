import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { Icon } from "../components/Icons";
import {
  fmtCurrency,
  fmtDate,
  Loading,
  Modal,
  PriorityBadge,
  StatusBadge,
} from "../components/UI";

export default function WorkOrdersPage({ user, notify, onRefreshAlerts }) {
  const [orders, setOrders] = useState([]);
  const [machines, setMachines] = useState([]);
  const [team, setTeam] = useState([]);
  const [parts, setParts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState("");
  const [search, setSearch] = useState("");

  const [activeWO, setActiveWO] = useState(null);
  const [partForm, setPartForm] = useState({ spare_part: "", quantity: 1 });
  const [completeForm, setCompleteForm] = useState({
    diagnosis: "",
    labor_hours: "2.0",
    labor_cost: "150.00",
    downtime_hours: "2.0",
  });
  const [showComplete, setShowComplete] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    machine: "",
    title: "",
    description: "",
    work_type: "CORRECTIVE",
    priority: "MEDIUM",
    assigned_engineer: "",
    due_date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
  });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set("status", statusFilter);
      if (search.trim()) params.set("search", search.trim());
      const q = params.toString() ? `?${params.toString()}` : "";
      const [woRes, mRes, tRes, pRes] = await Promise.all([
        api.get(`/work-orders/${q}`),
        api.get("/machines/"),
        api.get("/team/"),
        api.get("/spare-parts/"),
      ]);
      setOrders(woRes);
      setMachines(mRes);
      setTeam(tRes);
      setParts(pRes);
      setActiveWO((curr) => (curr ? woRes.find((x) => x.id === curr.id) || curr : null));
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/work-orders/", {
        ...createForm,
        assigned_engineer: createForm.assigned_engineer || null,
      });
      notify("Work order created.", "success");
      setCreateOpen(false);
      load();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleStart = async (wo) => {
    setBusy(true);
    try {
      const updated = await api.post(`/work-orders/${wo.id}/start/`);
      notify(`${updated.order_number} started — machine set to Under Maintenance.`, "success");
      setActiveWO(updated);
      load();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleAddPart = async (e) => {
    e.preventDefault();
    if (!partForm.spare_part) return;
    setBusy(true);
    try {
      const updated = await api.post(`/work-orders/${activeWO.id}/add-part/`, {
        spare_part: Number(partForm.spare_part),
        quantity: Number(partForm.quantity),
      });
      notify("Spare part issued & inventory deducted atomically!", "success");
      setActiveWO(updated);
      setPartForm({ spare_part: "", quantity: 1 });
      load();
      onRefreshAlerts?.();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleRemovePart = async (usageId) => {
    setBusy(true);
    try {
      const updated = await api.post(`/work-orders/${activeWO.id}/remove-part/`, {
        usage_id: usageId,
      });
      notify("Part removed & stock restored to inventory.", "success");
      setActiveWO(updated);
      load();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const openComplete = () => {
    setCompleteForm({
      diagnosis: activeWO.diagnosis || "",
      labor_hours: activeWO.labor_hours && Number(activeWO.labor_hours) > 0 ? activeWO.labor_hours : "2.0",
      labor_cost: activeWO.labor_cost && Number(activeWO.labor_cost) > 0 ? activeWO.labor_cost : "150.00",
      downtime_hours: "2.5",
    });
    setShowComplete(true);
  };

  const handleComplete = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const updated = await api.post(`/work-orders/${activeWO.id}/complete/`, completeForm);
      notify(
        `${updated.order_number} completed! Machine restored to Active & logged to Repair History.`,
        "success"
      );
      setShowComplete(false);
      setActiveWO(updated);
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
        <div className="filter-group">
          <input
            className="input search-input"
            placeholder="Search WO #, machine, title..."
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
            <option value="WAITING_PARTS">Waiting for Parts</option>
            <option value="COMPLETED">Completed</option>
          </select>
        </div>

        <div className="filter-group">
          <button className="btn btn-outline" onClick={load}>
            <Icon.Refresh /> Refresh
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              setCreateForm({
                machine: machines[0]?.id || "",
                title: "",
                description: "",
                work_type: "CORRECTIVE",
                priority: "MEDIUM",
                assigned_engineer: user?.id || "",
                due_date: new Date(Date.now() + 86400000).toISOString().slice(0, 10),
              });
              setCreateOpen(true);
            }}
          >
            <Icon.Plus /> New Work Order
          </button>
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          {loading ? (
            <Loading label="Loading work orders..." />
          ) : orders.length === 0 ? (
            <div className="empty-state">
              <strong>No work orders found</strong>
              Assign a breakdown or create a manual work order.
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>WO #</th>
                  <th>Machine</th>
                  <th>Title / Type</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Engineer</th>
                  <th>Parts Cost</th>
                  <th>Total Cost</th>
                  <th>Due</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((wo) => (
                  <tr key={wo.id}>
                    <td className="mono" style={{ fontWeight: 700 }}>
                      {wo.order_number}
                      {wo.breakdown_ticket && (
                        <div style={{ fontSize: 10.5, color: "var(--danger)" }}>
                          {wo.breakdown_ticket}
                        </div>
                      )}
                    </td>
                    <td>
                      <strong className="mono">{wo.machine_code}</strong>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {wo.machine_name}
                      </div>
                    </td>
                    <td>
                      <strong>{wo.title}</strong>
                      <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                        {wo.work_type_display}
                      </div>
                    </td>
                    <td>
                      <PriorityBadge priority={wo.priority} />
                    </td>
                    <td>
                      <StatusBadge status={wo.status} />
                    </td>
                    <td>{wo.assigned_engineer_detail?.full_name || "Unassigned"}</td>
                    <td className="tabular">{fmtCurrency(wo.parts_cost)}</td>
                    <td className="tabular">
                      <strong>{fmtCurrency(wo.total_cost)}</strong>
                    </td>
                    <td className="tabular">{fmtDate(wo.due_date)}</td>
                    <td>
                      <button
                        className="btn btn-sm btn-primary"
                        onClick={() => {
                          setActiveWO(wo);
                          setShowComplete(false);
                        }}
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {activeWO && (
        <Modal
          large
          title={`${activeWO.order_number} — ${activeWO.title}`}
          onClose={() => {
            setActiveWO(null);
            setShowComplete(false);
          }}
          footer={
            <>
              <button className="btn btn-outline" onClick={() => setActiveWO(null)}>
                Close
              </button>
              {activeWO.status !== "COMPLETED" && activeWO.status !== "CANCELLED" && (
                <>
                  {activeWO.status !== "IN_PROGRESS" && (
                    <button
                      className="btn btn-accent"
                      onClick={() => handleStart(activeWO)}
                      disabled={busy}
                    >
                      Start Repair
                    </button>
                  )}
                  <button
                    className="btn btn-success"
                    onClick={openComplete}
                    disabled={busy}
                  >
                    Complete Repair
                  </button>
                </>
              )}
            </>
          }
        >
          <div className="detail-grid">
            <div className="detail-stat">
              <span>Status / Priority</span>
              <div style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                <StatusBadge status={activeWO.status} />
                <PriorityBadge priority={activeWO.priority} />
              </div>
            </div>
            <div className="detail-stat">
              <span>Machine</span>
              <strong className="mono">{activeWO.machine_code}</strong>
              <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                {activeWO.machine_name}
              </div>
            </div>
            <div className="detail-stat">
              <span>Total Repair Cost</span>
              <strong>{fmtCurrency(activeWO.total_cost)}</strong>
              <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                Labor {fmtCurrency(activeWO.labor_cost)} + Parts {fmtCurrency(activeWO.parts_cost)}
              </div>
            </div>
          </div>

          <p style={{ fontSize: 13.5, color: "var(--text-secondary)", marginTop: 0 }}>
            {activeWO.description || "No description provided."}
          </p>

          {activeWO.diagnosis && (
            <div className="alert alert-info" style={{ marginBottom: 16 }}>
              <span>
                <strong>Diagnosis / Root Cause:</strong> {activeWO.diagnosis}
              </span>
            </div>
          )}

          <div className="card" style={{ marginBottom: 16 }}>
            <div className="card-header">
              <div>
                <h3>Spare Parts Used</h3>
                <p>Issuing parts atomically deducts available stock inside a DB transaction</p>
              </div>
            </div>
            <div className="card-body">
              {activeWO.status !== "COMPLETED" && activeWO.status !== "CANCELLED" && (
                <form
                  onSubmit={handleAddPart}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 110px auto",
                    gap: 10,
                    marginBottom: 14,
                  }}
                >
                  <select
                    className="select"
                    required
                    value={partForm.spare_part}
                    onChange={(e) => setPartForm({ ...partForm, spare_part: e.target.value })}
                  >
                    <option value="">Select spare part...</option>
                    {parts.map((p) => (
                      <option key={p.id} value={p.id} disabled={p.quantity_available <= 0}>
                        {p.part_number} — {p.name} (Stock: {p.quantity_available} {p.unit} •{" "}
                        {fmtCurrency(p.unit_cost)})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="1"
                    className="input"
                    required
                    value={partForm.quantity}
                    onChange={(e) => setPartForm({ ...partForm, quantity: e.target.value })}
                  />
                  <button type="submit" className="btn btn-primary" disabled={busy}>
                    Issue Part
                  </button>
                </form>
              )}

              {activeWO.used_parts.length === 0 ? (
                <p style={{ margin: 0, color: "var(--text-muted)", fontSize: 13 }}>
                  No spare parts issued to this work order yet.
                </p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Part</th>
                        <th>Qty</th>
                        <th>Unit Cost</th>
                        <th>Line Total</th>
                        {activeWO.status !== "COMPLETED" && <th></th>}
                      </tr>
                    </thead>
                    <tbody>
                      {activeWO.used_parts.map((up) => (
                        <tr key={up.id}>
                          <td>
                            <strong className="mono">{up.part_number}</strong> — {up.part_name}
                          </td>
                          <td className="tabular">
                            {up.quantity_used} {up.unit}
                          </td>
                          <td className="tabular">{fmtCurrency(up.unit_cost_at_use)}</td>
                          <td className="tabular">
                            <strong>{fmtCurrency(up.line_total)}</strong>
                          </td>
                          {activeWO.status !== "COMPLETED" && (
                            <td>
                              <button
                                type="button"
                                className="btn btn-sm btn-ghost"
                                style={{ color: "var(--danger)" }}
                                onClick={() => handleRemovePart(up.id)}
                                disabled={busy}
                              >
                                Remove & Restore
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {showComplete && activeWO.status !== "COMPLETED" && (
            <form onSubmit={handleComplete} className="card">
              <div className="card-header">
                <h3>Finalize & Log Repair History</h3>
              </div>
              <div className="card-body">
                <div className="form-field">
                  <label>Root Cause & Repair Summary *</label>
                  <textarea
                    className="textarea"
                    required
                    value={completeForm.diagnosis}
                    onChange={(e) =>
                      setCompleteForm({ ...completeForm, diagnosis: e.target.value })
                    }
                    placeholder="Explain what caused the failure and how it was resolved..."
                  />
                </div>
                <div className="form-grid">
                  <div className="form-field">
                    <label>Labor Hours</label>
                    <input
                      type="number"
                      step="0.25"
                      min="0"
                      className="input"
                      value={completeForm.labor_hours}
                      onChange={(e) =>
                        setCompleteForm({ ...completeForm, labor_hours: e.target.value })
                      }
                    />
                  </div>
                  <div className="form-field">
                    <label>Labor Cost ($)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="input"
                      value={completeForm.labor_cost}
                      onChange={(e) =>
                        setCompleteForm({ ...completeForm, labor_cost: e.target.value })
                      }
                    />
                  </div>
                  <div className="form-field">
                    <label>Total Machine Downtime (hours)</label>
                    <input
                      type="number"
                      step="0.25"
                      min="0"
                      className="input"
                      value={completeForm.downtime_hours}
                      onChange={(e) =>
                        setCompleteForm({ ...completeForm, downtime_hours: e.target.value })
                      }
                    />
                  </div>
                </div>
                <button type="submit" className="btn btn-success" disabled={busy}>
                  {busy ? "Completing..." : "Confirm Completion & Restore Machine"}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}

      {createOpen && (
        <Modal
          title="Create Work Order"
          onClose={() => setCreateOpen(false)}
          footer={
            <>
              <button className="btn btn-outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </button>
              <button
                type="submit"
                form="wo-create-form"
                className="btn btn-primary"
                disabled={busy}
              >
                {busy ? "Creating..." : "Create Work Order"}
              </button>
            </>
          }
        >
          <form id="wo-create-form" onSubmit={handleCreate}>
            <div className="form-field">
              <label>Machine *</label>
              <select
                className="select"
                required
                value={createForm.machine}
                onChange={(e) => setCreateForm({ ...createForm, machine: e.target.value })}
              >
                {machines.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.machine_id} — {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-field">
              <label>Work Order Title *</label>
              <input
                className="input"
                required
                value={createForm.title}
                onChange={(e) => setCreateForm({ ...createForm, title: e.target.value })}
                placeholder="Inspect spindle bearing alignment"
              />
            </div>
            <div className="form-grid">
              <div className="form-field">
                <label>Type</label>
                <select
                  className="select"
                  value={createForm.work_type}
                  onChange={(e) => setCreateForm({ ...createForm, work_type: e.target.value })}
                >
                  <option value="CORRECTIVE">Corrective (Repair)</option>
                  <option value="PREVENTIVE">Preventive</option>
                  <option value="INSPECTION">Inspection</option>
                </select>
              </div>
              <div className="form-field">
                <label>Priority</label>
                <select
                  className="select"
                  value={createForm.priority}
                  onChange={(e) => setCreateForm({ ...createForm, priority: e.target.value })}
                >
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                  <option value="CRITICAL">Critical</option>
                </select>
              </div>
              <div className="form-field">
                <label>Assign Engineer</label>
                <select
                  className="select"
                  value={createForm.assigned_engineer}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, assigned_engineer: e.target.value })
                  }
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
                <label>Due Date</label>
                <input
                  type="date"
                  className="input"
                  value={createForm.due_date}
                  onChange={(e) => setCreateForm({ ...createForm, due_date: e.target.value })}
                />
              </div>
            </div>
            <div className="form-field">
              <label>Description</label>
              <textarea
                className="textarea"
                value={createForm.description}
                onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
              />
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
