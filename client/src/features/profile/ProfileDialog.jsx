import { useState } from "react";
import api from "../../lib/api.js";
import "./ProfileDialog.css";

export default function ProfileDialog({ user, onClose, onUpdate, onSignOut }) {
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  async function saveProfile(event) {
    event.preventDefault(); setNotice(""); setError(""); const formElement = event.currentTarget;
    const form = new FormData(event.currentTarget);
    try {
      const result = await api("/api/profile", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ displayName: form.get("displayName"), email: form.get("email"), currentPassword: form.get("currentPassword") }) });
      onUpdate(result.user); setNotice("Profile updated."); formElement.reset();
    } catch (cause) { setError(cause.message); }
  }
  async function changePassword(event) {
    event.preventDefault(); setNotice(""); setError(""); const formElement = event.currentTarget;
    const form = new FormData(event.currentTarget);
    try {
      await api("/api/profile/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ currentPassword: form.get("currentPassword"), newPassword: form.get("newPassword") }) });
      setNotice("Password changed."); formElement.reset();
    } catch (cause) { setError(cause.message); }
  }
  return <div className="dialog-backdrop" onMouseDown={event => event.target === event.currentTarget && onClose()}><section className="profile-dialog react-dialog">
    <div className="profile-heading"><div><p className="eyebrow">ACCOUNT SETTINGS</p><h2>Your profile</h2></div><button className="close-button" onClick={onClose} aria-label="Close">×</button></div>
    <form className="account-form" onSubmit={saveProfile}><label>Name<input name="displayName" defaultValue={user.displayName} minLength="2" maxLength="80" required /></label><label>Email<input name="email" type="email" defaultValue={user.email} required /></label><label>Current password<input name="currentPassword" type="password" required /></label><button className="primary-button">Save profile</button></form>
    <form className="account-form password-form" onSubmit={changePassword}><h3>Change password</h3><label>Current password<input name="currentPassword" type="password" required /></label><label>New password<input name="newPassword" type="password" minLength="12" required /></label><button className="secondary-button">Update password</button></form>
    <p className={`form-notice ${notice ? "success" : ""}`}>{notice || error}</p><button className="account-button signout-dialog" onClick={onSignOut}>Sign out</button>
  </section></div>;
}

