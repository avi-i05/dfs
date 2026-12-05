$ErrorActionPreference = "Stop"
$serverRoot = Split-Path -Parent $PSScriptRoot
Set-Location $serverRoot

$requiredVariables = @(
    "DFS_NODE_4_URL",
    "DFS_NODE_5_URL",
    "DFS_NODE_6_URL",
    "DFS_NODE_TOKEN",
    "DFS_NODE_REQUEST_TIMEOUT_MS",
    "FILE_DEMO_HOST",
    "STORAGE_NODE_ID",
    "DFS_REPAIR_INTERVAL_MS"
)
$savedEnvironment = @{}
foreach ($name in $requiredVariables) { $savedEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, "Process") }
$nodeProcesses = @()
$secretPointer = [IntPtr]::Zero

try {
    foreach ($id in 4..6) {
        $variable = "DFS_NODE_${id}_URL"
        if (-not [Environment]::GetEnvironmentVariable($variable, "Process")) {
            [Environment]::SetEnvironmentVariable($variable, (Read-Host "Enter the HTTPS URL for Render backup node $id"), "Process")
        }
        $url = [Environment]::GetEnvironmentVariable($variable, "Process").Trim().TrimEnd("/")
        if ($url -notmatch "^https://") { throw "$variable must be the HTTPS URL of its Render service." }
        [Environment]::SetEnvironmentVariable($variable, $url, "Process")
    }

    if (-not $env:DFS_NODE_TOKEN) {
        $secureToken = Read-Host "Enter the shared DFS_NODE_TOKEN configured on Render" -AsSecureString
        $secretPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureToken)
        $env:DFS_NODE_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($secretPointer)
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPointer)
        $secretPointer = [IntPtr]::Zero
    }
    if (-not $env:DFS_NODE_TOKEN) { throw "DFS_NODE_TOKEN cannot be empty." }

    if (-not $env:DFS_NODE_REQUEST_TIMEOUT_MS) { $env:DFS_NODE_REQUEST_TIMEOUT_MS = "90000" }
    if (-not $env:FILE_DEMO_HOST) { $env:FILE_DEMO_HOST = "127.0.0.1" }

    foreach ($id in 1..3) {
        $env:STORAGE_NODE_ID = "$id"
        $nodeProcesses += Start-Process -FilePath "node" -ArgumentList "src/storage-node.js" -WorkingDirectory $serverRoot -PassThru -WindowStyle Minimized
    }
    if ($null -eq $savedEnvironment["STORAGE_NODE_ID"]) { Remove-Item Env:STORAGE_NODE_ID -ErrorAction SilentlyContinue }
    else { $env:STORAGE_NODE_ID = $savedEnvironment["STORAGE_NODE_ID"] }

    $nodesReady = $false
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        $nodesReady = $true
        foreach ($port in 4101..4103) {
            try { Invoke-RestMethod -Uri "http://127.0.0.1:$port/health" -TimeoutSec 1 | Out-Null }
            catch { $nodesReady = $false; break }
        }
        if ($nodesReady) { break }
        Start-Sleep -Milliseconds 500
    }
    if (-not $nodesReady) { throw "A local primary node did not start. Check whether ports 4101–4103 are already in use." }

    Write-Host "Local primary nodes 1–3 are ready; Render backup nodes 4–6 are configured."
    Write-Host "Starting the master at http://$($env:FILE_DEMO_HOST):3001. Keep this window open; press Ctrl+C to stop."
    npm run demo
}
finally {
    if ($secretPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPointer) }
    foreach ($process in $nodeProcesses) {
        if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue }
    }
    foreach ($name in $requiredVariables) {
        [Environment]::SetEnvironmentVariable($name, $savedEnvironment[$name], "Process")
    }
}
