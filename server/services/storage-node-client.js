import { nodeRequestTimeoutMs, nodeToken, nodeUrls } from "../config/storage-nodes.js";

export async function requestStorageNode(nodeId, route, options = {}) {
  const { timeoutMs = nodeRequestTimeoutMs, ...fetchOptions } = options;
  let response;
  try {
    response = await fetch(`${nodeUrls[nodeId - 1]}${route}`, {
      ...fetchOptions,
      headers: { ...(fetchOptions.headers ?? {}), ...(nodeToken ? { Authorization: `Bearer ${nodeToken}` } : {}) },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (cause) {
    const detail = cause.cause?.code || cause.message || "connection failed";
    const error = new Error(`Storage node ${nodeId} could not be reached (${detail}).`, { cause });
    error.name = cause.name || "StorageNodeError";
    throw error;
  }
  if (!response.ok) throw new Error(`Storage Node ${nodeId} returned ${response.status}`);
  return response;
}

export function getStorageNodes() {
  return nodeUrls.map((url, index) => ({ id: index + 1, url, role: index < 3 ? "Primary" : "Backup", pairedWith: index < 3 ? index + 4 : index - 2 }));
}

export function nodeOrder(primary) {
  const preferred = [primary, primary + 3, (primary % 3) + 1];
  return [...new Set([...preferred, 1, 2, 3, 4, 5, 6])];
}
