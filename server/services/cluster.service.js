import { createHash } from "node:crypto";
import { listFiles } from "../repositories/file.repository.js";
import { listUsers, removeAllUserSessions, setUserDisabled } from "../repositories/user.repository.js";
import { saveChunkReplicas } from "../repositories/replica.repository.js";
import { getStorageNodes, nodeOrder, requestStorageNode } from "./storage-node-client.js";

let repairState = { startedAt: null, completedAt: null, running: false, repairedCopies: 0, missingCopies: 0, unavailableChunks: 0, error: null };
let repairPromise = null;

async function checkReplica(chunk, replica) {
  try {
    const response = await requestStorageNode(replica.node, `/chunks/${encodeURIComponent(replica.id)}/checksum`);
    return (await response.json()).checksum === chunk.checksum;
  } catch { return false; }
}

async function readHealthyCopy(chunk, replicas) {
  for (const replica of replicas) {
    try {
      const response = await requestStorageNode(replica.node, `/chunks/${encodeURIComponent(replica.id)}`);
      const data = Buffer.from(await response.arrayBuffer());
      if (createHash("sha256").update(data).digest("hex") === chunk.checksum) return data;
    } catch {}
  }
  return null;
}

async function writeCopy(replica, data) {
  await requestStorageNode(replica.node, `/chunks/${encodeURIComponent(replica.id)}`, {
    method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: data,
  });
}

async function repairMetadata() {
  const files = await listFiles(null);
  for (const file of files) for (const chunk of file.chunks) {
    const current = chunk.replicas?.length ? chunk.replicas : [{ node: chunk.node, id: chunk.id }];
    const source = await readHealthyCopy(chunk, current);
    if (!source) { repairState.unavailableChunks++; continue; }
    const healthy = [];
    for (const replica of current) if (await checkReplica(chunk, replica)) healthy.push(replica);
    const desired = chunk.desiredReplicaCount || 3;
    repairState.missingCopies += Math.max(0, desired - healthy.length);
    const candidates = [
      ...current.filter(replica => !healthy.some(item => item.node === replica.node)).map(replica => replica.node),
      ...nodeOrder(chunk.node).filter(node => !current.some(replica => replica.node === node)),
    ];
    const rebuilt = new Map(healthy.map(replica => [replica.node, replica]));
    for (const node of candidates) {
      if (rebuilt.size >= desired) break;
      const replica = { node, id: chunk.id };
      try { await writeCopy(replica, source); rebuilt.set(node, replica); repairState.repairedCopies++; } catch {}
    }
    let updated = current;
    if (rebuilt.size >= desired) updated = [...rebuilt.values()].slice(0, desired);
    else {
      const existing = new Set(current.map(replica => replica.node));
      updated = [...current, ...[...rebuilt.values()].filter(replica => !existing.has(replica.node))];
    }
    if (updated.length !== current.length || updated.some((replica, index) => replica.node !== current[index]?.node || replica.id !== current[index]?.id)) {
      await saveChunkReplicas(chunk.id, updated);
    }
  }
}

export async function runReplicaRepair() {
  if (repairPromise) return repairPromise;
  repairState = { ...repairState, startedAt: new Date().toISOString(), completedAt: null, running: true, repairedCopies: 0, missingCopies: 0, unavailableChunks: 0, error: null };
  repairPromise = (async () => {
    try { await repairMetadata(); }
    catch (error) { repairState.error = error.message; console.error("Automatic replica repair failed:", error.message); }
    finally { repairState.running = false; repairState.completedAt = new Date().toISOString(); }
    return { ...repairState };
  })();
  try { return await repairPromise; } finally { repairPromise = null; }
}

export function getRepairStatus() { return { ...repairState }; }

export async function getClusterOverview() {
  const [users, files] = await Promise.all([listUsers(), listFiles(null)]);
  const counts = Array(6).fill(0);
  let chunks = 0;
  for (const file of files) for (const chunk of file.chunks) {
    chunks++;
    for (const replica of chunk.replicas || []) if (replica.node >= 1 && replica.node <= 6) counts[replica.node - 1]++;
  }
  const nodes = await Promise.all(getStorageNodes().map(async node => {
    const startedAt = Date.now();
    try {
      try { await requestStorageNode(node.id, "/ready", { timeoutMs: 3500 }); }
      catch (error) {
        // Older Render nodes expose only the public health route until they redeploy.
        if (!error.message.includes("returned 404")) throw error;
        await requestStorageNode(node.id, "/health", { timeoutMs: 3500 });
      }
      return { id: node.id, name: `Storage node ${node.id}`, role: node.role, pairedWith: node.pairedWith, online: true, latencyMs: Date.now() - startedAt, storedCopies: counts[node.id - 1] };
    } catch (error) {
      const reason = error.name === "TimeoutError" ? "Health check timed out" : error.message;
      return { id: node.id, name: `Storage node ${node.id}`, role: node.role, pairedWith: node.pairedWith, online: false, latencyMs: null, storedCopies: counts[node.id - 1], failureReason: reason };
    }
  }));
  return { stats: { users: users.length, files: files.length, storageBytes: users.reduce((sum, user) => sum + user.storageBytes, 0), chunks }, nodes, repair: getRepairStatus() };
}

export async function listAccounts() { return listUsers(); }
export async function setAccountDisabled(id, disabled) {
  const updated = await setUserDisabled(id, disabled);
  if (updated && disabled) await removeAllUserSessions(id);
  return updated;
}

export function startReplicaRepairWorker(intervalMs = Number(process.env.DFS_REPAIR_INTERVAL_MS || 15000)) {
  const timer = setInterval(() => { runReplicaRepair().catch(error => console.error("Automatic replica repair failed:", error)); }, intervalMs);
  timer.unref();
  return timer;
}
