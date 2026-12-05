import express from "express";
import { createHash } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const index = Number(process.env.STORAGE_NODE_ID);
if (!Number.isInteger(index) || index < 1 || index > 6) throw new Error("STORAGE_NODE_ID must be between 1 and 6");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", ".file-demo", `node-${index}`);
const startedAt = Date.now();
await mkdir(root, { recursive: true });

function safeChunkPath(id) {
  if (!/^[a-f0-9-]+$/i.test(id)) return null;
  return path.join(root, id);
}

const app = express();
app.get("/health", (req, res) => res.json({ status: "online", node: index, version: 1, uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000) }));
app.put("/chunks/:id", express.raw({ type: "application/octet-stream", limit: "2mb" }), async (req, res, next) => {
  try {
    const target = safeChunkPath(req.params.id);
    if (!target) return res.status(400).json({ error: "Invalid chunk id" });
    if (!Buffer.isBuffer(req.body)) return res.status(400).json({ error: "Expected binary chunk data" });
    await writeFile(target, req.body);
    res.status(201).json({ stored: true, bytes: req.body.length });
  } catch (error) { next(error); }
});
app.get("/chunks/:id", async (req, res, next) => {
  try {
    const target = safeChunkPath(req.params.id);
    if (!target) return res.status(400).json({ error: "Invalid chunk id" });
    const data = await readFile(target);
    res.type("application/octet-stream").send(data);
  } catch (error) {
    if (error.code === "ENOENT") return res.status(404).json({ error: "Chunk not found" });
    next(error);
  }
});
app.head("/chunks/:id", async (req, res, next) => {
  try {
    const target = safeChunkPath(req.params.id);
    if (!target) return res.status(400).end();
    await readFile(target);
    res.status(200).end();
  } catch (error) {
    if (error.code === "ENOENT") return res.status(404).end();
    next(error);
  }
});
app.get("/chunks/:id/checksum", async (req, res, next) => {
  try {
    const target = safeChunkPath(req.params.id);
    if (!target) return res.status(400).json({ error: "Invalid chunk id" });
    const data = await readFile(target);
    res.json({ size: data.length, checksum: createHash("sha256").update(data).digest("hex") });
  } catch (error) {
    if (error.code === "ENOENT") return res.status(404).json({ error: "Chunk not found" });
    next(error);
  }
});
app.delete("/chunks/:id", async (req, res, next) => {
  try {
    const target = safeChunkPath(req.params.id);
    if (!target) return res.status(400).json({ error: "Invalid chunk id" });
    await rm(target, { force: true });
    res.status(204).end();
  } catch (error) { next(error); }
});
app.use((error, req, res, next) => {
  console.error(`Node ${index}:`, error);
  res.status(500).json({ error: "Storage node operation failed" });
});

const port = Number(process.env.PORT || 4100 + index);
const host = process.env.STORAGE_NODE_HOST || "127.0.0.1";
app.listen(port, host, () => console.log(`Storage Node ${index} listening at http://${host}:${port}`));
