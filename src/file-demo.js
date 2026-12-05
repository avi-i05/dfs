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
const chunkSize = 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 50 * 1024 * 1024 } });
const app = express();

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
    signal: AbortSignal.timeout(5000),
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

async function chunkAvailability(chunk) {
  try {
    const response = await nodeRequest(chunk.node, `/chunks/${encodeURIComponent(chunk.id)}`, { method: "HEAD" });
    return response.ok;
  } catch { return false; }
}

async function hasAvailableReplica(chunk) {
  const replicas = chunk.replicas ?? [{ node: chunk.node, id: chunk.id }];
  for (const replica of replicas) {
    if (await chunkAvailability({ ...replica, node: replica.node })) return true;
  }
  return false;
}

app.use(express.static(path.join(root, "..", "public")));
app.get("/api/files", async (req, res, next) => {
  try { res.json(await readMetadata()); } catch (error) { next(error); }
});

app.get("/api/nodes", async (req, res) => {
  const files = await readMetadata();
  const nodes = await Promise.all(nodeNames.map(async (name, index) => {
    const chunks = files.flatMap(file => file.chunks.flatMap(chunk => (chunk.replicas ?? [{ node: chunk.node, id: chunk.id }])
      .filter(replica => replica.node === index + 1)
      .map(replica => ({ fileId: file.id, fileName: file.name, id: replica.id, index: chunk.index, size: chunk.size, replicaCount: (chunk.replicas ?? [{ node: chunk.node, id: chunk.id }]).length }))));
    const health = await checkNode(index + 1);
    const checkedChunks = await Promise.all(chunks.map(async chunk => ({ ...chunk, available: await chunkAvailability({ ...chunk, node: index + 1 }) })));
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
      const sparePrimary = ((primary + 1) % 3) + 1;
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
      chunks.push({ id: chunkId, index, node: primary, replicas, size: data.length, checksum: createHash("sha256").update(data).digest("hex") });
      if (req.file.buffer.length === 0) break;
    }
    const files = await readMetadata();
    const file = { id, name: path.basename(req.file.originalname), size: req.file.size, type: req.file.mimetype, uploadedAt: new Date().toISOString(), chunks };
    files.unshift(file);
    await saveMetadata(files);
    res.status(201).json(file);
  } catch (error) {
    await Promise.all(written.map(({ node, chunkId }) => nodeRequest(node, `/chunks/${encodeURIComponent(chunkId)}`, { method: "DELETE" }).catch(() => {})));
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
      let verifiedData = null;
      for (const replica of replicas) {
        try {
          const data = Buffer.from(await (await nodeRequest(replica.node, `/chunks/${encodeURIComponent(replica.id)}`)).arrayBuffer());
          if (createHash("sha256").update(data).digest("hex") === chunk.checksum) {
            verifiedData = data;
            break;
          }
        } catch {}
      }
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
app.listen(port, host, () => console.log(`File-only demo ready at http://${host}:${port}`));
