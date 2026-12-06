import "dotenv/config";
import { createApp } from "./app.js";
import { initializeDatabase } from "./db/schema.js";
import { pool } from "./db/pool.js";
import { runReplicaRepair, startReplicaRepairWorker } from "./services/cluster.service.js";
import { requestStorageNode } from "./services/storage-node-client.js";

await initializeDatabase();
const primaryHealth = await Promise.allSettled([1, 2, 3].map(async id => {
  const response = await requestStorageNode(id, "/ready");
  const health = await response.json();
  if (health.node !== id) throw new Error(`Expected storage node ${id}, but reached node ${health.node}.`);
}));
const readyPrimaryCount = primaryHealth.filter(result => result.status === "fulfilled").length;
if (readyPrimaryCount < 2) {
  const failedNodes = primaryHealth.flatMap((result, index) => result.status === "rejected" ? [`node ${index + 1}: ${result.reason.message}`] : []);
  await pool.end().catch(() => {});
  throw new Error(`Only ${readyPrimaryCount} of 3 primary storage nodes are reachable. Start the project with scripts/start-demo.ps1 (or scripts/start-render-demo.ps1), then retry. ${failedNodes.join("; ")}`);
}
const app = createApp();
const port = Number(process.env.FILE_DEMO_PORT || 3001);
const host = process.env.FILE_DEMO_HOST || "127.0.0.1";
const server = app.listen(port, host, () => console.log(`DFS master ready at http://${host}:${port}`));
const repairTimer = startReplicaRepairWorker();

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(async () => {
    clearInterval(repairTimer);
    await pool.end().catch(() => {});
    process.exit(0);
  }));
}
