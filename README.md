# Distributed File System

This project is a personal file cluster with sign-up/sign-in, profile and password management, private file lists, account-to-account read-only file sharing, file upload/download/delete, chunk checksums, storage-node failover, and automatic replica repair.

The project uses React and Vite for the frontend and Express with PostgreSQL for the backend. The server is organized into routes, controllers, middleware, services, and domain repositories. See [ARCHITECTURE.md](ARCHITECTURE.md) for the module map and example upload flow.

## Start it on Windows

1. Copy `.env.example` to `.env` and replace `SESSION_SECRET` with a random value. In PowerShell, generate one with:

   ```powershell
   node -p "require('node:crypto').randomBytes(48).toString('hex')"
   ```

2. Start PostgreSQL. With Docker Desktop installed, run:

   ```powershell
   docker compose up -d postgres
   ```

   The compose file keeps the database data in a named local volume. If you use Render PostgreSQL instead, put its external connection URL in `.env` as `DATABASE_URL`; use the external URL with TLS required (`sslmode=require`).

3. Install packages, then start the six local storage nodes and master:

   ```powershell
   npm install
   Set-ExecutionPolicy -Scope Process Bypass
   .\scripts\start-demo.ps1
   ```

   Keep this launcher window open while using the site. It checks that all six nodes answer health checks, restarts a local node if its process exits, and writes node/master logs under `.file-demo\logs`. Starting `node server/server.js` directly now stops with a clear readiness message unless at least two primary nodes are available.

   Or run `scripts\start-render-demo.ps1` to use local primary nodes 1–3 and the configured Render backup nodes 4–6. The launcher reads the shared node token from `.dfs-node-token` or prompts for it, and checks that the three local primaries are ready before starting the master.

Open **http://localhost:3001**, create an account, and upload a file. The first account adopts any existing `.file-demo/metadata.json` uploads. PostgreSQL stores accounts, sessions, profiles, and file/chunk metadata; storage nodes hold chunk bytes.

The dashboard is built with React and Vite. The Windows launch scripts build the frontend before starting the master. For frontend development, start the cluster with `scripts\start-demo.ps1`, then run `npm run dev` in a second terminal and open **http://localhost:5173**. Vite serves the changing React source and forwards `/api` requests to the cluster master on port 3001.

## Administrator dashboard

The normal account view only manages that account's files and profile. To enable the separate administrator dashboard, set `DFS_ADMIN_EMAIL` in `.env` to your account's email address, then restart the master. On startup, that existing account is promoted; if you have not signed up yet, registering with that email creates the administrator account. Sign in again to get a fresh session, then use **Admin** in the top bar.

Administrators can check primary and backup node health and copy counts, see account file and storage usage, disable or re-enable non-admin accounts, and start replica repair. Disabling an account ends its active sessions. Admin endpoints check the role on the server for every request; hiding the dashboard button is not the access control.

## Current account features

- Passwords are hashed before storage; sessions are stored in PostgreSQL and use HTTP-only same-site cookies.
- Every file operation is scoped to the signed-in account. Common images, video, audio, and PDFs can be previewed in the dashboard; text and code files up to 2 MB can be edited and saved back to distributed storage. Other formats remain downloadable.
- File owners can share a file with another active, registered account by email. Recipients can view its details and download it from **Shared with me**; owners can revoke access at any time. Shared files stay owned by the sender and do not appear in the recipient's personal storage quota.
- Users can create nested folders, browse with breadcrumbs, rename or delete folders, move files between folders, rename files, and upload directly into the current folder. Deleting a folder returns its files to **All files**.
- Profiles can update display name and email after confirming the current password, and change password after confirming it.
- Uploads try the planned nodes first, then available alternatives. They need at least two successful copies; automatic repair works toward three copies.
- `DATABASE_URL` and `SESSION_SECRET` are local secrets in `.env`; `.env` is ignored by Git.

Render Free storage-node disks are temporary. They are suitable for demonstrating remote replicas, not as durable backups.
