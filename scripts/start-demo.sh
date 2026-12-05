#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
export FILE_DEMO_HOST="${FILE_DEMO_HOST:-0.0.0.0}"

NODE_PIDS=()
STORAGE_NODE_ID=1 node src/storage-node.js & NODE_PIDS[0]=$!
STORAGE_NODE_ID=2 node src/storage-node.js & NODE_PIDS[1]=$!
STORAGE_NODE_ID=3 node src/storage-node.js & NODE_PIDS[2]=$!
STORAGE_NODE_ID=4 node src/storage-node.js & NODE_PIDS[3]=$!
STORAGE_NODE_ID=5 node src/storage-node.js & NODE_PIDS[4]=$!
STORAGE_NODE_ID=6 node src/storage-node.js & NODE_PIDS[5]=$!
MASTER_PID=""

cleanup() {
  [[ -z "$MASTER_PID" ]] || kill "$MASTER_PID" 2>/dev/null || true
  kill "${NODE_PIDS[@]}" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

nodes_ready=false
for attempt in {1..20}; do
  nodes_ready=true
  for port in {4101..4106}; do
    if ! curl -fsS "http://127.0.0.1:${port}/health" >/dev/null 2>&1; then nodes_ready=false; break; fi
  done
  if [[ "$nodes_ready" == true ]]; then
    break
  fi
  sleep 0.5
done

if [[ "$nodes_ready" != true ]]; then
  echo "A storage node did not start within 10 seconds. Check whether ports 4101-4106 are already in use, then start the failed node alone to see its error." >&2
  exit 1
fi

echo "Storage nodes are ready. Starting the master on port ${FILE_DEMO_PORT:-3001}."
node src/file-demo.js & MASTER_PID=$!
wait "$MASTER_PID"
