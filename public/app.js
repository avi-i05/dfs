const fileInput = document.querySelector("#file-input");
const dropzone = document.querySelector("#dropzone");
const prompt = document.querySelector("#file-prompt");
const detail = document.querySelector("#file-detail");
const form = document.querySelector("#upload-form");
const button = document.querySelector("#upload-button");
const notice = document.querySelector("#notice");

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
function safe(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
function showSelected(file) {
  prompt.textContent = file ? file.name : "Drop a file here or browse";
  detail.textContent = file ? `${formatBytes(file.size)} · ready to distribute` : "Up to 50 MB · your file stays in this local demo";
}
fileInput.addEventListener("change", () => showSelected(fileInput.files[0]));
for (const eventName of ["dragenter", "dragover"]) dropzone.addEventListener(eventName, event => { event.preventDefault(); dropzone.classList.add("dragover"); });
for (const eventName of ["dragleave", "drop"]) dropzone.addEventListener(eventName, event => { event.preventDefault(); dropzone.classList.remove("dragover"); });
dropzone.addEventListener("drop", event => { if (event.dataTransfer.files.length) { fileInput.files = event.dataTransfer.files; showSelected(fileInput.files[0]); } });

async function refresh() {
  const [filesResponse, nodesResponse, repairResponse] = await Promise.all([fetch("/api/files"), fetch("/api/nodes"), fetch("/api/repair/status")]);
  const files = await filesResponse.json();
  const { nodes, unavailableByFile } = await nodesResponse.json();
  const repair = await repairResponse.json();
  document.querySelector("#file-count").textContent = String(files.length).padStart(2, "0");
  document.querySelector("#heading-count").textContent = files.length;
  document.querySelector("#file-list").innerHTML = files.length ? files.map(file => `
    <div class="file-row"><div class="file-info"><span class="file-icon">▧</span><div style="min-width:0"><div class="file-name" title="${safe(file.name)}">${safe(file.name)}</div><div class="file-meta">${formatBytes(file.size)} · ${file.chunks.length} ${file.chunks.length === 1 ? "chunk" : "chunks"} · ${new Date(file.uploadedAt).toLocaleString()}${file.chunks.some(chunk => !chunk.replicas) ? " · legacy single copy" : " · 3 copies"}${unavailableByFile[file.id] ? ` · ${unavailableByFile[file.id]} chunk(s) unavailable` : ""}</div></div></div>
    <div class="file-actions"><a class="action-button" href="/api/files/${encodeURIComponent(file.id)}/download">↓ Download</a><button class="action-button delete" data-delete="${safe(file.id)}">Delete</button></div></div>`).join("") : '<div class="empty"><span>▧</span><strong>No files yet</strong><p>Your uploaded files will appear here.</p></div>';
  const logicalChunkCount = new Set(nodes.flatMap(node => node.chunks.map(chunk => `${chunk.fileId}:${chunk.index}`))).size;
  const replicaCount = nodes.reduce((sum, node) => sum + node.chunks.length, 0);
  document.querySelector("#chunk-total").textContent = `${logicalChunkCount} chunks · ${replicaCount} copies`;
  const onlineCount = nodes.filter(node => node.online).length;
  const unavailableChunkCount = Object.values(unavailableByFile).reduce((sum, count) => sum + count, 0);
  const summary = document.querySelector("#health-summary");
  summary.className = `health-summary ${unavailableChunkCount === 0 ? "healthy" : "degraded"}`;
  summary.textContent = unavailableChunkCount === 0
    ? `${onlineCount}/${nodes.length} NODES · FILES AVAILABLE`
    : `${unavailableChunkCount} CHUNK(S) UNAVAILABLE`;
  const impacted = Object.entries(unavailableByFile).map(([id, count]) => {
    const file = files.find(item => item.id === id);
    return file ? `${file.name} (${count} missing ${count === 1 ? "chunk" : "chunks"})` : null;
  }).filter(Boolean);
  const warning = document.querySelector("#cluster-warning");
  warning.hidden = onlineCount === nodes.length && impacted.length === 0;
  warning.textContent = onlineCount < nodes.length && unavailableChunkCount === 0
    ? `${nodes.length - onlineCount} node(s) offline, but all file chunks still have an available replica.`
    : onlineCount < nodes.length
      ? `${nodes.length - onlineCount} node(s) offline and some chunks have no available copy. Affected: ${impacted.join(", ")}.`
      : impacted.length ? `Missing chunk copies detected: ${impacted.join(", ")}.` : "";
  const repairTitle = document.querySelector("#repair-status-title");
  const repairDetail = document.querySelector("#repair-status-detail");
  if (repair.running) {
    repairTitle.textContent = "Repair in progress";
    repairDetail.textContent = "Checking expected copies and restoring from verified chunks…";
  } else if (repair.error) {
    repairTitle.textContent = "Repair encountered an error";
    repairDetail.textContent = repair.error;
  } else if (!repair.completedAt) {
    repairTitle.textContent = "Replica repair ready";
    repairDetail.textContent = "The master checks for missing or corrupt copies every 15 seconds.";
  } else {
    repairTitle.textContent = repair.unrecoverableChunks > 0 ? "Some chunks need attention" : "Replica check complete";
    repairDetail.textContent = `${repair.repairedCopies} copy/copies restored · ${repair.missingCopies} still unavailable · ${repair.unrecoverableChunks} chunk(s) with no verified source · ${new Date(repair.completedAt).toLocaleTimeString()}`;
  }
  document.querySelector("#repair-button").disabled = repair.running;
  document.querySelector("#node-list").innerHTML = nodes.map(node => {
    const status = node.online ? "ONLINE" : "OFFLINE";
    const latency = node.online ? ` · <span class="latency">${node.latencyMs} ms</span>` : " · No heartbeat";
    return `<div class="node-card"><div class="node-title"><span class="node-name">${safe(node.name)} <span class="node-role">${node.role.toUpperCase()}</span></span><span class="node-status ${node.online ? "" : "offline"}"><i></i>${status}</span></div><div class="node-sub">Paired with ${safe(node.role === "primary" ? `Backup ${node.pairedWith - 3}` : `Primary ${node.pairedWith}`)} · ${node.chunks.length} ${node.chunks.length === 1 ? "copy" : "copies"}${latency}</div>${node.chunks.length ? `<div class="chunk-pills">${node.chunks.map(chunk => { const healthy = chunk.available && node.online; const label = healthy ? "healthy" : chunk.corrupt ? "checksum mismatch" : "missing or node offline"; return `<span class="chunk-pill ${healthy ? "" : "missing"}" title="${safe(chunk.fileName)} · ${formatBytes(chunk.size)} · ${label}">${safe(chunk.fileName.length > 12 ? `${chunk.fileName.slice(0, 10)}…` : chunk.fileName)} · C${chunk.index + 1} · R${chunk.replicaCount ?? 1}${healthy ? "" : " !"}</span>`; }).join("")}</div>` : '<div class="node-empty">Waiting for chunks</div>'}</div>`;
  }).join("");
}

form.addEventListener("submit", async event => {
  event.preventDefault();
  const file = fileInput.files[0];
  if (!file) return;
  if (file.size > 50 * 1024 * 1024) { notice.textContent = "Choose a file smaller than 50 MB."; return; }
  button.disabled = true;
  notice.textContent = "";
  document.querySelector("#progress-wrap").hidden = false;
  const progress = document.querySelector("#progress-bar");
  const progressValue = document.querySelector("#progress-value");
  const progressLabel = document.querySelector("#progress-label");
  progress.style.width = "12%"; progressValue.textContent = "12%"; progressLabel.textContent = "Sending file to master…";
  const data = new FormData(); data.append("file", file);
  try {
    const request = new XMLHttpRequest();
    const response = await new Promise((resolve, reject) => {
      request.open("POST", "/api/files");
      request.upload.onprogress = event => {
        if (event.lengthComputable) { const value = 12 + Math.round(event.loaded / event.total * 68); progress.style.width = `${value}%`; progressValue.textContent = `${value}%`; }
      };
      request.onload = () => request.status >= 200 && request.status < 300 ? resolve(JSON.parse(request.responseText)) : reject(new Error(JSON.parse(request.responseText).error || "Upload failed."));
      request.onerror = () => reject(new Error("Could not reach the master server."));
      request.send(data);
    });
    progressLabel.textContent = `Placed ${response.chunks.length} ${response.chunks.length === 1 ? "chunk" : "chunks"} across storage nodes`;
    progress.style.width = "100%"; progressValue.textContent = "100%";
    notice.className = "notice success"; notice.textContent = `${file.name} uploaded and distributed successfully.`;
    form.reset(); showSelected(null); await refresh();
    setTimeout(() => { document.querySelector("#progress-wrap").hidden = true; progress.style.width = "0"; }, 900);
  } catch (error) { notice.className = "notice"; notice.textContent = error.message; document.querySelector("#progress-wrap").hidden = true; }
  finally { button.disabled = false; }
});

document.querySelector("#file-list").addEventListener("click", async event => {
  const id = event.target.dataset.delete;
  if (!id) return;
  if (!confirm("Delete this file and all of its stored chunks?")) return;
  const response = await fetch(`/api/files/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (response.ok) { notice.className = "notice success"; notice.textContent = "File and its chunks deleted."; await refresh(); }
  else notice.textContent = "Could not delete the file.";
});
document.querySelector("#refresh-button").addEventListener("click", () => refresh().catch(() => { notice.textContent = "Could not reach the master server."; }));
document.querySelector("#repair-button").addEventListener("click", async () => {
  const button = document.querySelector("#repair-button");
  button.disabled = true;
  button.textContent = "Repairing…";
  try {
    await fetch("/api/repair", { method: "POST" });
    await refresh();
  } catch { notice.textContent = "Could not run replica repair."; }
  finally { button.textContent = "Repair now"; button.disabled = false; }
});
refresh().catch(() => { notice.textContent = "Could not reach the master server."; });
setInterval(() => refresh().catch(() => {
  const summary = document.querySelector("#health-summary");
  summary.className = "health-summary degraded";
  summary.textContent = "MASTER UNREACHABLE";
}), 5000);
