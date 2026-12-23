import React, { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Icon } from "../components/Icons";
import { fmtCurrency, fmtDate, Loading, StatusBadge } from "../components/UI";

function DonutChart({ segments, total }) {
  const radius = 56;
  const strokeWidth = 18;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  return (
    <div className="donut-wrap">
      <svg width="148" height="148" viewBox="0 0 148 148" style={{ flexShrink: 0 }}>
        <circle
          cx="74"
          cy="74"
          r={radius}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth={strokeWidth}
        />
        {segments
          .filter((s) => s.count > 0)
          .map((seg) => {
            const pct = total > 0 ? seg.count / total : 0;
            const dash = pct * circumference;
            const circle = (
              <circle
                key={seg.status}
                cx="74"
                cy="74"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dash} ${circumference - dash}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 74 74)"
              />
            );
            offset += dash;
            return circle;
          })}
        <text
          x="74"
          y="70"
          textAnchor="middle"
          fontSize="26"
          fontWeight="800"
          fill="#0f172a"
        >
          {total}
        </text>
        <text x="74" y="88" textAnchor="middle" fontSize="11" fontWeight="600" fill="#64748b">
          MACHINES
        </text>
      </svg>

      <div className="status-bar-list" style={{ flex: 1, minWidth: 160 }}>
        {segments.map((s) => (
          <div className="status-bar-row" key={s.status}>
            <div className="status-bar-meta">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 999,
                    background: s.color,
                    display: "inline-block",
                  }}
                />
                {s.label}
              </span>
              <span className="tabular">{s.count}</span>
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                style={{
                  width: `${total > 0 ? (s.count / total) * 100 : 0}%`,
                  background: s.color,
                }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function DashboardPage({ notify }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [trendMode, setTrendMode] = useState("expense");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get("/dashboard/analytics/");
      setData(res);
    } catch (err) {
      notify?.(err.message, "error");
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading && !data) return <Loading label="Loading plant analytics..." />;
  if (!data) return null;

  const { kpis, machine_status_distribution, frequently_failing_machines, monthly_trends, upcoming_pm_list, low_stock_list, recent_repairs } = data;
  const maxTrend = Math.max(
    1,
    ...monthly_trends.map((m) => (trendMode === "expense" ? m.expense : m.breakdowns))
  );

  return (
    <div>
      {(kpis.breakdown_machines > 0 || kpis.overdue_pm > 0 || kpis.low_stock_parts > 0) && (
        <div className="alert alert-warning">
          <span>
            <strong>Action Needed:</strong>{" "}
            {kpis.breakdown_machines} machine(s) currently down • {kpis.overdue_pm} overdue PM
            task(s) • {kpis.low_stock_parts} spare part(s) below reorder threshold.
          </span>
          <div style={{ display: "flex", gap: 8 }}>
            <Link to="/breakdowns" className="btn btn-sm btn-danger">
              View Breakdowns
            </Link>
            <Link to="/inventory" className="btn btn-sm btn-outline">
              Restock Parts
            </Link>
          </div>
        </div>
      )}

      <div className="kpi-grid">
        <div className="kpi-card" style={{ "--kpi-color": "#1e40af" }}>
          <div className="kpi-top">
            <span>Total Machines</span>
            <Icon.Machine size={16} />
          </div>
          <div className="kpi-value">{kpis.total_machines}</div>
          <div className="kpi-sub">
            {kpis.active_machines} active • {kpis.under_maintenance} in maintenance
          </div>
        </div>

        <div className="kpi-card" style={{ "--kpi-color": "#dc2626" }}>
          <div className="kpi-top">
            <span>Total Breakdowns</span>
            <Icon.Breakdown size={16} />
          </div>
          <div className="kpi-value">{kpis.total_breakdowns}</div>
          <div className="kpi-sub">
            {kpis.open_breakdowns} open • {kpis.active_work_orders} active work orders
          </div>
        </div>

        <div className="kpi-card" style={{ "--kpi-color": "#d97706" }}>
          <div className="kpi-top">
            <span>Machine Downtime</span>
            <Icon.History size={16} />
          </div>
          <div className="kpi-value">{kpis.total_downtime_hours.toFixed(1)} hrs</div>
          <div className="kpi-sub">
            Est. production loss: {fmtCurrency(kpis.estimated_downtime_loss)}
          </div>
        </div>

        <div className="kpi-card" style={{ "--kpi-color": "#059669" }}>
          <div className="kpi-top">
            <span>Maintenance Expenses</span>
            <Icon.WorkOrder size={16} />
          </div>
          <div className="kpi-value">{fmtCurrency(kpis.total_maintenance_expense)}</div>
          <div className="kpi-sub">
            Labor {fmtCurrency(kpis.total_labor_cost)} • Parts {fmtCurrency(kpis.total_parts_cost)}
          </div>
        </div>

        <div className="kpi-card" style={{ "--kpi-color": "#7c3aed" }}>
          <div className="kpi-top">
            <span>Inventory Alerts</span>
            <Icon.Inventory size={16} />
          </div>
          <div className="kpi-value">{kpis.low_stock_parts}</div>
          <div className="kpi-sub">
            {kpis.total_parts} SKUs • {fmtCurrency(kpis.inventory_value)} on hand
          </div>
        </div>
      </div>

      <div className="dashboard-grid-2">
        <div className="card">
          <div className="card-header">
            <div>
              <h3>6-Month Maintenance Trend</h3>
              <p>
                {trendMode === "expense"
                  ? "Total repair & PM cost per month (labor + spare parts)"
                  : "Reported machine breakdown incidents per month"}
              </p>
            </div>
            <div className="tab-bar">
              <button
                className={trendMode === "expense" ? "active" : ""}
                onClick={() => setTrendMode("expense")}
              >
                Expenses
              </button>
              <button
                className={trendMode === "breakdowns" ? "active" : ""}
                onClick={() => setTrendMode("breakdowns")}
              >
                Breakdowns
              </button>
            </div>
          </div>
          <div className="card-body">
            <div className="chart-bars">
              {monthly_trends.map((m) => {
                const rawVal = trendMode === "expense" ? m.expense : m.breakdowns;
                const heightPct = Math.max(4, Math.round((rawVal / maxTrend) * 100));
                return (
                  <div className="chart-col" key={m.month} title={`${m.month}: ${rawVal}`}>
                    <div className="chart-value-label">
                      {trendMode === "expense"
                        ? rawVal > 0
                          ? `$${Math.round(rawVal)}`
                          : "$0"
                        : rawVal}
                    </div>
                    <div className="chart-bar-wrap">
                      <div
                        className="chart-bar"
                        style={{
                          height: `${heightPct}%`,
                          background:
                            trendMode === "expense"
                              ? "linear-gradient(180deg, #1e40af 0%, #3b82f6 100%)"
                              : "linear-gradient(180deg, #dc2626 0%, #f59e0b 100%)",
                        }}
                      />
                    </div>
                    <div className="chart-month">{m.label}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h3>Machine Fleet Status</h3>
              <p>Live operational availability across plant bays</p>
            </div>
            <Link to="/machines" className="btn btn-sm btn-outline">
              All Machines
            </Link>
          </div>
          <div className="card-body">
            <DonutChart
              segments={machine_status_distribution}
              total={kpis.total_machines}
            />
          </div>
        </div>
      </div>

      <div className="dashboard-grid-equal">
        <div className="card">
          <div className="card-header">
            <div>
              <h3>Frequently Failing Machines</h3>
              <p>Assets ranked by total breakdown frequency</p>
            </div>
          </div>
          <div className="table-wrap">
            {frequently_failing_machines.length === 0 ? (
              <div className="empty-state">No breakdown history yet.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Machine</th>
                    <th>Status</th>
                    <th>Breakdowns</th>
                    <th>Downtime</th>
                    <th>Total Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {frequently_failing_machines.map((m) => (
                    <tr key={m.id}>
                      <td>
                        <strong className="mono">{m.machine_id}</strong>
                        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{m.name}</div>
                      </td>
                      <td>
                        <StatusBadge status={m.status} />
                      </td>
                      <td className="tabular">
                        <strong style={{ color: "var(--danger)" }}>{m.breakdown_count}</strong>
                      </td>
                      <td className="tabular">{m.downtime_hours.toFixed(1)} hrs</td>
                      <td className="tabular">{fmtCurrency(m.maintenance_cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h3>Preventive Maintenance Watchlist</h3>
              <p>Overdue and upcoming scheduled tasks</p>
            </div>
            <Link to="/maintenance" className="btn btn-sm btn-outline">
              Open Schedule
            </Link>
          </div>
          <div className="table-wrap">
            {upcoming_pm_list.length === 0 ? (
              <div className="empty-state">All preventive maintenance tasks are complete!</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Task</th>
                    <th>Due Date</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {upcoming_pm_list.map((pm) => (
                    <tr key={pm.id}>
                      <td>
                        <strong>{pm.title}</strong>
                        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                          <span className="mono">{pm.machine_code}</span> • {pm.frequency_display}
                        </div>
                      </td>
                      <td className="tabular">{fmtDate(pm.next_due_date)}</td>
                      <td>
                        <StatusBadge status={pm.computed_status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>

      <div className="dashboard-grid-equal">
        <div className="card">
          <div className="card-header">
            <div>
              <h3>Low-Stock Spare Parts</h3>
              <p>Items at or below reorder threshold</p>
            </div>
            <Link to="/inventory" className="btn btn-sm btn-outline">
              Manage Stock
            </Link>
          </div>
          <div className="table-wrap">
            {low_stock_list.length === 0 ? (
              <div className="empty-state">All spare parts are healthy above reorder levels.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Part</th>
                    <th>Available</th>
                    <th>Reorder At</th>
                  </tr>
                </thead>
                <tbody>
                  {low_stock_list.map((p) => (
                    <tr key={p.id}>
                      <td>
                        <strong className="mono">{p.part_number}</strong>
                        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>{p.name}</div>
                      </td>
                      <td>
                        <span className="badge badge-danger tabular">
                          {p.quantity_available} {p.unit}
                        </span>
                      </td>
                      <td className="tabular">
                        {p.reorder_level} {p.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <div>
              <h3>Recent Repair History</h3>
              <p>Latest completed maintenance logs</p>
            </div>
            <Link to="/history" className="btn btn-sm btn-outline">
              Full Log
            </Link>
          </div>
          <div className="table-wrap">
            {recent_repairs.length === 0 ? (
              <div className="empty-state">No repairs recorded yet.</div>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Summary</th>
                    <th>Engineer</th>
                    <th>Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {recent_repairs.map((h) => (
                    <tr key={h.id}>
                      <td>
                        <strong>{h.summary}</strong>
                        <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                          <span className="mono">{h.machine_code}</span> • {fmtDate(h.completed_at)}
                        </div>
                      </td>
                      <td>{h.performed_by_name}</td>
                      <td className="tabular">
                        <strong>{fmtCurrency(h.total_cost)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
