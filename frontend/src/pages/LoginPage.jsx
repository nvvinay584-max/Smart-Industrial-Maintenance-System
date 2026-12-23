import React, { useState } from "react";
import { api, saveAuth } from "../api";
import { Icon } from "../components/Icons";

export default function LoginPage({ onAuth }) {
  const [mode, setMode] = useState("login");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    username: "",
    password: "",
    email: "",
    first_name: "",
    last_name: "",
    role: "TECHNICIAN",
    department: "Production",
  });

  const setField = (key, val) => setForm((prev) => ({ ...prev, [key]: val }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const payload =
        mode === "login"
          ? { username: form.username, password: form.password }
          : form;
      const endpoint = mode === "login" ? "/auth/login/" : "/auth/register/";
      const data = await api.post(endpoint, payload);
      saveAuth(data.token, data.user);
      onAuth(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (username, password) => {
    setMode("login");
    setError("");
    setForm((prev) => ({ ...prev, username, password }));
  };

  return (
    <div className="auth-shell">
      <div className="auth-hero">
        <div className="auth-brand">
          <div className="brand-mark">
            <Icon.Bolt size={20} />
          </div>
          <div>
            <strong style={{ fontSize: 18, letterSpacing: "-0.02em", display: "block" }}>
              TorqCMMS
            </strong>
            <span style={{ fontSize: 11, color: "#94a3b8", textTransform: "uppercase", letterSpacing: "0.08em" }}>
              Smart Industrial Maintenance
            </span>
          </div>
        </div>

        <div className="auth-hero-copy">
          <span className="auth-eyebrow">Digitize Assets • Prevent Failures</span>
          <h1>Centralized maintenance workflows for modern factories.</h1>
          <p>
            Replace scattered spreadsheets and paper registers with real-time breakdown reporting,
            preventive maintenance schedules, atomic spare parts inventory tracking, and executive
            downtime cost analytics.
          </p>
        </div>

        <div className="auth-stats">
          <div className="auth-stat">
            <strong>20+ Assets</strong>
            <span>Tracked with full lifecycle history</span>
          </div>
          <div className="auth-stat">
            <strong>Atomic SQL</strong>
            <span>Zero stock drift on work orders</span>
          </div>
          <div className="auth-stat">
            <strong>3 Roles</strong>
            <span>Manager, Engineer & Technician</span>
          </div>
        </div>
      </div>

      <div className="auth-panel">
        <div className="auth-card">
          <h2>{mode === "login" ? "Sign in to TorqCMMS" : "Create team account"}</h2>
          <p className="subtitle">
            {mode === "login"
              ? "Access your plant maintenance command center."
              : "Register as a Manager, Engineer, or Technician."}
          </p>

          <div className="auth-tabs">
            <button
              type="button"
              className={mode === "login" ? "active" : ""}
              onClick={() => {
                setMode("login");
                setError("");
              }}
            >
              Sign In
            </button>
            <button
              type="button"
              className={mode === "register" ? "active" : ""}
              onClick={() => {
                setMode("register");
                setError("");
              }}
            >
              Register
            </button>
          </div>

          {error && <div className="alert alert-danger">{error}</div>}

          <form onSubmit={handleSubmit}>
            {mode === "register" && (
              <div className="form-grid">
                <div className="form-field">
                  <label>First name</label>
                  <input
                    className="input"
                    required
                    value={form.first_name}
                    onChange={(e) => setField("first_name", e.target.value)}
                    placeholder="e.g. Alex"
                  />
                </div>
                <div className="form-field">
                  <label>Last name</label>
                  <input
                    className="input"
                    value={form.last_name}
                    onChange={(e) => setField("last_name", e.target.value)}
                    placeholder="e.g. Rivera"
                  />
                </div>
              </div>
            )}

            <div className="form-field">
              <label>Username</label>
              <input
                className="input"
                required
                autoComplete="username"
                value={form.username}
                onChange={(e) => setField("username", e.target.value)}
                placeholder="Enter username"
              />
            </div>

            {mode === "register" && (
              <>
                <div className="form-field">
                  <label>Email</label>
                  <input
                    type="email"
                    className="input"
                    required
                    value={form.email}
                    onChange={(e) => setField("email", e.target.value)}
                    placeholder="alex@factory.com"
                  />
                </div>
                <div className="form-grid">
                  <div className="form-field">
                    <label>Role</label>
                    <select
                      className="select"
                      value={form.role}
                      onChange={(e) => setField("role", e.target.value)}
                    >
                      <option value="MANAGER">Factory Manager</option>
                      <option value="ENGINEER">Maintenance Engineer</option>
                      <option value="TECHNICIAN">Technician</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label>Department</label>
                    <input
                      className="input"
                      value={form.department}
                      onChange={(e) => setField("department", e.target.value)}
                    />
                  </div>
                </div>
              </>
            )}

            <div className="form-field">
              <label>Password</label>
              <input
                type="password"
                className="input"
                required
                minLength={mode === "register" ? 6 : 1}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
                value={form.password}
                onChange={(e) => setField("password", e.target.value)}
                placeholder="Enter password"
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              style={{ width: "100%", padding: "11px 16px", marginTop: 6 }}
              disabled={loading}
            >
              {loading
                ? "Authenticating..."
                : mode === "login"
                ? "Sign In"
                : "Create Account"}
            </button>
          </form>

          <div className="demo-box">
            <div className="demo-box-title">Quick-fill demo accounts</div>
            <div className="demo-grid">
              <button
                type="button"
                className="demo-btn"
                onClick={() => quickFill("manager", "manager123")}
              >
                <strong>Manager</strong>
                <span>manager</span>
              </button>
              <button
                type="button"
                className="demo-btn"
                onClick={() => quickFill("engineer", "engineer123")}
              >
                <strong>Engineer</strong>
                <span>engineer</span>
              </button>
              <button
                type="button"
                className="demo-btn"
                onClick={() => quickFill("technician", "tech123")}
              >
                <strong>Technician</strong>
                <span>technician</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
