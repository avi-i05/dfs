import { useCallback, useEffect, useRef, useState } from "react";
import api from "../../lib/api.js";
import { formatBytes } from "../../utils/format.js";
import "./AdminDashboard.css";

export default function AdminDashboard() {
  const [data, setData] = useState(null);
  const [users, setUsers] = useState([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const refreshInFlight = useRef(false);
  const refresh = useCallback(async () => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    try {
      const [overview, accounts] = await Promise.all([api("/api/admin/overview"), api("/api/admin/users")]);
      setData(overview); setUsers(accounts); setError("");
    } finally { refreshInFlight.current = false; }
  }, []);
  useEffect(() => { refresh().catch(cause => setError(cause.message)); }, [refresh]);
  useEffect(() => {
    const timer = setInterval(() => refresh().catch(cause => setError(cause.message)), 10000);
    return () => clearInterval(timer);
  }, [refresh]);
  async function repair() {
    setBusy(true); setError("");
    try { await api("/api/admin/repair", { method: "POST" }); await refresh(); }
    catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }
  async function setDisabled(user) {
    const disabled = !user.disabled;
    if (!window.confirm(`${disabled ? "Disable" : "Enable"} ${user.email}?`)) return;
    try { await api(`/api/admin/users/${encodeURIComponent(user.id)}/status`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ disabled }) }); await refresh(); }
    catch (cause) { setError(cause.message); }
  }
  if (!data) return <section className="admin-screen"><p className="notice">{error || "Loading administrator dashboard…"}</p></section>;
  const stats = data.stats;
  const visibleUsers = users.filter(user => `${user.displayName} ${user.email}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <section className="admin-screen"><section className="intro simple-intro admin-intro"><div><p className="eyebrow">SYSTEM MANAGEMENT</p><h1>Admin<br /><em>dashboard.</em></h1><p className="lede">Monitor storage nodes, replica health, and user accounts.</p></div></section>
    <div className="admin-metrics">{[["ACCOUNTS", stats.users], ["FILES STORED", stats.files], ["LOGICAL STORAGE", formatBytes(stats.storageBytes)], ["CHUNKS", stats.chunks]].map(([label, value]) => <div className="admin-metric" key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
    <div className="admin-grid"><article className="panel admin-panel"><div className="panel-heading"><div><p className="eyebrow">CLUSTER · LIVE</p><h2>Storage nodes</h2><small className="panel-hint">Health checks refresh automatically.</small></div><button className="text-button" onClick={() => refresh().catch(cause => setError(cause.message))}>↻ Refresh</button></div>{data.nodes.map(node => <div className="admin-row" key={node.id}><div className="admin-row-main"><span className={`health-dot ${node.online ? "online" : "offline"}`} /><div><strong>{node.name}</strong><small>{node.role} · paired with node {node.pairedWith}</small>{!node.online && <small className="node-failure-reason">{node.failureReason || "Health check failed"}</small>}</div></div><div className="admin-row-meta"><span className={`health-label ${node.online ? "online" : "offline"}`}>{node.online ? `ONLINE · ${node.latencyMs} ms` : "OFFLINE"}</span><small>{node.storedCopies} copies</small></div></div>)}</article>
      <article className="panel admin-panel"><div className="panel-heading"><div><p className="eyebrow">DATA HEALTH</p><h2>Replica repair</h2></div><span className={`repair-state ${data.repair.running ? "running" : ""}`}>{data.repair.running ? "IN PROGRESS" : data.repair.error ? "NEEDS ATTENTION" : "MONITORED"}</span></div><p className="admin-copy">{data.repair.running ? "Checking copies and restoring missing replicas. This panel updates automatically." : data.repair.completedAt ? `Last run: ${data.repair.repairedCopies} copies restored · ${data.repair.missingCopies} still missing · ${data.repair.unavailableChunks} unreadable chunks.` : "Replica health is checked in the background. You can also start a check now."}</p>{data.repair.error && <p className="repair-error">{data.repair.error}</p>}<button className="primary-button" disabled={busy || data.repair.running} onClick={repair}>{busy || data.repair.running ? "Repair running…" : "Check and repair now"}</button>{data.repair.completedAt && <small className="repair-time">Updated {new Date(data.repair.completedAt).toLocaleString()}</small>}</article>
      <article className="panel admin-panel admin-users-panel"><div className="panel-heading"><div><p className="eyebrow">ACCOUNTS</p><h2>User management</h2></div><input className="admin-user-search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Find a person or email" aria-label="Search users" /></div>{visibleUsers.length ? visibleUsers.map(user => <div className="admin-user-row" key={user.id}><div className="admin-user-info"><strong>{user.displayName}{user.isAdmin ? " · Admin" : ""}</strong><small>{user.email}</small><small>{user.fileCount} files · {formatBytes(user.storageBytes)} · joined {new Date(user.createdAt).toLocaleDateString()}</small></div><div className="admin-row-meta"><span className={`account-state ${user.disabled ? "disabled" : "active"}`}>{user.disabled ? "DISABLED" : "ACTIVE"}</span>{!user.isAdmin && <button className={`action-button ${user.disabled ? "" : "delete"}`} onClick={() => setDisabled(user)}>{user.disabled ? "Enable" : "Disable"}</button>}</div></div>) : <p className="admin-copy">No accounts match “{query}”.</p>}</article>
    </div>{error && <p className="notice">{error}</p>}</section>;
}

