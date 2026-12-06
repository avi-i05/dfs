# Architecture guide

This project is a learning-focused distributed file storage demo. It separates the browser UI, HTTP/API layer, business rules, database access, and storage-node communication so each part can be read and changed on its own.

## Project layout

```text
client/                 React + Vite frontend source
  src/components/       Shared UI components
  src/features/         Auth, profile, file manager, and admin screens
  src/lib/               Browser API client
  src/utils/             Formatting and display helpers
server/
  app.js                 Express middleware and route mounting
  server.js              Database initialization, HTTP listener, repair worker
  controllers/           Request validation and HTTP responses
  routes/                URL-to-controller mapping
  middleware/            Authentication, uploads, security, errors
  services/              Account, file, folder, cluster, and node logic
  repositories/          SQL queries grouped by domain
  db/                    PostgreSQL pool, schema, and transactions
  config/                Paths, node settings, and shared configuration
  utils/                 Validation and safe response shaping
scripts/                 Local and Render-backed launchers
dist/                    Generated Vite build output; ignored by Git
```

`server/file-demo.js` is a tiny compatibility entry point. New server code belongs in `server/server.js`, `server/app.js`, or the domain modules above. `client/` and `server/` are sibling folders at the repository root, so both are included when the project is pushed.

## Request flow

For example, an upload follows this path:

1. `server/routes/file.routes.js` matches `POST /api/files`, checks that the session is signed in, and applies the upload-size limit.
2. `server/controllers/file.controller.js` validates the destination folder and converts the result into an HTTP response.
3. `server/services/file.service.js` splits the file into chunks, calculates checksums, writes replicas, and records metadata.
4. `server/repositories/file.repository.js` stores file and chunk records through PostgreSQL.
5. `server/services/storage-node-client.js` sends authenticated requests to storage nodes.

The React file manager talks to the API through `client/src/lib/api.js`. Feature screens live in their own folders, while `client/src/App.jsx` only handles sign-in state, the top-level dashboard switch, and shared dialogs.

## Data ownership and access

- Every file and folder has an account owner. Repository operations take that owner ID from the authenticated session.
- Account shares live in `file_shares`; they grant read/download access to a specific recipient account, not ownership. Shared downloads resolve the current permission before reading the owner's stored chunks, and deleting a file cascades its shares.
- Preview requests use the same owner/share checks as downloads. Text and code edits write a new set of replicated chunks, switch metadata in a database transaction, then remove the old copies; shared viewers receive inline read-only content.
- Admin endpoints use `middleware/auth.middleware.js` to check the admin role on the server for each request.
- PostgreSQL stores users, sessions, folders, file metadata, chunk metadata, and replica locations. Storage nodes store chunk bytes.
- Folders are metadata only. Moving a file changes its folder reference; it does not rewrite or copy chunk data.
- Replica repair runs from the server worker and can also be started by an administrator.

## Local development

Start the cluster master and local storage nodes in one terminal:

```powershell
.\scripts\start-demo.ps1
```

Start Vite in a second terminal to edit the frontend:

```powershell
npm run dev
```

Open **http://localhost:5173**. Vite proxies `/api` requests to the master on port 3001. For a production-style local run, use one of the scripts in `scripts/`; they build `client/` into `dist/` before starting the master. The master checks that at least two primary storage nodes are reachable before it accepts traffic.

## Design boundaries

This is a single-process master with PostgreSQL metadata and separate storage-node processes. The nodes expose a small HTTP interface and use checksums for verification. It is intended to demonstrate chunking, replication, failover, and repair; it is not a hardened production service. Render Free storage is ephemeral, so it is for demonstrations rather than durable backups.
