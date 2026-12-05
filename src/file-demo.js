import express from "express";
import multer from "multer";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", ".file-demo");
const metadataPath = path.join(root, "metadata.json");
const nodeNames = ["Primary 1", "Primary 2", "Primary 3", "Backup 1", "Backup 2", "Backup 3"];
const nodeUrls = [1, 2, 3, 4, 5, 6].map(index => process.env[`DFS_NODE_${index}_URL`] || `http://127.0.0.1:${4100 + index}`);
const nodeToken = process.env.DFS_NODE_TOKEN;
const nodeRequestTimeoutMs = Number(process.env.DFS_NODE_REQUEST_TIMEOUT_MS || 5000);
const chunkSize = 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });
const app = express();
let repairRunning = false;
let lastRepair = { startedAt: null, completedAt: null, repairedCopies: 0, missingCopies: 0, unrecoverableChunks: 0, error: null };

await mkdir(root, { recursive: true });

async function readMetadata() {
  try { return JSON.parse(await readFile(metadataPath, "utf8")); }
  catch (error) { if (error.code === "ENOENT") return []; throw error; }
}

async function saveMetadata(files) {
  const temp = `${metadataPath}.${randomUUID()}.tmp`;
  await writeFile(temp, JSON.stringify(files, null, 2));
  await rename(temp, metadataPath);
}

async function nodeRequest(node, route, options = {}) {
  const response = await fetch(`${nodeUrls[node - 1]}${route}`, {
    ...options,
    headers: {
      ...(options.headers ?? {}),
      ...(nodeToken ? { Authorization: `Bearer ${nodeToken}` } : {}),
    },
    signal: AbortSignal.timeout(nodeRequestTimeoutMs),
  });
  if (!response.ok) throw new Error(`Storage Node ${node} returned ${response.status}`);
  return response;
}

async function checkNode(node) {
  const startedAt = Date.now();
  try {
    const response = await nodeRequest(node, "/health");
    const health = await response.json();
    return { online: true, latencyMs: Date.now() - startedAt, checkedAt: new Date().toISOString(), version: health.version ?? "unknown" };
  } catch (error) {
    return { online: false, latencyMs: null, checkedAt: new Date().toISOString(), error: error.name === "TimeoutError" ? "Health check timed out" : "Node is unreachable" };
  }
}

async function inspectReplica(chunk, replica) {
  try {
    const response = await nodeRequest(replica.node, `/chunks/${encodeURIComponent(replica.id)}/checksum`);
    const result = await response.json();
    if (result.checksum !== chunk.checksum) return { available: false, corrupt: true };
    return { available: true, corrupt: false };
  } catch { return { available: false, corrupt: false }; }
}

async function hasAvailableReplica(chunk) {
  const replicas = chunk.replicas ?? [{ node: chunk.node, id: chunk.id }];
  for (const replica of replicas) {
    if ((await inspectReplica(chunk, replica)).available) return true;
  }
  return false;
}

function expectedReplicas(chunk) {
  const primary = Number.isInteger(chunk.node) && chunk.node >= 1 && chunk.node <= 3
    ? chunk.node
    : ((chunk.index % 3) + 1);
  const backup = primary + 3;
  const sparePrimary = (primary % 3) + 1;
  const expected = [primary, backup, sparePrimary].map(node => ({ node, id: chunk.id }));
  const existing = Array.isArray(chunk.replicas) ? chunk.replicas : [];
  if (existing.length >= 3 && new Set(existing.slice(0, 3).map(item => item.node)).size === 3 && existing.slice(0, 3).every(item => item.node >= 1 && item.node <= 6)) {
    return existing.slice(0, 3);
  }
  return expected;
}

async function readVerifiedReplica(chunk, replicas) {
  for (const replica of replicas) {
    try {
      const response = await nodeRequest(replica.node, `/chunks/${encodeURIComponent(replica.id)}`);
      const data = Buffer.from(await response.arrayBuffer());
      if (createHash("sha256").update(data).digest("hex") === chunk.checksum) return data;
    } catch {}
  }
  return null;
}

async function putReplica(replica, data) {
  await nodeRequest(replica.node, `/chunks/${encodeURIComponent(replica.id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream" },
    body: data,
  });
}

async function repairMetadata() {
  if (repairRunning) return { ...lastRepair, running: true };
  repairRunning = true;
  lastRepair = { startedAt: new Date().toISOString(), completedAt: null, repairedCopies: 0, missingCopies: 0, unrecoverableChunks: 0, error: null };
  try {
    const files = await readMetadata();
    let changed = false;
    for (const file of files) {
      for (const chunk of file.chunks) {
        const current = chunk.replicas ?? [{ node: chunk.node, id: chunk.id }];
        const desired = expectedReplicas(chunk);
        const verifiedData = await readVerifiedReplica(chunk, current);
        if (!verifiedData) {
          lastRepair.unrecoverableChunks++;
          continue;
        }
        for (const replica of desired) {
          if ((await inspectReplica(chunk, replica)).available) continue;
          try {
            await putReplica(replica, verifiedData);
            lastRepair.repairedCopies++;
          } catch { lastRepair.missingCopies++; }
        }
        if (current.length !== desired.length || current.some((replica, index) => replica.node !== desired[index]?.node || replica.id !== desired[index]?.id)) {
          chunk.replicas = desired;
          if (!chunk.node) chunk.node = desired[0].node;
          changed = true;
        }
      }
    }
    if (changed) await saveMetadata(files);
  } catch (error) {
    lastRepair.error = error.message;
  } finally {
    lastRepair.completedAt = new Date().toISOString();
    repairRunning = false;
  }
  return { ...lastRepair, running: repairRunning };
}

app.use(express.static(path.join(root, "..", "public")));
app.get("/api/files", async (req, res, next) => {
  try { res.json(await readMetadata()); } catch (error) { next(error); }
});

app.get("/api/repair/status", (req, res) => {
  res.json({ ...lastRepair, running: repairRunning });
});

app.post("/api/repair", async (req, res) => {
  const result = await repairMetadata();
  res.json(result);
});

app.get("/api/nodes", async (req, res) => {
  const files = await readMetadata();
  const nodes = await Promise.all(nodeNames.map(async (name, index) => {
    const chunks = files.flatMap(file => file.chunks.flatMap(chunk => (chunk.replicas ?? [{ node: chunk.node, id: chunk.id }])
      .filter(replica => replica.node === index + 1)
      .map(replica => ({ fileId: file.id, fileName: file.name, id: replica.id, index: chunk.index, size: chunk.size, checksum: chunk.checksum, replicaCount: (chunk.replicas ?? [{ node: chunk.node, id: chunk.id }]).length }))));
    const health = await checkNode(index + 1);
    const checkedChunks = await Promise.all(chunks.map(async chunk => ({ ...chunk, ...(await inspectReplica(chunk, { node: index + 1, id: chunk.id })) })));
    return { id: index + 1, role: index < 3 ? "primary" : "backup", pairedWith: index < 3 ? index + 4 : index - 2, name, ...health, chunks: checkedChunks };
  }));
  const unavailableByFile = new Map();
  for (const file of files) {
    const missing = await Promise.all(file.chunks.map(async chunk => !(await hasAvailableReplica(chunk))));
    const missingCount = missing.filter(Boolean).length;
    if (missingCount) unavailableByFile.set(file.id, missingCount);
  }
  res.json({ nodes, unavailableByFile: Object.fromEntries(unavailableByFile) });
});

app.post("/api/files", upload.single("file"), async (req, res, next) => {
  const written = [];
  try {
    if (!req.file) return res.status(400).json({ error: "Choose a file to upload." });
    const id = randomUUID();
    const chunks = [];
    for (let offset = 0, index = 0; offset < req.file.buffer.length || (req.file.buffer.length === 0 && index === 0); offset += chunkSize, index++) {
      const data = req.file.buffer.subarray(offset, Math.min(offset + chunkSize, req.file.buffer.length));
      const primary = (index % 3) + 1;
      const backup = primary + 3;
      const sparePrimary = (primary % 3) + 1;
      const chunkId = `${id}-${index}`;
      const replicas = [primary, backup, sparePrimary].map(node => ({ node, id: chunkId }));
      for (const replica of replicas) {
        await nodeRequest(replica.node, `/chunks/${encodeURIComponent(replica.id)}`, {
          method: "PUT",
          headers: { "Content-Type": "application/octet-stream" },
          body: data,
        });
        written.push(replica);
      }
      chunks.push({ id: chunkId, index, node: primary, replicas, desiredReplicaCount: 3, size: data.length, checksum: createHash("sha256").update(data).digest("hex") });
      if (req.file.buffer.length === 0) break;
    }
    const files = await readMetadata();
    const file = { id, name: path.basename(req.file.originalname), size: req.file.size, type: req.file.mimetype, uploadedAt: new Date().toISOString(), chunks };
    files.unshift(file);
    await saveMetadata(files);
    res.status(201).json(file);
  } catch (error) {
    await Promise.all(written.map(({ node, id: replicaId }) => nodeRequest(node, `/chunks/${encodeURIComponent(replicaId)}`, { method: "DELETE" }).catch(() => {})));
    next(error);
  }
});

app.get("/api/files/:id/download", async (req, res, next) => {
  try {
    const file = (await readMetadata()).find(item => item.id === req.params.id);
    if (!file) return res.status(404).json({ error: "File not found." });
    const pieces = [];
    for (const chunk of [...file.chunks].sort((a, b) => a.index - b.index)) {
      const replicas = chunk.replicas ?? [{ node: chunk.node, id: chunk.id }];
      const verifiedData = await readVerifiedReplica(chunk, replicas);
      if (!verifiedData) return res.status(503).json({ error: `All copies of chunk ${chunk.index + 1} are unavailable or failed integrity checks.` });
      pieces.push(verifiedData);
    }
    res.setHeader("Content-Type", file.type || "application/octet-stream");
    res.setHeader("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`);
    res.send(Buffer.concat(pieces));
  } catch (error) { next(error); }
});

app.delete("/api/files/:id", async (req, res, next) => {
  try {
    const files = await readMetadata();
    const file = files.find(item => item.id === req.params.id);
    if (!file) return res.status(404).json({ error: "File not found." });
    await Promise.all(file.chunks.flatMap(chunk => (chunk.replicas ?? [{ node: chunk.node, id: chunk.id }])
      .map(replica => nodeRequest(replica.node, `/chunks/${encodeURIComponent(replica.id)}`, { method: "DELETE" }))));
    await saveMetadata(files.filter(item => item.id !== file.id));
    res.status(204).end();
  } catch (error) { next(error); }
});

app.use((error, req, res, next) => {
  console.error(error);
  const status = error instanceof multer.MulterError ? 400 : 500;
  res.status(status).json({ error: status === 400 ? "File is too large (50 MB maximum)." : "The file operation failed." });
});

const port = Number(process.env.FILE_DEMO_PORT || 3001);
const host = process.env.FILE_DEMO_HOST || "127.0.0.1";
const server = app.listen(port, host, () => console.log(`File-only demo ready at http://${host}:${port}`));
const repairIntervalMs = Number(process.env.DFS_REPAIR_INTERVAL_MS || 15000);
const repairTimer = setInterval(() => {
  repairMetadata().catch(error => console.error("Automatic replica repair failed:", error));
}, repairIntervalMs);
repairTimer.unref();
server.on("close", () => clearInterval(repairTimer));
