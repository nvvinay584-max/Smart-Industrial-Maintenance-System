import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { Icon } from "../components/Icons";
import {
  fmtCurrency,
  fmtDate,
  fmtDateTime,
  Loading,
  Modal,
  PriorityBadge,
  StatusBadge,
} from "../components/UI";

const CATEGORIES = [
  "CNC",
  "Hydraulic",
  "Pneumatic",
  "Robotics",
  "Conveyor",
  "Packaging",
  "HVAC",
  "Surface Finishing",
  "Thermal",
  "Quality Lab",
];

const EMPTY_FORM = {
  machine_id: "",
  name: "",
  serial_number: "",
  category: "CNC",
  location: "",
  manufacturer: "",
  model_number: "",
  installation_date: new Date().toISOString().slice(0, 10),
  status: "ACTIVE",
  criticality: "MEDIUM",
  hourly_downtime_cost: "200.00",
  notes: "",
};

export default function MachinesPage({ user, notify }) {
  const isManager = user?.role === "MANAGER";
  const [machines, setMachines] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [detailData, setDetailData] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (statusFilter) params.set("status", statusFilter);
      if (categoryFilter) params.set("category", categoryFilter);
      const q = params.toString() ? `?${params.toString()}` : "";
      const res = await api.get(`/machines/${q}`);
      setMachines(res);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter, categoryFilter, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (m) => {
    setEditing(m);
    setForm({
      machine_id: m.machine_id,
      name: m.name,
      serial_number: m.serial_number,
      category: m.category,
      location: m.location || "",
      manufacturer: m.manufacturer || "",
      model_number: m.model_number || "",
      installation_date: m.installation_date,
      status: m.status,
      criticality: m.criticality,
      hourly_downtime_cost: m.hourly_downtime_cost,
      notes: m.notes || "",
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editing) {
        await api.patch(`/machines/${editing.id}/`, form);
        notify(`Updated machine ${form.machine_id}`, "success");
      } else {
        await api.post("/machines/", form);
        notify(`Registered machine ${form.machine_id}`, "success");
      }
      setModalOpen(false);
      load();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (m) => {
    if (!window.confirm(`Delete ${m.machine_id} (${m.name}) and its linked records?`)) return;
    try {
      await api.del(`/machines/${m.id}/`);
      notify(`Deleted ${m.machine_id}`, "success");
      load();
    } catch (err) {
      notify(err.message, "error");
    }
  };

  const openDetail = async (m) => {
    setDetailLoading(true);
    setDetailData({ machine: m, breakdowns: [], maintenance_schedules: [], repair_history: [] });
    try {
      const res = await api.get(`/machines/${m.id}/history/`);
      setDetailData(res);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div>
      <div className="toolbar">
        <div className="filter-group">
          <input
            className="input search-input"
            placeholder="Search ID, name, serial, location..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">All Statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="UNDER_MAINTENANCE">Under Maintenance</option>
            <option value="BREAKDOWN">Breakdown</option>
            <option value="DECOMMISSIONED">Decommissioned</option>
          </select>
          <select
            className="select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
          >
            <option value="">All Categories</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-group">
          <button className="btn btn-outline" onClick={load}>
            <Icon.Refresh /> Refresh
          </button>
          {isManager && (
            <button className="btn btn-primary" onClick={openCreate}>
              <Icon.Plus /> Register Machine
            </button>
          )}
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          {loading ? (
            <Loading label="Loading machines..." />
          ) : machines.length === 0 ? (
            <div className="empty-state">
              <strong>No machines match your filter</strong>
              Try clearing search terms or register a new asset.
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Machine ID</th>
                  <th>Name / Location</th>
                  <th>Category</th>
                  <th>Serial #</th>
                  <th>Installed</th>
                  <th>Status</th>
                  <th>Breakdowns</th>
                  <th>Maint. Cost</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {machines.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <button
                        className="btn btn-ghost btn-sm mono"
                        style={{ padding: "2px 6px", color: "var(--primary)", fontWeight: 700 }}
                        onClick={() => openDetail(m)}
                      >
                        {m.machine_id}
                      </button>
                    </td>
                    <td>
                      <strong>{m.name}</strong>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {m.location || "Unassigned"} • {m.manufacturer || "—"}
                      </div>
                    </td>
                    <td>{m.category}</td>
                    <td className="mono">{m.serial_number}</td>
                    <td className="tabular">{fmtDate(m.installation_date)}</td>
                    <td>
                      <StatusBadge status={m.status} />
                    </td>
                    <td className="tabular">
                      <strong>{m.total_breakdowns || 0}</strong>
                      {m.open_breakdowns > 0 && (
                        <span style={{ color: "var(--danger)", fontSize: 11, marginLeft: 5 }}>
                          ({m.open_breakdowns} open)
                        </span>
                      )}
                    </td>
                    <td className="tabular">{fmtCurrency(m.total_maintenance_cost)}</td>
                    <td>
                      <div className="table-actions">
                        <button className="btn btn-sm btn-outline" onClick={() => openDetail(m)}>
                          History
                        </button>
                        {isManager && (
                          <>
                            <button className="btn btn-sm btn-ghost" onClick={() => openEdit(m)}>
                              Edit
                            </button>
                            <button
                              className="btn btn-sm btn-ghost"
                              style={{ color: "var(--danger)" }}
                              onClick={() => handleDelete(m)}
                            >
                              Delete
                            </button>
                          </>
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

      {modalOpen && (
        <Modal
          title={editing ? `Edit Machine — ${editing.machine_id}` : "Register New Machine"}
          onClose={() => setModalOpen(false)}
          footer={
            <>
              <button className="btn btn-outline" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button
                className="btn btn-primary"
                type="submit"
                form="machine-form"
                disabled={saving}
              >
                {saving ? "Saving..." : editing ? "Save Changes" : "Register Machine"}
              </button>
            </>
          }
        >
          <form id="machine-form" onSubmit={handleSave}>
            <div className="form-grid">
              <div className="form-field">
                <label>Machine ID *</label>
                <input
                  className="input mono"
                  required
                  value={form.machine_id}
                  onChange={(e) => setForm({ ...form, machine_id: e.target.value })}
                  placeholder="MCH-021"
                />
              </div>
              <div className="form-field">
                <label>Serial Number *</label>
                <input
                  className="input mono"
                  required
                  value={form.serial_number}
                  onChange={(e) => setForm({ ...form, serial_number: e.target.value })}
                  placeholder="SN-CNC-99201"
                />
              </div>
              <div className="form-field full">
                <label>Machine Name *</label>
                <input
                  className="input"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="CNC Vertical Machining Center"
                />
              </div>
              <div className="form-field">
                <label>Category *</label>
                <select
                  className="select"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label>Bay / Location</label>
                <input
                  className="input"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  placeholder="Bay A - Line 2"
                />
              </div>
              <div className="form-field">
                <label>Manufacturer</label>
                <input
                  className="input"
                  value={form.manufacturer}
                  onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
                  placeholder="Haas"
                />
              </div>
              <div className="form-field">
                <label>Model Number</label>
                <input
                  className="input"
                  value={form.model_number}
                  onChange={(e) => setForm({ ...form, model_number: e.target.value })}
                  placeholder="VF-4SS"
                />
              </div>
              <div className="form-field">
                <label>Installation Date *</label>
                <input
                  type="date"
                  className="input"
                  required
                  value={form.installation_date}
                  onChange={(e) => setForm({ ...form, installation_date: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Downtime Cost ($ / hour)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  className="input"
                  value={form.hourly_downtime_cost}
                  onChange={(e) => setForm({ ...form, hourly_downtime_cost: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Status</label>
                <select
                  className="select"
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value })}
                >
                  <option value="ACTIVE">Active</option>
                  <option value="UNDER_MAINTENANCE">Under Maintenance</option>
                  <option value="BREAKDOWN">Breakdown</option>
                  <option value="DECOMMISSIONED">Decommissioned</option>
                </select>
              </div>
              <div className="form-field">
                <label>Criticality</label>
                <select
                  className="select"
                  value={form.criticality}
                  onChange={(e) => setForm({ ...form, criticality: e.target.value })}
                >
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                  <option value="CRITICAL">Critical</option>
                </select>
              </div>
              <div className="form-field full">
                <label>Notes</label>
                <textarea
                  className="textarea"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Maintenance instructions, specs, warranty info..."
                />
              </div>
            </div>
          </form>
        </Modal>
      )}

      {detailData && (
        <Modal
          large
          title={`${detailData.machine.machine_id} — ${detailData.machine.name}`}
          onClose={() => setDetailData(null)}
          footer={
            <button className="btn btn-primary" onClick={() => setDetailData(null)}>
              Close
            </button>
          }
        >
          <div className="detail-grid">
            <div className="detail-stat">
              <span>Status</span>
              <div style={{ marginTop: 4 }}>
                <StatusBadge status={detailData.machine.status} />
              </div>
            </div>
            <div className="detail-stat">
              <span>Total Downtime</span>
              <strong>{Number(detailData.machine.total_downtime_hours || 0).toFixed(1)} hrs</strong>
            </div>
            <div className="detail-stat">
              <span>Maintenance Spend</span>
              <strong>{fmtCurrency(detailData.machine.total_maintenance_cost)}</strong>
            </div>
          </div>

          {detailLoading ? (
            <Loading label="Loading asset history..." />
          ) : (
            <>
              <h4 style={{ margin: "12px 0 8px" }}>
                Breakdown Reports ({detailData.breakdowns.length})
              </h4>
              {detailData.breakdowns.length === 0 ? (
                <p style={{ color: "var(--text-muted)", fontSize: 13 }}>No breakdown reports.</p>
              ) : (
                <div className="table-wrap" style={{ marginBottom: 18 }}>
                  <table>
                    <thead>
                      <tr>
                        <th>Ticket</th>
                        <th>Title</th>
                        <th>Priority</th>
                        <th>Status</th>
                        <th>Reported</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailData.breakdowns.map((b) => (
                        <tr key={b.id}>
                          <td className="mono">{b.ticket_number}</td>
                          <td>{b.title}</td>
                          <td>
                            <PriorityBadge priority={b.priority} />
                          </td>
                          <td>
                            <StatusBadge status={b.status} />
                          </td>
                          <td className="tabular">{fmtDateTime(b.reported_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <h4 style={{ margin: "12px 0 8px" }}>
                Repair & PM History ({detailData.repair_history.length})
              </h4>
              {detailData.repair_history.length === 0 ? (
                <p style={{ color: "var(--text-muted)", fontSize: 13 }}>No completed repairs yet.</p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Completed</th>
                        <th>Summary</th>
                        <th>Parts Used</th>
                        <th>Downtime</th>
                        <th>Cost</th>
                      </tr>
                    </thead>
                    <tbody>
                      {detailData.repair_history.map((h) => (
                        <tr key={h.id}>
                          <td className="tabular">{fmtDate(h.completed_at)}</td>
                          <td>
                            <strong>{h.summary}</strong>
                            <div style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                              {h.root_cause}
                            </div>
                          </td>
                          <td>{h.parts_used_summary || "—"}</td>
                          <td className="tabular">{Number(h.downtime_hours).toFixed(1)} hrs</td>
                          <td className="tabular">{fmtCurrency(h.total_cost)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
