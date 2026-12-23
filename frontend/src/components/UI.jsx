import React, { useEffect } from "react";
import { Icon } from "./Icons";

export function fmtCurrency(val) {
  const num = Number(val || 0);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function fmtDate(val) {
  if (!val) return "—";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val;
  return d.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function fmtDateTime(val) {
  if (!val) return "—";
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function exportToCsv(filename, headers, rows) {
  const escape = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const csv = [headers.map(escape).join(","), ...rows.map((r) => r.map(escape).join(","))].join(
    "\n"
  );
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const STATUS_MAP = {
  ACTIVE: { cls: "badge-success", label: "Active" },
  UNDER_MAINTENANCE: { cls: "badge-warning", label: "Under Maintenance" },
  BREAKDOWN: { cls: "badge-danger", label: "Breakdown" },
  DECOMMISSIONED: { cls: "badge-neutral", label: "Decommissioned" },
  OPEN: { cls: "badge-danger", label: "Open" },
  ASSIGNED: { cls: "badge-primary", label: "Assigned" },
  IN_PROGRESS: { cls: "badge-warning", label: "In Progress" },
  WAITING_PARTS: { cls: "badge-info", label: "Waiting Parts" },
  RESOLVED: { cls: "badge-success", label: "Resolved" },
  COMPLETED: { cls: "badge-success", label: "Completed" },
  CLOSED: { cls: "badge-neutral", label: "Closed" },
  CANCELLED: { cls: "badge-neutral", label: "Cancelled" },
  PENDING: { cls: "badge-info", label: "Scheduled" },
  UPCOMING: { cls: "badge-warning", label: "Due Soon" },
  OVERDUE: { cls: "badge-danger", label: "Overdue" },
};

export function StatusBadge({ status }) {
  const meta = STATUS_MAP[status] || { cls: "badge-neutral", label: status || "Unknown" };
  return (
    <span className={`badge ${meta.cls}`}>
      <span className="badge-dot" />
      {meta.label}
    </span>
  );
}

const PRIORITY_MAP = {
  LOW: { cls: "badge-neutral", label: "Low" },
  MEDIUM: { cls: "badge-info", label: "Medium" },
  HIGH: { cls: "badge-warning", label: "High" },
  CRITICAL: { cls: "badge-danger", label: "Critical" },
};

export function PriorityBadge({ priority }) {
  const meta = PRIORITY_MAP[priority] || { cls: "badge-neutral", label: priority || "—" };
  return <span className={`badge ${meta.cls}`}>{meta.label}</span>;
}

export function Modal({ title, onClose, children, footer, large = false }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className={`modal ${large ? "modal-lg" : ""}`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close modal">
            <Icon.Close />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

export function Loading({ label = "Loading data..." }) {
  return (
    <div className="loading-state">
      <div className="spinner" />
      <span>{label}</span>
    </div>
  );
}

export function ToastContainer({ toasts }) {
  if (!toasts.length) return null;
  return (
    <div className="toast-container">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.type || "info"}`}>
          {t.message}
        </div>
      ))}
    </div>
  );
}
