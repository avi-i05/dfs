#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
export FILE_DEMO_HOST="${FILE_DEMO_HOST:-0.0.0.0}"

STORAGE_NODE_ID=1 node src/storage-node.js & NODE_1_PID=$!
STORAGE_NODE_ID=2 node src/storage-node.js & NODE_2_PID=$!
STORAGE_NODE_ID=3 node src/storage-node.js & NODE_3_PID=$!
MASTER_PID=""

cleanup() {
  [[ -z "$MASTER_PID" ]] || kill "$MASTER_PID" 2>/dev/null || true
  kill "$NODE_1_PID" "$NODE_2_PID" "$NODE_3_PID" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

nodes_ready=false
for attempt in {1..20}; do
  if curl -fsS http://127.0.0.1:4101/health >/dev/null 2>&1 && \
     curl -fsS http://127.0.0.1:4102/health >/dev/null 2>&1 && \
     curl -fsS http://127.0.0.1:4103/health >/dev/null 2>&1; then
    nodes_ready=true
    break
  fi
  sleep 0.5
done

if [[ "$nodes_ready" != true ]]; then
  echo "A storage node did not start within 10 seconds. Check whether ports 4101-4103 are already in use, then start that node alone to see its error." >&2
  exit 1
fi

echo "Storage nodes are ready. Starting the master on port ${FILE_DEMO_PORT:-3001}."
node src/file-demo.js & MASTER_PID=$!
wait "$MASTER_PID"
