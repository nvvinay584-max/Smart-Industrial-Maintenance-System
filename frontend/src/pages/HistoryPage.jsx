import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import { Icon } from "../components/Icons";
import { exportToCsv, fmtCurrency, fmtDateTime, Loading } from "../components/UI";

export default function HistoryPage({ notify }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (typeFilter) params.set("repair_type", typeFilter);
      const q = params.toString() ? `?${params.toString()}` : "";
      const res = await api.get(`/repair-history/${q}`);
      setRows(res);
    } catch (err) {
      notify(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter, notify]);

  useEffect(() => {
    load();
  }, [load]);

  const totalCost = rows.reduce((s, r) => s + Number(r.total_cost || 0), 0);
  const totalDowntime = rows.reduce((s, r) => s + Number(r.downtime_hours || 0), 0);

  const handleExport = () => {
    exportToCsv(
      "torqcmms-repair-history.csv",
      [
        "Completed At",
        "Machine ID",
        "Machine Name",
        "Type",
        "Summary",
        "Root Cause",
        "Parts Used",
        "Engineer",
        "Downtime (hrs)",
        "Labor Cost",
        "Parts Cost",
        "Total Cost",
      ],
      rows.map((r) => [
        r.completed_at,
        r.machine_code,
        r.machine_name,
        r.repair_type_display,
        r.summary,
        r.root_cause,
        r.parts_used_summary,
        r.performed_by_name,
        r.downtime_hours,
        r.labor_cost,
        r.parts_cost,
        r.total_cost,
      ])
    );
    notify("Exported repair history to CSV.", "success");
  };

  return (
    <div>
      <div className="kpi-grid">
        <div className="kpi-card" style={{ "--kpi-color": "#1e40af" }}>
          <div className="kpi-top">
            <span>Recorded Events</span>
          </div>
          <div className="kpi-value">{rows.length}</div>
          <div className="kpi-sub">Centralized immutable log</div>
        </div>
        <div className="kpi-card" style={{ "--kpi-color": "#d97706" }}>
          <div className="kpi-top">
            <span>Total Downtime</span>
          </div>
          <div className="kpi-value">{totalDowntime.toFixed(1)} hrs</div>
          <div className="kpi-sub">Filtered results sum</div>
        </div>
        <div className="kpi-card" style={{ "--kpi-color": "#059669" }}>
          <div className="kpi-top">
            <span>Total Expenses</span>
          </div>
          <div className="kpi-value">{fmtCurrency(totalCost)}</div>
          <div className="kpi-sub">Labor + spare parts combined</div>
        </div>
      </div>

      <div className="toolbar">
        <div className="filter-group">
          <input
            className="input search-input"
            placeholder="Search machine, summary, parts..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="select"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
          >
            <option value="">All Repair Types</option>
            <option value="BREAKDOWN_REPAIR">Breakdown Repair</option>
            <option value="PREVENTIVE_MAINTENANCE">Preventive Maintenance</option>
            <option value="INSPECTION">Inspection</option>
          </select>
        </div>

        <div className="filter-group">
          <button className="btn btn-outline" onClick={load}>
            <Icon.Refresh /> Refresh
          </button>
          <button className="btn btn-primary" onClick={handleExport} disabled={!rows.length}>
            <Icon.Download /> Export CSV
          </button>
        </div>
      </div>

      <div className="card">
        <div className="table-wrap">
          {loading ? (
            <Loading label="Loading repair history..." />
          ) : rows.length === 0 ? (
            <div className="empty-state">
              <strong>No maintenance records yet</strong>
              Complete a work order or preventive maintenance task to build asset history.
            </div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Completed</th>
                  <th>Machine</th>
                  <th>Type</th>
                  <th>Summary / Root Cause</th>
                  <th>Parts Used</th>
                  <th>Engineer</th>
                  <th>Downtime</th>
                  <th>Labor</th>
                  <th>Parts</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="tabular" style={{ whiteSpace: "nowrap" }}>
                      {fmtDateTime(r.completed_at)}
                    </td>
                    <td>
                      <strong className="mono">{r.machine_code}</strong>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {r.machine_name}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          r.repair_type === "BREAKDOWN_REPAIR"
                            ? "badge-danger"
                            : "badge-success"
                        }`}
                      >
                        {r.repair_type_display}
                      </span>
                    </td>
                    <td style={{ maxWidth: 260 }}>
                      <strong>{r.summary}</strong>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {r.root_cause}
                      </div>
                    </td>
                    <td style={{ maxWidth: 200 }}>{r.parts_used_summary || "—"}</td>
                    <td>{r.performed_by_name}</td>
                    <td className="tabular">{Number(r.downtime_hours).toFixed(1)} hrs</td>
                    <td className="tabular">{fmtCurrency(r.labor_cost)}</td>
                    <td className="tabular">{fmtCurrency(r.parts_cost)}</td>
                    <td className="tabular">
                      <strong>{fmtCurrency(r.total_cost)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
