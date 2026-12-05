# Render Free demo deployment

This connects the Debian master and three local primary nodes to three Render web services running backup nodes 4–6. Use it to demonstrate remote node communication. Render Free filesystems are temporary, so this is not durable backup storage.

## Create the three Render services

Push this project version to GitHub, then create three **Web Services** from the DFS repository. For each service, configure:

- Root directory: the folder containing this `package.json`.
- Build command: `npm install`.
- Plan: Free.
- Health check path: `/health`.
- Environment variables:
  - `STORAGE_NODE_ID`: `4`, `5`, or `6`, one ID per service.
  - `STORAGE_NODE_HOST`: `0.0.0.0`.
  - `DFS_NODE_TOKEN`: the same long random secret for all three services and the Debian master. Generate one on Debian with `openssl rand -hex 32`; keep it private.
- Start command, changing the ID for each service:

```bash
STORAGE_NODE_ID=4 npm run node
```

Render sets `PORT` automatically. After deployment, copy each service’s HTTPS URL, such as `https://dfs-backup-4.onrender.com`.

Chunk read, write, delete, and checksum requests require the shared bearer token. `/health` is public for Render health checks and uptime monitoring.

## Start the Debian master with Render backups

Stop the current all-local launcher. From the Debian project folder containing `package.json`, set the actual service URLs and the same secret you configured in Render:

```bash
export DFS_NODE_4_URL="https://dfs-backup-4.onrender.com"
export DFS_NODE_5_URL="https://dfs-backup-5.onrender.com"
export DFS_NODE_6_URL="https://dfs-backup-6.onrender.com"
export DFS_NODE_TOKEN="paste-the-shared-secret-here"
export DFS_NODE_REQUEST_TIMEOUT_MS=90000
bash ./scripts/start-render-demo.sh
```

This starts nodes 1–3 locally and the master on Debian. The master connects to Render for nodes 4–6. Once it starts, automatic repair will repopulate the empty Render nodes from valid local copies already listed in Debian's metadata. Keep the existing Debian `.file-demo` directory and all local primary data in place during this migration. Open the Debian laptop’s LAN address on port 3001 from Windows.

## Verify

Upload a new test file. The dashboard should show three copies per chunk, including the paired Render backup. Download the file and confirm it opens. Stop a local primary and confirm a surviving replica still serves the download.

UptimeRobot can monitor each service’s `/health` URL. Its free checks run every five minutes, within Render’s 15-minute idle window, but keeping three services warm consumes the workspace’s included 750 free instance hours. If all three stay awake continuously, that allowance works out to about 250 hours (roughly 10 days) for each service, before accounting for other free services in the workspace. Render can still restart a service, and Free local files are cleared when it spins down, restarts, or redeploys. If Render clears a copy, the master can repair it only while another valid replica survives. See [Render Free limitations](https://render.com/docs/free) and [UptimeRobot monitoring intervals](https://help.uptimerobot.com/en/articles/11360876-what-is-a-monitoring-interval-in-uptimerobot).
