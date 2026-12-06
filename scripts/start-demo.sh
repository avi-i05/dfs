#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
npm run build
export FILE_DEMO_HOST="${FILE_DEMO_HOST:-0.0.0.0}"

NODE_PIDS=()
STORAGE_NODE_ID=1 node server/storage-node.js & NODE_PIDS[0]=$!
STORAGE_NODE_ID=2 node server/storage-node.js & NODE_PIDS[1]=$!
STORAGE_NODE_ID=3 node server/storage-node.js & NODE_PIDS[2]=$!
STORAGE_NODE_ID=4 node server/storage-node.js & NODE_PIDS[3]=$!
STORAGE_NODE_ID=5 node server/storage-node.js & NODE_PIDS[4]=$!
STORAGE_NODE_ID=6 node server/storage-node.js & NODE_PIDS[5]=$!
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
node server/server.js & MASTER_PID=$!
while kill -0 "$MASTER_PID" 2>/dev/null; do
  sleep 2
  for index in "${!NODE_PIDS[@]}"; do
    if ! kill -0 "${NODE_PIDS[$index]}" 2>/dev/null; then
      id=$((index + 1))
      echo "Storage node ${id} stopped; restarting it."
      STORAGE_NODE_ID="$id" node server/storage-node.js & NODE_PIDS[$index]=$!
    fi
  done
done
wait "$MASTER_PID"
