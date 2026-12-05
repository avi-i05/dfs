# Distributed File System demo

This repository contains the file-only DFS demo: a master web app, six HTTP storage-node services, three-copy chunk replication, checksum verification, download failover, and automatic replica repair.

Install dependencies with `npm install` first.

For an all-local demo on Windows, run `scripts\\start-demo.ps1` in PowerShell. On Debian, run `bash ./scripts/start-demo.sh` from this directory. To keep the master and primary nodes on Windows and run backup nodes 4–6 on Render, follow [RENDER_SETUP.md](RENDER_SETUP.md) and start it with `scripts\\start-render-demo.ps1`.

Render Free is for demonstration only: its local filesystem is cleared after spin-down, restart, and redeploy. Keep a valid copy on another node while experimenting.
