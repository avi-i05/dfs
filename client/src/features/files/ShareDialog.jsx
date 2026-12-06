import { useEffect, useState } from "react";
import api from "../../lib/api.js";
import Icon from "../../components/Icon.jsx";

export default function ShareDialog({ file, onClose }) {
  const [email, setEmail] = useState("");
  const [shares, setShares] = useState([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function loadShares() {
    setShares(await api(`/api/files/${encodeURIComponent(file.id)}/shares`));
  }

  useEffect(() => { loadShares().catch(cause => setError(cause.message)); }, [file.id]);

  async function share(event) {
    event.preventDefault(); setBusy(true); setError(""); setNotice("");
    try {
      await api(`/api/files/${encodeURIComponent(file.id)}/shares`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }),
      });
      setEmail(""); setNotice("File shared. They can find it in Shared with me."); await loadShares();
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }

  async function revoke(share) {
    if (!window.confirm(`Remove access for ${share.email}?`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      await api(`/api/files/${encodeURIComponent(file.id)}/shares/${encodeURIComponent(share.id)}`, { method: "DELETE" });
      setShares(current => current.filter(item => item.id !== share.id)); setNotice("Access removed.");
    } catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }

  return <div className="modal-scrim" onMouseDown={event => event.target === event.currentTarget && onClose()}>
    <section className="app-modal share-modal" role="dialog" aria-modal="true" aria-labelledby="share-dialog-title">
      <button className="modal-close" aria-label="Close" onClick={onClose}><Icon name="close" size={18} /></button>
      <span className="modal-icon"><Icon name="share" size={21} /></span>
      <p className="section-kicker">PASS IT ALONG</p>
      <h2 id="share-dialog-title">Share this file</h2>
      <p className="modal-copy share-file-name" title={file.name}>{file.name}</p>
      <form className="share-form" onSubmit={share}>
        <label className="field-label">Account email<input autoFocus type="email" autoComplete="email" maxLength={254} value={email} onChange={event => setEmail(event.target.value)} placeholder="friend@example.com" required /></label>
        <small>They’ll be able to view and download this file. Only registered accounts can receive files.</small>
        <button className="button button-primary" disabled={busy || !email.trim()}><Icon name="share" size={15} />{busy ? "Please wait…" : "Share file"}</button>
      </form>
      {error && <p className="inline-error" role="alert">{error}</p>}
      {notice && <p className="share-notice" role="status">{notice}</p>}
      <div className="share-list-heading"><strong>People with access</strong><span>{shares.length}</span></div>
      {shares.length ? <ul className="share-list">{shares.map(share => <li key={share.id}><span className="avatar-circle">{share.displayName?.slice(0, 1).toUpperCase() || "U"}</span><span className="share-person"><strong>{share.displayName}</strong><small>{share.email}</small></span><button disabled={busy} onClick={() => revoke(share)}>Remove</button></li>)}</ul> : <p className="share-empty">Just you for now. Add someone above when you’re ready.</p>}
      <div className="modal-actions"><button className="button button-quiet" onClick={onClose}>Done</button></div>
    </section>
  </div>;
}
