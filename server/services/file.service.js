import { createHash, randomUUID } from "node:crypto";
import path from "node:path";
import { chunkSize, remoteUploadTimeoutMs } from "../config/storage-nodes.js";
import { insertFileRecord, listFiles, removeFile, renameFile, replaceFileRecord, setFileFolder } from "../repositories/file.repository.js";
import { nodeOrder, requestStorageNode } from "./storage-node-client.js";

async function putReplica(replica, data) {
  await requestStorageNode(replica.node, `/chunks/${encodeURIComponent(replica.id)}`, {
    method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: data,
    ...(replica.node > 3 ? { timeoutMs: remoteUploadTimeoutMs } : {}),
  });
}

async function createFileChunks(fileId, buffer, writtenReplicas) {
  const chunks = [];
  const storageFailures = [];
  for (let offset = 0, index = 0; offset < buffer.length || (buffer.length === 0 && index === 0); offset += chunkSize, index++) {
    const data = buffer.subarray(offset, Math.min(offset + chunkSize, buffer.length));
    const primary = (index % 3) + 1;
    const chunkId = `${fileId}-${index}`;
    const order = nodeOrder(primary);
    const replicas = [];
    const firstWave = await Promise.allSettled(order.slice(0, 3).map(async node => {
      const replica = { node, id: chunkId };
      await putReplica(replica, data);
      writtenReplicas.push(replica);
      return replica;
    }));
    for (let replicaIndex = 0; replicaIndex < firstWave.length; replicaIndex++) {
      const result = firstWave[replicaIndex];
      if (result.status === "fulfilled") replicas.push(result.value);
      else storageFailures.push(`node ${order[replicaIndex]}: ${result.reason?.message || "request failed"}`);
    }
    for (const node of order.slice(3)) {
      if (replicas.length >= 3) break;
      const replica = { node, id: chunkId };
      try { await putReplica(replica, data); replicas.push(replica); writtenReplicas.push(replica); }
      catch (error) { storageFailures.push(`node ${node}: ${error.message}`); }
    }
    if (replicas.length < 2) {
      console.error("File write could not reach storage quorum", JSON.stringify({ chunkId, successfulNodes: replicas.map(replica => replica.node), failures: storageFailures }));
      const error = new Error("File storage is temporarily unavailable. Please try again shortly.");
      error.status = 503;
      throw error;
    }
    chunks.push({ id: chunkId, index, node: primary, replicas, desiredReplicaCount: 3, size: data.length, checksum: createHash("sha256").update(data).digest("hex") });
    if (buffer.length === 0) break;
  }
  return chunks;
}

export async function storeUserFile(ownerId, uploadedFile, folderId) {
  const writtenReplicas = [];
  try {
    const id = randomUUID();
    const chunks = await createFileChunks(id, uploadedFile.buffer, writtenReplicas);
    const file = {
      id, name: path.basename(uploadedFile.originalname.replace(/\\/g, "/")), size: uploadedFile.size,
      type: uploadedFile.mimetype, uploadedAt: new Date().toISOString(), chunks,
    };
    await insertFileRecord(ownerId, file, folderId);
    return { ...file, folderId };
  } catch (error) {
    await Promise.all(writtenReplicas.map(({ node, id }) => requestStorageNode(node, `/chunks/${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {})));
    throw error;
  }
}

export async function replaceUserFileContent(ownerId, fileId, buffer) {
  const oldFile = await getUserFile(ownerId, fileId);
  if (!oldFile) return null;
  const writtenReplicas = [];
  try {
    const versionId = `${fileId}-${randomUUID()}`;
    const chunks = await createFileChunks(versionId, buffer, writtenReplicas);
    const replacement = {
      id: fileId, name: oldFile.name, size: buffer.length, type: oldFile.type,
      uploadedAt: new Date().toISOString(), chunks,
    };
    const updated = await replaceFileRecord(ownerId, fileId, replacement);
    if (!updated) throw new Error("File no longer exists in your account.");
    const oldReplicas = oldFile.chunks.flatMap(chunk => chunk.replicas?.length ? chunk.replicas : [{ node: chunk.node, id: chunk.id }]);
    void Promise.allSettled(oldReplicas.map(replica => requestStorageNode(replica.node, `/chunks/${encodeURIComponent(replica.id)}`, { method: "DELETE" })));
    return replacement;
  } catch (error) {
    void Promise.allSettled(writtenReplicas.map(replica => requestStorageNode(replica.node, `/chunks/${encodeURIComponent(replica.id)}`, { method: "DELETE" })));
    throw error;
  }
}

export async function getUserFile(ownerId, fileId) {
  return (await listFiles(ownerId)).find(file => file.id === fileId) || null;
}

export async function readUserFile(ownerId, fileId) {
  const file = await getUserFile(ownerId, fileId);
  if (!file) return null;
  const pieces = [];
  for (const chunk of [...file.chunks].sort((a, b) => a.index - b.index)) {
    const replicas = chunk.replicas?.length ? chunk.replicas : [{ node: chunk.node, id: chunk.id }];
    let verifiedData = null;
    for (const replica of replicas) {
      try {
        const response = await requestStorageNode(replica.node, `/chunks/${encodeURIComponent(replica.id)}`);
        const data = Buffer.from(await response.arrayBuffer());
        if (createHash("sha256").update(data).digest("hex") === chunk.checksum) { verifiedData = data; break; }
      } catch {}
    }
    if (!verifiedData) return { file, data: null };
    pieces.push(verifiedData);
  }
  return { file, data: Buffer.concat(pieces) };
}

export async function removeUserFile(ownerId, fileId) {
  const file = await getUserFile(ownerId, fileId);
  if (!file) return { found: false, removed: false };
  const removed = await removeFile(ownerId, file.id);
  if (!removed) return { found: true, removed: false };

  // Removing metadata must not depend on every storage node being online. Clean up
  // chunks on a best-effort basis after the file is removed from the user's view.
  const cleanup = file.chunks.flatMap(chunk =>
    (chunk.replicas?.length ? chunk.replicas : [{ node: chunk.node, id: chunk.id }])
      .map(replica => requestStorageNode(replica.node, `/chunks/${encodeURIComponent(replica.id)}`, { method: "DELETE" })),
  );
  void Promise.allSettled(cleanup);
  return { found: true, removed: true };
}

export const renameUserFile = (ownerId, fileId, name) => renameFile(ownerId, fileId, name);
export const moveUserFile = (ownerId, fileId, folderId) => setFileFolder(ownerId, fileId, folderId);
export const listUserFiles = (ownerId, folderId) => listFiles(ownerId, folderId);
