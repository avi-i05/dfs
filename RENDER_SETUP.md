# Windows master with Render backup nodes

This setup runs the master and primary storage nodes 1–3 on your Windows laptop. Render runs backup nodes 4–6. Start this only while you are demonstrating the project: Render Free services can sleep and their local files are temporary, so these are demonstration replicas rather than durable backups.

## 1. Push the latest code to GitHub

From PowerShell in this folder, check the branch and commit the Windows Render launcher and this guide. Push them to the branch you use for deployment:

```powershell
git status
git add scripts/start-render-demo.ps1 RENDER_SETUP.md
git commit -m "Add Windows launcher for Render backup nodes"
git push
```

If you have other uncommitted work you want to include, review `git status` and add those files intentionally.

## 2. Create one shared secret

In PowerShell, run:

```powershell
node -p "require('node:crypto').randomBytes(32).toString('hex')"
```

Copy the output somewhere private temporarily. Do not add it to Git or post it in chat.

## 3. Create the Render service for backup node 4

In the Render dashboard, create a **Web Service** from your DFS GitHub repository and set:

- **Name:** `dfs-backup-4` (or another unique name)
- **Branch:** the branch you just pushed
- **Root Directory:** leave blank if `package.json` is at the repository root; otherwise enter its relative folder (for example `dfs-server`)
- **Runtime:** Node
- **Build Command:** `npm install`
- **Start Command:** `STORAGE_NODE_ID=4 npm run node`
- **Instance Type:** Free
- **Health Check Path:** `/health`

Add these environment variables in the service’s environment settings:

| Key | Value |
| --- | --- |
| `STORAGE_NODE_ID` | `4` |
| `STORAGE_NODE_HOST` | `0.0.0.0` |
| `DFS_NODE_TOKEN` | the secret generated in step 2 |

Deploy it. Wait for the deploy to succeed, then open `https://YOUR-SERVICE.onrender.com/health`. It should return JSON with `"status":"online"` and `"node":4`. Copy the service’s HTTPS base URL.

## 4. Create backup nodes 5 and 6

Create two more Web Services from the same repository and branch, using the same build command, Free plan, root directory, and health-check path. Change both the name and `STORAGE_NODE_ID` for each service:

| Service | Start Command | `STORAGE_NODE_ID` | Health response node |
| --- | --- | --- | --- |
| `dfs-backup-5` | `STORAGE_NODE_ID=5 npm run node` | `5` | `5` |
| `dfs-backup-6` | `STORAGE_NODE_ID=6 npm run node` | `6` | `6` |

Set `STORAGE_NODE_HOST=0.0.0.0` and the exact same `DFS_NODE_TOKEN` on both. Wait for each deploy and check its `/health` URL. Copy both HTTPS base URLs.

## 5. Start the Windows master and local primary nodes

In PowerShell, open this project folder and run:

```powershell
npm install
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\start-render-demo.ps1
```

When prompted, enter the three Render HTTPS base URLs and the shared secret. The secret prompt does not display what you type. This starts local nodes 1–3 and the master; it does not start local nodes 4–6. Keep the PowerShell window open, then open **http://localhost:3001** in your browser.

The launcher uses a 90-second storage-node request timeout to allow for Render cold starts. The first health check or file operation may take about a minute while a sleeping service wakes.

## 6. Verify the distribution

Upload a small test file, wait for the cluster health panel to refresh, then download it and open the downloaded copy. Each chunk should have three replicas: its local primary, its paired Render backup, and another local primary. The dashboard should show Render nodes 4–6 when they are awake.

When done, press **Ctrl+C** in the PowerShell window to stop the master and local nodes. Render Free services may sleep after inactivity and lose their local files when they sleep, restart, or redeploy. The local copies can allow repair after the Render services wake, but Render Free storage is not durable backup. See [Render Free limitations](https://render.com/docs/free).
