#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
npm run build

for name in DFS_NODE_4_URL DFS_NODE_5_URL DFS_NODE_6_URL DFS_NODE_TOKEN; do
  if [[ -z "${!name:-}" ]]; then
    echo "Set $name before starting the Render-backed demo." >&2
    exit 1
  fi
done

export FILE_DEMO_HOST="${FILE_DEMO_HOST:-0.0.0.0}"
export DFS_NODE_REQUEST_TIMEOUT_MS="${DFS_NODE_REQUEST_TIMEOUT_MS:-90000}"

NODE_PIDS=()
STORAGE_NODE_ID=1 node server/storage-node.js & NODE_PIDS[0]=$!
STORAGE_NODE_ID=2 node server/storage-node.js & NODE_PIDS[1]=$!
STORAGE_NODE_ID=3 node server/storage-node.js & NODE_PIDS[2]=$!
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
  for port in {4101..4103}; do
    if ! curl -fsS "http://127.0.0.1:${port}/health" >/dev/null 2>&1; then nodes_ready=false; break; fi
  done
  if [[ "$nodes_ready" == true ]]; then break; fi
  sleep 0.5
done

if [[ "$nodes_ready" != true ]]; then
  echo "A local primary node did not start within 10 seconds. Check ports 4101-4103." >&2
  exit 1
fi

echo "Local primary nodes are ready. Render backup URLs are configured."
echo "Starting master on port ${FILE_DEMO_PORT:-3001}; press Ctrl+C to stop it and local nodes."
node server/server.js & MASTER_PID=$!
while kill -0 "$MASTER_PID" 2>/dev/null; do
  sleep 2
  for index in "${!NODE_PIDS[@]}"; do
    if ! kill -0 "${NODE_PIDS[$index]}" 2>/dev/null; then
      id=$((index + 1))
      echo "Primary node ${id} stopped; restarting it."
      STORAGE_NODE_ID="$id" node server/storage-node.js & NODE_PIDS[$index]=$!
    fi
  done
done
wait "$MASTER_PID"
