import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import api from "../../lib/api.js";
import { formatBytes } from "../../utils/format.js";
import Icon from "../../components/Icon.jsx";
import ShareDialog from "./ShareDialog.jsx";
import PreviewDialog from "./PreviewDialog.jsx";
import "./FileManager.css";

function FolderBranch({ folder, childrenByParent, activeId, expandedIds, onOpen, onToggle }) {
  const children = childrenByParent.get(folder.id) || [];
  const expanded = expandedIds.has(folder.id);
  return <div className="folder-branch">
    <div className={`folder-nav-item ${activeId === folder.id ? "is-active" : ""}`} style={{ "--depth": Math.min(folder.depth || 0, 5) }}>
      {children.length > 0 ? <button className={`tree-toggle ${expanded ? "expanded" : ""}`} aria-label={`${expanded ? "Collapse" : "Expand"} ${folder.name}`} onClick={() => onToggle(folder.id)}><Icon name="chevron" size={13} /></button> : <span className="tree-spacer" />}
      <button className="folder-nav-link" title={folder.name} onClick={() => onOpen(folder.id)}><Icon name="folder" size={16} /><span>{folder.name}</span><small>{folder.fileCount || 0}</small></button>
    </div>
    {children.length > 0 && expanded && <div className="folder-children">{children.map(child => <FolderBranch key={child.id} folder={child} childrenByParent={childrenByParent} activeId={activeId} expandedIds={expandedIds} onOpen={onOpen} onToggle={onToggle} />)}</div>}
  </div>;
}

function FileGlyph({ file }) {
  const extension = file.name.includes(".") ? file.name.split(".").pop().slice(0, 4).toUpperCase() : "FILE";
  const kind = file.type?.startsWith("image/") ? "image" : "file";
  return <span className={`file-glyph ${kind}`}><Icon name={kind} size={19} /><small>{extension}</small></span>;
}

function NameDialog({ value, title, submitLabel, fieldLabel = "Folder name", helper = "Choose a clear name so you can find it later.", onClose, onSubmit }) {
  const [name, setName] = useState(value || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setError(""); setBusy(true);
    try { await onSubmit(name.trim()); onClose(); }
    catch (cause) { setError(cause.message); }
    finally { setBusy(false); }
  }
  return <div className="modal-scrim" onMouseDown={event => event.target === event.currentTarget && onClose()}>
    <section className="app-modal" role="dialog" aria-modal="true" aria-labelledby="folder-modal-title">
      <button className="modal-close" aria-label="Close" onClick={onClose}><Icon name="close" size={18} /></button>
      <span className="modal-icon"><Icon name="folder" size={21} /></span>
      <p className="section-kicker">{fieldLabel.toUpperCase()}</p><h2 id="folder-modal-title">{title}</h2><p className="modal-copy">{helper}</p>
      <form onSubmit={submit}><label className="field-label">{fieldLabel}<input autoFocus value={name} maxLength={fieldLabel === "File name" ? 255 : 80} onChange={event => setName(event.target.value)} placeholder={fieldLabel === "File name" ? "Enter a file name" : "e.g. Design files"} required /></label>{error && <p className="inline-error">{error}</p>}<div className="modal-actions"><button className="button button-quiet" type="button" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy || !name.trim()}>{busy ? "Saving…" : submitLabel}</button></div></form>
    </section>
  </div>;
}

export default function FileManager({ user }) {
  const [files, setFiles] = useState([]);
  const [allFiles, setAllFiles] = useState([]);
  const [folders, setFolders] = useState([]);
  const [currentFolderId, setCurrentFolderId] = useState(null);
  const [sharedView, setSharedView] = useState(false);
  const [shareTarget, setShareTarget] = useState(null);
  const [previewTarget, setPreviewTarget] = useState(null);
  const [notice, setNotice] = useState("");
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState("recent");
  const [view, setView] = useState("list");
  const [dragging, setDragging] = useState(false);
  const [folderDialog, setFolderDialog] = useState(null);
  const [expandedIds, setExpandedIds] = useState(new Set());
  const inputRef = useRef(null);
  const folderMap = useMemo(() => new Map(folders.map(folder => [folder.id, folder])), [folders]);
  const currentFolder = currentFolderId ? folderMap.get(currentFolderId) : null;
  const firstName = (user.displayName || "friend").trim().split(/\s+/)[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const childrenByParent = useMemo(() => {
    const map = new Map();
    for (const folder of folders) {
      const key = folder.parentId || "root";
      const children = map.get(key) || [];
      children.push(folder); map.set(key, children);
    }
    return map;
  }, [folders]);
  const pathFolders = useMemo(() => {
    const path = []; let folder = currentFolder;
    while (folder) { path.unshift(folder); folder = folder.parentId ? folderMap.get(folder.parentId) : null; }
    return path;
  }, [currentFolder, folderMap]);
  const refresh = useCallback(async () => {
    const [rows, folderRows, everyFile] = await Promise.all([
      sharedView ? api("/api/shared-with-me") : api(`/api/files?folder=${encodeURIComponent(currentFolderId || "root")}`), api("/api/folders"), api("/api/files"),
    ]);
    setFiles(rows); setFolders(folderRows); setAllFiles(everyFile);
    setExpandedIds(previous => new Set([...previous, ...folderRows.map(folder => folder.id)]));
  }, [currentFolderId, sharedView]);

  useEffect(() => {
    refresh().catch(cause => setNotice(cause.message));
    const timer = setInterval(() => refresh().catch(() => {}), 30000);
    return () => clearInterval(timer);
  }, [refresh]);

  const usedBytes = allFiles.reduce((total, file) => total + file.size, 0);
  const currentChildren = sharedView ? [] : (childrenByParent.get(currentFolderId || "root") || []).filter(folder => folder.name.toLowerCase().includes(query.trim().toLowerCase()));
  const visibleFiles = useMemo(() => files.filter(file => file.name.toLowerCase().includes(query.trim().toLowerCase())).sort((a, b) => {
    if (sortBy === "name") return a.name.localeCompare(b.name);
    if (sortBy === "size") return b.size - a.size;
    return new Date(b.uploadedAt) - new Date(a.uploadedAt);
  }), [files, query, sortBy]);
  const folderOptions = useMemo(() => {
    const options = [];
    const add = (parentId, depth = 0) => {
      for (const folder of childrenByParent.get(parentId || "root") || []) {
        options.push({ ...folder, depth }); add(folder.id, depth + 1);
      }
    };
    add(null);
    return options;
  }, [childrenByParent]);

  function toggleFolder(id) {
    setExpandedIds(previous => { const next = new Set(previous); next.has(id) ? next.delete(id) : next.add(id); return next; });
  }
  async function uploadOne(file, index, total) {
    const data = new FormData(); data.append("file", file); if (currentFolderId) data.append("folderId", currentFolderId);
    await new Promise((resolve, reject) => {
      const request = new XMLHttpRequest(); request.open("POST", "/api/files");
      request.upload.onprogress = event => { if (event.lengthComputable) setProgress(Math.round(((index + event.loaded / event.total) / total) * 100)); };
      request.onload = () => { let result = {}; try { result = JSON.parse(request.responseText); } catch {} request.status >= 200 && request.status < 300 ? resolve(result) : reject(new Error(result.error || `Could not upload ${file.name}.`)); };
      request.onerror = () => reject(new Error("Could not reach the master server.")); request.send(data);
    });
  }
  async function upload(event) {
    event?.preventDefault();
    if (!selectedFiles.length || busy) return;
    setBusy(true); setProgress(0); setNotice("");
    let count = 0;
    try {
      for (let index = 0; index < selectedFiles.length; index++) { await uploadOne(selectedFiles[index], index, selectedFiles.length); count++; }
      setNotice(`${count} ${count === 1 ? "file" : "files"} uploaded successfully.`);
      setSelectedFiles([]); if (inputRef.current) inputRef.current.value = "";
      await refresh();
    } catch (cause) { setNotice(`${count ? `${count} uploaded. ` : ""}${cause.message}`); await refresh().catch(() => {}); }
    finally { setBusy(false); }
  }

  async function saveName(name) {
    if (folderDialog.mode === "rename-file") {
      if (name.length > 255 || /[\\/]/.test(name)) throw new Error("File names can be up to 255 characters and cannot contain slashes.");
      await api(`/api/files/${encodeURIComponent(folderDialog.file.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
      await refresh(); setNotice("File renamed."); return;
    }
    if (!name || name.length > 80 || /[\\/]/.test(name)) throw new Error("Use 1–80 characters and avoid slashes.");
    if (folderDialog.mode === "create") {
      await api("/api/folders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, parentId: currentFolderId }) });
      await refresh(); setNotice("Folder created."); return;
    }
    await api(`/api/folders/${encodeURIComponent(folderDialog.folder.id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
    await refresh(); setNotice("Folder renamed.");
  }
  async function removeFolder(folder) {
    if (!window.confirm(`Delete “${folder.name}” and its nested folders? Files inside will return to My files.`)) return;
    try {
      await api(`/api/folders/${encodeURIComponent(folder.id)}`, { method: "DELETE" });
      if (pathFolders.some(item => item.id === folder.id)) {
        setCurrentFolderId(null);
        const [rootFiles, folderRows, everyFile] = await Promise.all([api("/api/files?folder=root"), api("/api/folders"), api("/api/files")]);
        setFiles(rootFiles); setFolders(folderRows); setAllFiles(everyFile);
      } else await refresh();
      setNotice("Folder deleted. Its files are safe in My files.");
    }
    catch (cause) { setNotice(cause.message); }
  }
  async function updateFile(file, change) {
    try {
      await api(`/api/files/${encodeURIComponent(file.id)}${change.kind === "move" ? "/folder" : ""}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(change.kind === "move" ? { folderId: change.value || null } : { name: change.value }),
      });
      await refresh(); setNotice(change.kind === "move" ? "File moved." : "File renamed.");
    } catch (cause) { setNotice(cause.message); }
  }
  async function renameFile(file) {
    setFolderDialog({ mode: "rename-file", file });
  }
  async function deleteFile(file) {
    if (!window.confirm(`Delete “${file.name}”? This cannot be undone.`)) return;
    try {
      await api(`/api/files/${encodeURIComponent(file.id)}`, { method: "DELETE" });
      setFiles(current => current.filter(item => item.id !== file.id));
      setAllFiles(current => current.filter(item => item.id !== file.id));
      setNotice("File deleted.");
      refresh().catch(() => {});
    }
    catch (cause) { setNotice(cause.message); }
  }
  const dateLabel = value => new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
  const downloadUrl = file => sharedView ? `/api/shared-with-me/${encodeURIComponent(file.id)}/download` : `/api/files/${encodeURIComponent(file.id)}/download`;
  const FolderCard = ({ folder }) => <article className="folder-card">
    <button className="folder-card-main" onClick={() => { setCurrentFolderId(folder.id); setQuery(""); }}><span className="folder-card-icon"><Icon name="folder" size={22} /></span><span className="folder-card-text"><strong>{folder.name}</strong><small>{folder.folderCount || 0} folders · {folder.fileCount || 0} files</small></span></button>
    <div className="folder-card-actions"><button aria-label={`Rename ${folder.name}`} onClick={() => setFolderDialog({ mode: "rename", folder })}>Rename</button><button aria-label={`Delete ${folder.name}`} onClick={() => removeFolder(folder)}>Delete</button></div>
  </article>;

  function FileActions({ file }) {
    if (sharedView) return <div className="file-row-actions"><button className="icon-button" onClick={() => setPreviewTarget(file)}>Open</button><a className="icon-button download-button" href={downloadUrl(file)}><Icon name="download" size={16} /><span>Download</span></a></div>;
    return <div className="file-row-actions">
      <label className="move-control"><span>Move to</span><select aria-label={`Move ${file.name}`} value={file.folderId || "__root__"} onChange={event => updateFile(file, { kind: "move", value: event.target.value === "__root__" ? null : event.target.value })}>
        <option value="__root__">My files</option>{folderOptions.map(folder => <option key={folder.id} value={folder.id}>{"　".repeat(Math.min(folder.depth, 5))}{folder.name}</option>)}
      </select></label>
      <button className="icon-button" title="Rename" onClick={() => renameFile(file)}>Rename</button>
      <button className="icon-button" title="Open or edit" onClick={() => setPreviewTarget(file)}>Open</button>
      <a className="icon-button download-button" title="Download" href={downloadUrl(file)}><Icon name="download" size={16} /><span>Download</span></a>
      <button className="icon-button" title="Share" onClick={() => setShareTarget(file)}><Icon name="share" size={15} /><span>Share</span></button>
      <button className="icon-button danger-text" title="Delete" onClick={() => deleteFile(file)}>Delete</button>
    </div>;
  }

  return <div className="workspace-layout">
    <aside className="storage-sidebar">
      <button className={`sidebar-root-link ${!sharedView && currentFolderId === null ? "active" : ""}`} onClick={() => { setSharedView(false); setCurrentFolderId(null); setQuery(""); }}><span className="nav-icon"><Icon name="grid" size={17} /></span>My files<span className="sidebar-count">{allFiles.length}</span></button>
      <button className={`sidebar-root-link ${sharedView ? "active" : ""}`} onClick={() => { setSharedView(true); setCurrentFolderId(null); setQuery(""); }}><span className="nav-icon"><Icon name="share" size={17} /></span>Shared with me</button>
      {!sharedView && <><div className="sidebar-heading"><span>Folders</span><button className="sidebar-add" title="Create a folder" onClick={() => setFolderDialog({ mode: "create" })}><Icon name="plus" size={15} /></button></div>
      <nav className="folder-tree" aria-label="Your folders">{(childrenByParent.get("root") || []).map(folder => <FolderBranch key={folder.id} folder={folder} childrenByParent={childrenByParent} activeId={currentFolderId} expandedIds={expandedIds} onOpen={id => { setSharedView(false); setCurrentFolderId(id); setQuery(""); }} onToggle={toggleFolder} />)}</nav></>}
      <div className="sidebar-bottom"><div className="storage-usage-card"><span className="usage-icon"><Icon name="file" size={17} /></span><div className="usage-copy"><strong>Storage used</strong><small>{formatBytes(usedBytes)} · {allFiles.length} {allFiles.length === 1 ? "file" : "files"}</small></div></div><div className="sidebar-account"><span className="avatar-circle">{user.displayName?.slice(0, 1).toUpperCase() || "U"}</span><span className="account-copy"><strong>{user.displayName}</strong><small>Personal account</small></span><button className="sidebar-refresh" title="Refresh files" onClick={() => refresh().catch(cause => setNotice(cause.message))}><Icon name="refresh" size={16} /></button></div></div>
    </aside>

    <section className="file-workspace" onDragEnter={event => { if (!sharedView) { event.preventDefault(); setDragging(true); } }} onDragOver={event => { if (!sharedView) event.preventDefault(); }} onDragLeave={event => { if (!sharedView && !event.currentTarget.contains(event.relatedTarget)) setDragging(false); }} onDrop={event => { event.preventDefault(); setDragging(false); if (!sharedView) setSelectedFiles(Array.from(event.dataTransfer.files)); }}>
      <section className="welcome-banner">
        <div className="welcome-copy"><span className="welcome-eyebrow">YOUR FILE SPACE</span><h1>{greeting}, {firstName} <span aria-hidden="true">✳</span></h1><p>A little room for everything you want to keep close.</p>{!sharedView && <button className="welcome-upload" onClick={() => inputRef.current?.click()}><Icon name="upload" size={16} /> Add something</button>}</div>
        <div className="welcome-art" aria-hidden="true"><span className="welcome-orbit orbit-one"/><span className="welcome-orbit orbit-two"/><span className="welcome-folder"><Icon name="folder" size={42}/></span><i className="welcome-spark spark-one">✳</i><i className="welcome-spark spark-two">·</i></div>
        <div className="welcome-stats"><div><strong>{allFiles.length}</strong><span>{allFiles.length === 1 ? "file kept" : "files kept"}</span></div><div><strong>{folders.length}</strong><span>{folders.length === 1 ? "folder" : "folders"}</span></div><div><strong>{formatBytes(usedBytes)}</strong><span>space used</span></div></div>
      </section>
      {dragging && <div className="drop-overlay"><div><Icon name="upload" size={30} /><strong>Drop files to upload</strong><span>Files will be added to {currentFolder?.name || "My files"}</span></div></div>}
      <div className="page-heading">
        <nav className="breadcrumbs" aria-label="Folder path">{sharedView ? <span>Shared with me</span> : <><button onClick={() => setCurrentFolderId(null)}>My files</button>{pathFolders.map(folder => <span key={folder.id}><Icon name="chevron" size={13} /><button onClick={() => setCurrentFolderId(folder.id)}>{folder.name}</button></span>)}</>}</nav>
        <div className="page-title-row"><div><p className="section-kicker">{sharedView ? "FROM PEOPLE YOU KNOW" : "YOUR COLLECTION"}</p><h2>{sharedView ? "Shared with me" : currentFolder?.name || "My files"}</h2><p className="page-subtitle">{sharedView ? "Files people have shared with your account. You can view and download them." : "Everything you’ve tucked away, all in one place."}</p></div>{!sharedView && <div className="page-actions"><button className="button button-secondary" onClick={() => setFolderDialog({ mode: "create" })}><Icon name="plus" size={16} />New folder</button><button className="button button-primary" onClick={() => inputRef.current?.click()}><Icon name="upload" size={16} />Upload files</button><input ref={inputRef} className="visually-hidden" type="file" multiple onChange={event => setSelectedFiles(Array.from(event.target.files || []))} /></div>}</div>
      </div>

      {!sharedView && <section className={`upload-strip ${selectedFiles.length || busy ? "upload-queued" : ""}`}>
        <div className="upload-strip-icon"><Icon name="upload" size={20} /></div>
        <div className="upload-strip-copy"><strong>{busy ? `Tucking files away · ${progress}%` : selectedFiles.length ? `${selectedFiles.length} ${selectedFiles.length === 1 ? "file" : "files"} ready to go` : "Have something you’d like to keep?"}</strong><small>{selectedFiles.length ? selectedFiles.map(file => file.name).join(", ") : `Drop it here, or browse your device · goes into ${currentFolder?.name || "My files"}`}</small></div>
        {busy ? <span className="upload-progress-inline">{progress}%</span> : selectedFiles.length > 0 ? <><button className="button button-quiet" onClick={() => { setSelectedFiles([]); if (inputRef.current) inputRef.current.value = ""; }}>Clear</button><button className="button button-primary" onClick={upload}>Start upload</button></> : <button className="browse-link" onClick={() => inputRef.current?.click()}>Browse files <Icon name="chevron" size={14} /></button>}
        {busy && <div className="upload-progress-bar"><span style={{ width: `${progress}%` }} /></div>}
      </section>}

      {notice && <div className={`notice-banner ${notice.includes("success") || notice.includes("created") || notice.includes("moved") || notice.includes("deleted") || notice.includes("renamed") ? "notice-success" : "notice-error"}`} role="status"><span>{notice}</span><button aria-label="Dismiss" onClick={() => setNotice("")}><Icon name="close" size={15} /></button></div>}

      {currentChildren.length > 0 && <section className="folder-section"><div className="content-section-heading"><div><h2>Folders</h2><span>{currentChildren.length}</span></div></div><div className="folder-card-grid">{currentChildren.map(folder => <FolderCard key={folder.id} folder={folder} />)}</div></section>}

      <section className="file-section">
        <div className="file-section-heading"><div><h2>{sharedView ? "Shared files" : "Files"}</h2><span className="section-count">{visibleFiles.length}</span></div><div className="file-tools"><label className="search-field"><Icon name="search" size={16} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder={sharedView ? "Search shared files" : "Search this folder"} /></label><label className="sort-field"><span>Sort:</span><select value={sortBy} onChange={event => setSortBy(event.target.value)}><option value="recent">Recently added</option><option value="name">Name</option><option value="size">Largest first</option></select></label><div className="view-switch" aria-label="File view"><button className={view === "list" ? "selected" : ""} title="List view" onClick={() => setView("list")}><Icon name="list" size={17} /></button><button className={view === "grid" ? "selected" : ""} title="Grid view" onClick={() => setView("grid")}><Icon name="grid" size={16} /></button></div><button className="icon-button refresh-button" title="Refresh" onClick={() => refresh().catch(cause => setNotice(cause.message))}><Icon name="refresh" size={16} /></button></div></div>
        {visibleFiles.length === 0 ? <div className="empty-state"><span className="empty-illustration"><Icon name={query ? "search" : "file"} size={25} /></span><strong>{query ? "We couldn’t find that one" : sharedView ? "Nothing has been shared with you yet" : currentChildren.length ? "This folder is waiting for a file" : "Your space is ready"}</strong><p>{query ? "Try another name, or clear the search to see everything." : sharedView ? "When someone shares a file with your account, it’ll be waiting here." : "Add a photo, a document, or anything you’d like to keep handy. It’ll show up here."}</p>{!query && !sharedView && <button className="button button-secondary" onClick={() => inputRef.current?.click()}><Icon name="upload" size={15} />Choose a first file</button>}</div> : view === "list" ? <div className="file-table-wrap"><table className="file-table"><thead><tr><th>Name</th><th>{sharedView ? "Shared by" : "Modified"}</th><th>Size</th><th className="table-actions-heading">Actions</th></tr></thead><tbody>{visibleFiles.map(file => <tr key={file.id}><td><div className="table-file-name"><FileGlyph file={file} /><span><strong title={file.name}>{file.name}</strong><small>{file.type || "File"}</small></span></div></td><td className="date-cell">{sharedView ? file.ownerName : dateLabel(file.uploadedAt)}</td><td className="size-cell">{formatBytes(file.size)}</td><td><FileActions file={file} /></td></tr>)}</tbody></table></div> : <div className="files-card-grid">{visibleFiles.map(file => <article className="file-card" key={file.id}><div className="file-card-top"><FileGlyph file={file} />{!sharedView && <button className="icon-button" aria-label={`Rename ${file.name}`} title="Rename" onClick={() => renameFile(file)}><Icon name="edit" size={16} /></button>}</div><strong className="file-card-name" title={file.name}>{file.name}</strong><small>{sharedView ? `Shared by ${file.ownerName}` : `${formatBytes(file.size)} · ${dateLabel(file.uploadedAt)}`}</small>{sharedView ? <div className="file-card-actions"><FileActions file={file} /></div> : <div className="file-card-actions"><label className="move-control"><span>Move</span><select aria-label={`Move ${file.name}`} value={file.folderId || "__root__"} onChange={event => updateFile(file, { kind: "move", value: event.target.value === "__root__" ? null : event.target.value })}><option value="__root__">My files</option>{folderOptions.map(folder => <option key={folder.id} value={folder.id}>{"　".repeat(Math.min(folder.depth, 5))}{folder.name}</option>)}</select></label><button className="button button-small button-secondary" onClick={() => setPreviewTarget(file)}>Open</button><a className="button button-small button-secondary" href={downloadUrl(file)}><Icon name="download" size={14} />Download</a><button className="button button-small button-secondary" onClick={() => setShareTarget(file)}><Icon name="share" size={14} />Share</button><button className="button button-small button-danger" onClick={() => deleteFile(file)}>Delete</button></div>}</article>)}</div>}
      </section>
      <footer className="workspace-footer"><span>DFS PERSONAL STORAGE</span><span>{allFiles.length} files · {formatBytes(usedBytes)} used</span></footer>
    </section>
    {folderDialog && <NameDialog value={folderDialog.mode === "rename" ? folderDialog.folder.name : folderDialog.mode === "rename-file" ? folderDialog.file.name : ""} title={folderDialog.mode === "create" ? "Create a folder" : folderDialog.mode === "rename-file" ? "Rename file" : "Rename folder"} submitLabel={folderDialog.mode === "create" ? "Create folder" : "Save changes"} fieldLabel={folderDialog.mode === "rename-file" ? "File name" : "Folder name"} helper={folderDialog.mode === "rename-file" ? "Changing the name will not change the file contents." : "Choose a clear name so you can find it later."} onClose={() => setFolderDialog(null)} onSubmit={saveName} />}
    {shareTarget && <ShareDialog file={shareTarget} onClose={() => setShareTarget(null)} />}
    {previewTarget && <PreviewDialog file={previewTarget} shared={sharedView} onClose={() => setPreviewTarget(null)} onSaved={() => refresh().catch(cause => setNotice(cause.message))} />}
  </div>;
}
