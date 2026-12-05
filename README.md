# Distributed File System demo

This repository contains the file-only DFS demo: a master web app, six HTTP storage-node services, three-copy chunk replication, checksum verification, download failover, and automatic replica repair.

Install dependencies with `npm install` first.

On Windows, start the demo with `scripts\\start-demo.ps1` in PowerShell. On Debian, start it with `bash ./scripts/start-demo.sh` from this directory. To use Render Free for backup nodes 4–6 while keeping the master and primary nodes on Debian, follow [RENDER_SETUP.md](RENDER_SETUP.md).

Render Free is for demonstration only: its local filesystem is cleared after spin-down, restart, and redeploy. Keep a valid copy on another node while experimenting.
