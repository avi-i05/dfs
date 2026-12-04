import express from "express";
import multer from "multer";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", ".file-demo");
const metadataPath = path.join(root, "metadata.json");
const nodeNames = ["Node 1", "Node 2", "Node 3"];
const nodeUrls = [1, 2, 3].map(index => process.env[`DFS_NODE_${index}_URL`] || `http://127.0.0.1:${4100 + index}`);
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

app.use(express.static(path.join(root, "..", "public")));
app.get("/api/files", async (req, res, next) => {
  try { res.json(await readMetadata()); } catch (error) { next(error); }
});

app.get("/api/nodes", async (req, res) => {
  const files = await readMetadata();
  const nodes = await Promise.all(nodeNames.map(async (name, index) => {
    const chunks = files.flatMap(file => file.chunks.filter(chunk => chunk.node === index + 1)
      .map(chunk => ({ fileId: file.id, fileName: file.name, id: chunk.id, index: chunk.index, size: chunk.size })));
    const health = await checkNode(index + 1);
    const checkedChunks = await Promise.all(chunks.map(async chunk => ({ ...chunk, available: await chunkAvailability({ ...chunk, node: index + 1 }) })));
    return { id: index + 1, name, ...health, chunks: checkedChunks };
  }));
  const unavailableByFile = new Map();
  for (const node of nodes) {
    for (const chunk of node.chunks) {
      if (!chunk.available) unavailableByFile.set(chunk.fileId, (unavailableByFile.get(chunk.fileId) || 0) + 1);
    }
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
      const node = (index % nodeNames.length) + 1;
      const chunkId = `${id}-${index}`;
      await nodeRequest(node, `/chunks/${encodeURIComponent(chunkId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/octet-stream" },
        body: data,
      });
      written.push({ node, chunkId });
      chunks.push({ id: chunkId, index, node, size: data.length, checksum: createHash("sha256").update(data).digest("hex") });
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
      const data = Buffer.from(await (await nodeRequest(chunk.node, `/chunks/${encodeURIComponent(chunk.id)}`)).arrayBuffer());
      if (createHash("sha256").update(data).digest("hex") !== chunk.checksum) {
        return res.status(500).json({ error: `Chunk ${chunk.index + 1} failed its integrity check.` });
      }
      pieces.push(data);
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
    await Promise.all(file.chunks.map(chunk => nodeRequest(chunk.node, `/chunks/${encodeURIComponent(chunk.id)}`, { method: "DELETE" })));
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
