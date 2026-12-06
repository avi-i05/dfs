import { useState } from "react";
import api from "../../lib/api.js";
import Brand from "../../components/Brand.jsx";
import "./AuthPage.css";

export default function AuthPage({ onSignedIn }) {
  const [mode, setMode] = useState("signin");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";
  async function submit(event) {
    event.preventDefault(); setError("");
    const form = new FormData(event.currentTarget);
    if (signup && form.get("password") !== form.get("confirmPassword")) return setError("The passwords do not match.");
    setBusy(true);
    try {
      const user = await api(`/api/auth/${signup ? "signup" : "signin"}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), password: form.get("password"), ...(signup ? { displayName: form.get("displayName") } : {}) }),
      });
      onSignedIn(user.user);
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }
  return <section className="auth-screen"><div className="auth-card">
    <div className="auth-brand"><Brand /></div><p className="eyebrow">YOUR ACCOUNT</p>
    <h1>{signup ? "Create your account." : "Welcome back."}</h1>
    <p className="auth-copy">{signup ? "Your private space for distributed files." : "Sign in to open your files."}</p>
    <form className="account-form" onSubmit={submit}>
      {signup && <label>Name<input name="displayName" autoComplete="name" minLength="2" maxLength="80" required /></label>}
      <label>Email<input name="email" type="email" autoComplete="email" maxLength="254" required /></label>
      <label>Password<input name="password" type="password" autoComplete={signup ? "new-password" : "current-password"} minLength="12" required /></label>
      {signup && <label>Confirm password<input name="confirmPassword" type="password" autoComplete="new-password" minLength="12" required /></label>}
      <button className="primary-button" disabled={busy}>{busy ? "Please wait…" : signup ? "Create account" : "Sign in"}</button>
    </form>
    <p className="form-notice">{error}</p><p className="auth-switch">{signup ? "Already have an account?" : "New here?"} <button className="link-button" onClick={() => { setMode(signup ? "signin" : "signup"); setError(""); }}>{signup ? "Sign in" : "Create an account"}</button></p>
    <small className="password-hint">Passwords must be at least 12 characters.</small>
  </div></section>;
}

