$ErrorActionPreference = "Stop"
$serverRoot = Split-Path -Parent $PSScriptRoot
Set-Location $serverRoot

$nodeProcesses = @()
foreach ($id in 1..6) {
    $nodeProcesses += Start-Process -FilePath "node" -ArgumentList "src/storage-node.js" -WorkingDirectory $serverRoot -PassThru -WindowStyle Minimized -Environment @{ STORAGE_NODE_ID = "$id" }
}

$hostAddress = if ($env:FILE_DEMO_HOST) { $env:FILE_DEMO_HOST } else { "127.0.0.1" }
Write-Host "Started 3 primary and 3 backup nodes on ports 4101 through 4106."
Write-Host "Starting the master on http://${hostAddress}:3001. Press Ctrl+C here to stop the master and its nodes."
try {
    npm run demo
}
finally {
    foreach ($process in $nodeProcesses) {
        if (-not $process.HasExited) { Stop-Process -Id $process.Id -Force }
    }
}
