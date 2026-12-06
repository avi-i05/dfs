$ErrorActionPreference = "Stop"
$serverRoot = Split-Path -Parent $PSScriptRoot
Set-Location $serverRoot

npm run build
if ($LASTEXITCODE -ne 0) { throw "The frontend build failed." }

$logRoot = Join-Path $serverRoot ".file-demo\logs"
New-Item -ItemType Directory -Path $logRoot -Force | Out-Null
$nodeProcesses = @{}
$masterProcess = $null
$previousNodeId = $env:STORAGE_NODE_ID

function Start-LocalNode([int]$id) {
    $oldId = $env:STORAGE_NODE_ID
    try {
        $env:STORAGE_NODE_ID = "$id"
        return Start-Process -FilePath "node" -ArgumentList "server/storage-node.js" -WorkingDirectory $serverRoot -PassThru -WindowStyle Minimized -RedirectStandardOutput (Join-Path $logRoot "node-$id.log") -RedirectStandardError (Join-Path $logRoot "node-$id-error.log")
    }
    finally {
        if ($null -eq $oldId) { Remove-Item Env:STORAGE_NODE_ID -ErrorAction SilentlyContinue }
        else { $env:STORAGE_NODE_ID = $oldId }
    }
}

try {
    foreach ($id in 1..6) { $nodeProcesses[$id] = Start-LocalNode $id }

    $nodesReady = $false
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        $nodesReady = $true
        foreach ($id in 1..6) {
            if ($nodeProcesses[$id].HasExited) { $nodesReady = $false; break }
            try {
                $health = Invoke-RestMethod -Uri "http://127.0.0.1:$((4100 + $id))/health" -TimeoutSec 1
                if ($health.node -ne $id) { $nodesReady = $false; break }
            }
            catch { $nodesReady = $false; break }
        }
        if ($nodesReady) { break }
        Start-Sleep -Milliseconds 500
    }
    if (-not $nodesReady) {
        throw "Storage nodes 1-6 did not become ready. Check .file-demo\logs\node-*-error.log and confirm ports 4101-4106 are free."
    }

    $hostAddress = if ($env:FILE_DEMO_HOST) { $env:FILE_DEMO_HOST } else { "127.0.0.1" }
    Write-Host "All 6 storage nodes are ready."
    Write-Host "Starting the master at http://${hostAddress}:3001. Press Ctrl+C to stop the whole cluster."
    Write-Host "Node output is in .file-demo\logs. This launcher restarts a local node if it exits."
    $masterProcess = Start-Process -FilePath "node" -ArgumentList "server/server.js" -WorkingDirectory $serverRoot -PassThru -NoNewWindow -RedirectStandardOutput (Join-Path $logRoot "master.log") -RedirectStandardError (Join-Path $logRoot "master-error.log")

    while (-not $masterProcess.HasExited) {
        Start-Sleep -Seconds 2
        foreach ($id in 1..6) {
            if ($nodeProcesses[$id].HasExited) {
                Write-Warning "Storage node $id stopped. Restarting it."
                Start-Sleep -Milliseconds 500
                $nodeProcesses[$id] = Start-LocalNode $id
            }
        }
    }
    Get-Content (Join-Path $logRoot "master-error.log") -Tail 12 -ErrorAction SilentlyContinue
    throw "The master process exited. Review .file-demo\logs\master.log and master-error.log."
}
finally {
    if ($null -ne $previousNodeId) { $env:STORAGE_NODE_ID = $previousNodeId }
    else { Remove-Item Env:STORAGE_NODE_ID -ErrorAction SilentlyContinue }
    if ($null -ne $masterProcess -and -not $masterProcess.HasExited) { Stop-Process -Id $masterProcess.Id -Force -ErrorAction SilentlyContinue }
    foreach ($process in $nodeProcesses.Values) {
        if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue }
    }
}
