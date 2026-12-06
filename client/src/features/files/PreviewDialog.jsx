import { useEffect, useMemo, useState } from "react";
import { formatBytes } from "../../utils/format.js";
import Icon from "../../components/Icon.jsx";
import { languageLabel, previewKind } from "./preview.js";

async function responseError(response) {
  const data = await response.json().catch(() => ({}));
  return data.error || "Could not open this file.";
}

export default function PreviewDialog({ file, shared = false, onClose, onSaved }) {
  const kind = useMemo(() => previewKind(file), [file]);
  const contentUrl = shared ? `/api/shared-with-me/${encodeURIComponent(file.id)}/content` : `/api/files/${encodeURIComponent(file.id)}/content`;
  const downloadUrl = shared ? `/api/shared-with-me/${encodeURIComponent(file.id)}/download` : `/api/files/${encodeURIComponent(file.id)}/download`;
  const [text, setText] = useState("");
  const [savedText, setSavedText] = useState("");
  const [loading, setLoading] = useState(kind === "text");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const dirty = text !== savedText;
  function close() {
    if (dirty && !window.confirm("You have unsaved edits. Close and discard them?")) return;
    onClose();
  }

  useEffect(() => {
    if (kind !== "text") { setLoading(false); return; }
    let active = true;
    setLoading(true); setError(""); setLoadError("");
    fetch(contentUrl).then(async response => {
      if (!response.ok) throw new Error(await responseError(response));
      return response.text();
    }).then(value => {
      if (active) { setText(value); setSavedText(value); }
    }).catch(cause => { if (active) setLoadError(cause.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [contentUrl, kind]);

  useEffect(() => {
    const closeOnEscape = event => { if (event.key === "Escape") close(); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [dirty, onClose]);

  async function save() {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await fetch(contentUrl, { method: "PUT", headers: { "Content-Type": "text/plain; charset=utf-8" }, body: text });
      if (!response.ok) throw new Error(await responseError(response));
      setSavedText(text); setNotice("Saved. Your changes are in storage.");
      await onSaved?.();
    } catch (cause) { setError(cause.message); }
    finally { setSaving(false); }
  }

  return <div className="modal-scrim preview-scrim" onMouseDown={event => event.target === event.currentTarget && close()}>
    <section className={`preview-dialog preview-${kind || "other"}`} role="dialog" aria-modal="true" aria-labelledby="preview-title">
      <header className="preview-header">
        <span className="preview-file-mark"><Icon name={kind === "image" ? "image" : kind === "text" ? "edit" : "file"} size={18} /></span>
        <div className="preview-file-heading"><strong id="preview-title" title={file.name}>{file.name}</strong><small>{shared ? `Shared by ${file.ownerName}` : formatBytes(file.size)}{kind === "text" ? ` · ${languageLabel(file)}${shared ? " · view only" : ""}` : ""}</small></div>
        <a className="preview-download" href={downloadUrl}><Icon name="download" size={16} /><span>Download</span></a>
        <button className="modal-close" aria-label="Close preview" onClick={close}><Icon name="close" size={18} /></button>
      </header>
      {(loadError || error) && <div className="preview-error" role="alert">{loadError || error}</div>}
      {kind === "text" ? <>
        <div className="editor-toolbar"><span>{shared ? "Read only" : dirty ? "Unsaved changes" : "All changes saved"}</span>{!shared && <button className="button button-primary" onClick={save} disabled={!dirty || saving || Boolean(loadError)}>{saving ? "Saving…" : "Save changes"}</button>}</div>
        {loading ? <div className="preview-loading">Opening your file…</div> : <textarea className="text-editor" value={text} onChange={event => setText(event.target.value)} onKeyDown={event => { if (event.key === "Tab" && !shared) { event.preventDefault(); const target = event.currentTarget; const start = target.selectionStart; const end = target.selectionEnd; const updated = `${text.slice(0, start)}  ${text.slice(end)}`; setText(updated); requestAnimationFrame(() => target.setSelectionRange(start + 2, start + 2)); } }} readOnly={shared || Boolean(loadError)} spellCheck={false} autoCapitalize="off" autoCorrect="off" aria-label={`${shared ? "View" : "Edit"} ${file.name}`} />}
        {notice && <div className="preview-notice" role="status">{notice}</div>}
      </> : <div className="preview-body">
        {kind === "image" && <img className="preview-image" src={contentUrl} alt={file.name} />}
        {kind === "video" && <video className="preview-video" src={contentUrl} controls autoPlay={false}>Your browser can’t play this video.</video>}
        {kind === "audio" && <div className="audio-preview"><span><Icon name="file" size={36} /></span><p>Take a listen</p><audio src={contentUrl} controls>Your browser can’t play this audio file.</audio></div>}
        {kind === "pdf" && <iframe className="preview-pdf" src={contentUrl} title={`Preview of ${file.name}`} />}
        {!kind && <div className="unsupported-preview"><span className="empty-illustration"><Icon name="file" size={25} /></span><strong>This format is ready to download</strong><p>Your browser can’t preview this file type here, but you can still save a copy to your device.</p><a className="button button-primary" href={downloadUrl}><Icon name="download" size={16} />Download file</a></div>}
      </div>}
    </section>
  </div>;
}
