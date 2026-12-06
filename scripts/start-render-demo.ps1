$ErrorActionPreference = "Stop"
$serverRoot = Split-Path -Parent $PSScriptRoot
Set-Location $serverRoot

npm run build
if ($LASTEXITCODE -ne 0) { throw "The React frontend could not be built." }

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
$nodeProcesses = @{}
$masterProcess = $null
$secretPointer = [IntPtr]::Zero
$renderNodeUrls = @{
    4 = "https://dfs-backup-4.onrender.com"
    5 = "https://dfs-backup-5.onrender.com"
    6 = "https://dfs-backup-6.onrender.com"
}

function Start-PrimaryNode([int]$id) {
    $previousId = $env:STORAGE_NODE_ID
    try {
        $env:STORAGE_NODE_ID = "$id"
        return Start-Process -FilePath "node" -ArgumentList "server/storage-node.js" -WorkingDirectory $serverRoot -PassThru -WindowStyle Minimized
    }
    finally {
        if ($null -eq $previousId) { Remove-Item Env:STORAGE_NODE_ID -ErrorAction SilentlyContinue }
        else { $env:STORAGE_NODE_ID = $previousId }
    }
}

try {
    foreach ($id in 4..6) {
        $variable = "DFS_NODE_${id}_URL"
        if (-not [Environment]::GetEnvironmentVariable($variable, "Process")) {
            [Environment]::SetEnvironmentVariable($variable, $renderNodeUrls[$id], "Process")
        }
        $url = [Environment]::GetEnvironmentVariable($variable, "Process").Trim().TrimEnd("/")
        if ($url -notmatch "^https://") { throw "$variable must be the HTTPS URL of its Render service." }
        [Environment]::SetEnvironmentVariable($variable, $url, "Process")
    }

    $tokenFile = Join-Path $serverRoot ".dfs-node-token"
    if (-not $env:DFS_NODE_TOKEN -and (Test-Path -LiteralPath $tokenFile)) {
        $env:DFS_NODE_TOKEN = (Get-Content -Raw -LiteralPath $tokenFile).Trim()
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

    foreach ($id in 1..3) { $nodeProcesses[$id] = Start-PrimaryNode $id }

    $nodesReady = $false
    for ($attempt = 0; $attempt -lt 20; $attempt++) {
        $nodesReady = $true
        foreach ($id in 1..3) {
            if ($nodeProcesses[$id].HasExited) { $nodesReady = $false; break }
            $port = 4100 + $id
            try {
                $health = Invoke-RestMethod -Uri "http://127.0.0.1:$port/health" -TimeoutSec 1
                if ($health.node -ne $id) { $nodesReady = $false; break }
            }
            catch { $nodesReady = $false; break }
        }
        if ($nodesReady) { break }
        Start-Sleep -Milliseconds 500
    }
    if (-not $nodesReady) { throw "A local primary node did not start. Check whether ports 4101-4103 are already in use." }

    Write-Host "Local primary nodes 1-3 are ready; Render backup nodes 4-6 are configured."
    Write-Host "Starting the master at http://$($env:FILE_DEMO_HOST):3001. Keep this window open; press Ctrl+C to stop."
    Write-Host "This launcher will automatically restart a local primary if its process exits."
    $masterProcess = Start-Process -FilePath "node" -ArgumentList "server/server.js" -WorkingDirectory $serverRoot -PassThru -NoNewWindow
    while (-not $masterProcess.HasExited) {
        Start-Sleep -Seconds 2
        foreach ($id in 1..3) {
            if ($nodeProcesses[$id].HasExited) {
                Write-Warning "Primary node $id stopped. Restarting it now."
                Start-Sleep -Milliseconds 500
                $nodeProcesses[$id] = Start-PrimaryNode $id
            }
        }
    }
}
finally {
    if ($secretPointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($secretPointer) }
    if ($null -ne $masterProcess -and -not $masterProcess.HasExited) {
        Stop-Process -Id $masterProcess.Id -Force -ErrorAction SilentlyContinue
    }
    foreach ($process in $nodeProcesses.Values) {
        if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force -ErrorAction SilentlyContinue }
    }
    foreach ($name in $requiredVariables) {
        [Environment]::SetEnvironmentVariable($name, $savedEnvironment[$name], "Process")
    }
}
