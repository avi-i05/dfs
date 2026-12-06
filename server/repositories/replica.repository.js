import { pool } from "../db/pool.js";
import { withTransaction } from "../db/transaction.js";

export async function saveChunkReplicas(chunkId, replicas) {
  await withTransaction(async client => {
    await client.query("DELETE FROM chunk_replicas WHERE chunk_id = $1", [chunkId]);
    for (const replica of replicas) {
      await client.query(
        "INSERT INTO chunk_replicas (chunk_id, node_id, replica_id) VALUES ($1, $2, $3)",
        [chunkId, replica.node, replica.id],
      );
    }
  });
}

