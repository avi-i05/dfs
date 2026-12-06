import { useEffect, useMemo, useState } from "react";
import api from "./lib/api.js";
import Brand from "./components/Brand.jsx";
import AuthPage from "./features/auth/AuthPage.jsx";
import ProfileDialog from "./features/profile/ProfileDialog.jsx";
import FileManager from "./features/files/FileManager.jsx";
import AdminDashboard from "./features/admin/AdminDashboard.jsx";
import Icon from "./components/Icon.jsx";

export default function App() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState("files");
  const [profile, setProfile] = useState(false);
  useEffect(() => { api("/api/auth/me").then(result => setUser(result.user)).catch(() => {}).finally(() => setLoading(false)); }, []);
  const title = useMemo(() => view === "admin" ? "Admin dashboard" : "My Files", [view]);
  useEffect(() => { document.title = title; }, [title]);
  async function signOut() { await fetch("/api/auth/signout", { method: "POST" }).catch(() => {}); setProfile(false); setUser(null); setView("files"); }
  if (loading) return <div className="auth-screen"><p className="auth-copy">Loading your account…</p></div>;
  if (!user) return <AuthPage onSignedIn={setUser} />;
  return <div className="app-shell">
    <header className="app-topbar"><Brand /><div className="topbar-center"><span className="service-indicator" /><span>Your own little corner of the network</span></div><div className="topbar-actions">{user.isAdmin && <button className={`topbar-link ${view === "admin" ? "topbar-link-active" : ""}`} onClick={() => setView(view === "admin" ? "files" : "admin")}>{view === "admin" ? <><Icon name="folder" size={16} />My files</> : "Admin dashboard"}</button>}<span className="topbar-divider" /><button className="user-menu" onClick={() => setProfile(true)}><span className="avatar-circle">{user.displayName?.slice(0, 1).toUpperCase() || "U"}</span><span className="user-menu-copy"><strong>{user.displayName}</strong><small>Your account</small></span><Icon name="chevron" size={15} /></button></div></header>
    <main className="app-content">{view === "admin" && user.isAdmin ? <AdminDashboard /> : <FileManager user={user} />}</main>
    {profile && <ProfileDialog user={user} onClose={() => setProfile(false)} onUpdate={setUser} onSignOut={signOut} />}
  </div>;
}
