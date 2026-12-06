export const nodeUrls = Array.from({ length: 6 }, (_, index) =>
  process.env[`DFS_NODE_${index + 1}_URL`] || `http://127.0.0.1:${4101 + index}`,
);
export const nodeToken = process.env.DFS_NODE_TOKEN;
export const nodeRequestTimeoutMs = Number(process.env.DFS_NODE_REQUEST_TIMEOUT_MS || 5000);
export const remoteUploadTimeoutMs = Number(process.env.DFS_UPLOAD_REMOTE_TIMEOUT_MS || 4500);
export const chunkSize = 1024 * 1024;
