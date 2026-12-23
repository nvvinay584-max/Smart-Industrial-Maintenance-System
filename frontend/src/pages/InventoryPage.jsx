import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { Icon } from "../components/Icons";
import { fmtCurrency, Loading, Modal } from "../components/UI";

const EMPTY_PART = {
  part_number: "",
  name: "",
  category: "Bearings",
  supplier: "",
  unit_cost: "25.00",
  unit: "pcs",
  location_bin: "",
  quantity_available: 10,
  reorder_level: 5,
  max_stock_level: 50,
  description: "",
};

export default function InventoryPage({ notify }) {
  const [parts, setParts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [lowOnly, setLowOnly] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_PART);

  const [restockTarget, setRestockTarget] = useState(null);
  const [restockQty, setRestockQty] = useState(10);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (lowOnly) params.set("low_stock", "true");
      const q = params.toString() ? `?${params.toString()}` : "";
      const res = await api.get(`/spare-parts/${q}`);
      setParts(res);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [search, lowOnly, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const totalValue = parts.reduce((sum, p) => sum + Number(p.stock_value || 0), 0);
  const lowCount = parts.filter((p) => p.is_low_stock).length;

  const handleSave = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (editing) {
        await api.patch(`/spare-parts/${editing.id}/`, form);
        notify(`Updated ${form.part_number}`, "success");
      } else {
        await api.post("/spare-parts/", form);
        notify(`Added ${form.part_number} to inventory`, "success");
      }
      setModalOpen(false);
      load();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const handleRestock = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/spare-parts/${restockTarget.id}/restock/`, {
        quantity: Number(restockQty),
      });
      notify(`Restocked ${restockQty} ${restockTarget.unit} of ${restockTarget.part_number}!`, "success");
      setRestockTarget(null);
      load();
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="kpi-grid">
        <div className="kpi-card" style={{ "--kpi-color": "#1e40af" }}>
          <div className="kpi-top">
            <span>Total Spare SKUs</span>
          </div>
          <div className="kpi-value">{parts.length}</div>
          <div className="kpi-sub">Active catalog items</div>
        </div>
        <div className="kpi-card" style={{ "--kpi-color": "#059669" }}>
          <div className="kpi-top">
            <span>Inventory Value</span>
          </div>
          <div className="kpi-value">{fmtCurrency(totalValue)}</div>
          <div className="kpi-sub">Current stock on hand</div>
        </div>
        <div className="kpi-card" style={{ "--kpi-color": "#dc2626" }}>
          <div className="kpi-top">
            <span>Low-Stock Alerts</span>
          </div>
          <div className="kpi-value">{lowCount}</div>
          <div className="kpi-sub">At or below reorder level</div>
        </div>
      </div>

      <div className="toolbar">
        <div className="filter-group">
          <input
            className="input search-input"
            placeholder="Search part #, name, supplier, bin..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <button
            className={`btn ${lowOnly ? "btn-danger" : "btn-outline"}`}
            onClick={() => setLowOnly((v) => !v)}
          >
            {lowOnly ? "Showing Low Stock Only" : "Filter Low Stock"}
          </button>
        </div>

        <div className="filter-group">
          <button className="btn btn-outline" onClick={load}>
            <Icon.Refresh /> Refresh
          </button>
          <button
            className="btn btn-primary"
            onClick={() => {
              setEditing(null);
              setForm(EMPTY_PART);
              setModalOpen(true);
            }}
          >
            <Icon.Plus /> Add Spare Part
          </button>
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          {loading ? (
            <Loading label="Loading spare parts inventory..." />
          ) : parts.length === 0 ? (
            <div className="empty-state">
              <strong>No spare parts match your filter</strong>
              Add a new part or clear the low-stock filter.
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Part #</th>
                  <th>Name / Supplier</th>
                  <th>Category</th>
                  <th>Bin</th>
                  <th>Unit Cost</th>
                  <th>Stock Level</th>
                  <th>Total Used</th>
                  <th>Stock Value</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {parts.map((p) => {
                  const pct = Math.min(
                    100,
                    Math.round((p.quantity_available / Math.max(p.max_stock_level || 1, 1)) * 100)
                  );
                  return (
                    <tr key={p.id}>
                      <td className="mono" style={{ fontWeight: 700 }}>
                        {p.part_number}
                      </td>
                      <td>
                        <strong>{p.name}</strong>
                        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                          {p.supplier || "—"}
                        </div>
                      </td>
                      <td>{p.category}</td>
                      <td className="mono">{p.location_bin || "—"}</td>
                      <td className="tabular">{fmtCurrency(p.unit_cost)}</td>
                      <td style={{ minWidth: 160 }}>
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            fontSize: 12,
                            marginBottom: 4,
                          }}
                        >
                          <strong
                            className="tabular"
                            style={{ color: p.is_low_stock ? "var(--danger)" : "var(--text)" }}
                          >
                            {p.quantity_available} {p.unit}
                          </strong>
                          {p.is_low_stock && (
                            <span className="badge badge-danger" style={{ padding: "1px 6px" }}>
                              Low (min {p.reorder_level})
                            </span>
                          )}
                        </div>
                        <div className="progress-track">
                          <div
                            className="progress-fill"
                            style={{
                              width: `${pct}%`,
                              background: p.is_low_stock ? "#dc2626" : "#10b981",
                            }}
                          />
                        </div>
                      </td>
                      <td className="tabular">{p.total_used_qty || 0}</td>
                      <td className="tabular">{fmtCurrency(p.stock_value)}</td>
                      <td>
                        <div className="table-actions">
                          <button
                            className="btn btn-sm btn-success"
                            onClick={() => {
                              setRestockTarget(p);
                              setRestockQty(Math.max(10, p.reorder_level * 2));
                            }}
                          >
                            Restock
                          </button>
                          <button
                            className="btn btn-sm btn-ghost"
                            onClick={() => {
                              setEditing(p);
                              setForm({
                                part_number: p.part_number,
                                name: p.name,
                                category: p.category,
                                supplier: p.supplier || "",
                                unit_cost: p.unit_cost,
                                unit: p.unit,
                                location_bin: p.location_bin || "",
                                quantity_available: p.quantity_available,
                                reorder_level: p.reorder_level,
                                max_stock_level: p.max_stock_level,
                                description: p.description || "",
                              });
                              setModalOpen(true);
                            }}
                          >
                            Edit
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {modalOpen && (
        <Modal
          title={editing ? `Edit Spare Part — ${editing.part_number}` : "Add New Spare Part"}
          onClose={() => setModalOpen(false)}
          footer={
            <>
              <button className="btn btn-outline" onClick={() => setModalOpen(false)}>
                Cancel
              </button>
              <button
                type="submit"
                form="part-form"
                className="btn btn-primary"
                disabled={busy}
              >
                {busy ? "Saving..." : "Save Part"}
              </button>
            </>
          }
        >
          <form id="part-form" onSubmit={handleSave}>
            <div className="form-grid">
              <div className="form-field">
                <label>Part Number *</label>
                <input
                  className="input mono"
                  required
                  value={form.part_number}
                  onChange={(e) => setForm({ ...form, part_number: e.target.value })}
                  placeholder="SP-BRG-905"
                />
              </div>
              <div className="form-field">
                <label>Category *</label>
                <input
                  className="input"
                  required
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                />
              </div>
              <div className="form-field full">
                <label>Part Name *</label>
                <input
                  className="input"
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Precision Ball Bearing 6209"
                />
              </div>
              <div className="form-field">
                <label>Supplier</label>
                <input
                  className="input"
                  value={form.supplier}
                  onChange={(e) => setForm({ ...form, supplier: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Storage Bin</label>
                <input
                  className="input mono"
                  value={form.location_bin}
                  onChange={(e) => setForm({ ...form, location_bin: e.target.value })}
                  placeholder="Rack B-03"
                />
              </div>
              <div className="form-field">
                <label>Unit Cost ($) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  className="input"
                  value={form.unit_cost}
                  onChange={(e) => setForm({ ...form, unit_cost: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Unit</label>
                <input
                  className="input"
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label>Quantity Available</label>
                <input
                  type="number"
                  min="0"
                  className="input"
                  value={form.quantity_available}
                  onChange={(e) => setForm({ ...form, quantity_available: Number(e.target.value) })}
                />
              </div>
              <div className="form-field">
                <label>Reorder Alert Level</label>
                <input
                  type="number"
                  min="0"
                  className="input"
                  value={form.reorder_level}
                  onChange={(e) => setForm({ ...form, reorder_level: Number(e.target.value) })}
                />
              </div>
            </div>
          </form>
        </Modal>
      )}

      {restockTarget && (
        <Modal
          title={`Restock — ${restockTarget.part_number}`}
          onClose={() => setRestockTarget(null)}
          footer={
            <>
              <button className="btn btn-outline" onClick={() => setRestockTarget(null)}>
                Cancel
              </button>
              <button
                type="submit"
                form="restock-form"
                className="btn btn-success"
                disabled={busy}
              >
                {busy ? "Updating..." : "Add Stock"}
              </button>
            </>
          }
        >
          <p style={{ marginTop: 0, color: "var(--text-secondary)" }}>
            <strong>{restockTarget.name}</strong> — Current stock:{" "}
            <strong>
              {restockTarget.quantity_available} {restockTarget.unit}
            </strong>
          </p>
          <form id="restock-form" onSubmit={handleRestock}>
            <div className="form-field">
              <label>Quantity to Add *</label>
              <input
                type="number"
                min="1"
                required
                className="input"
                value={restockQty}
                onChange={(e) => setRestockQty(e.target.value)}
              />
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
