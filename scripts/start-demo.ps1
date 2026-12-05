$ErrorActionPreference = "Stop"
$serverRoot = Split-Path -Parent $PSScriptRoot
Set-Location $serverRoot

$nodeProcesses = @()
$previousNodeId = $env:STORAGE_NODE_ID
try {
    foreach ($id in 1..6) {
        # Set the ID before launching so this also works in Windows PowerShell 5.1,
        # where Start-Process does not support its newer -Environment parameter.
        $env:STORAGE_NODE_ID = "$id"
        $nodeProcesses += Start-Process -FilePath "node" -ArgumentList "src/storage-node.js" -WorkingDirectory $serverRoot -PassThru -WindowStyle Minimized
    }
}
finally {
    if ($null -eq $previousNodeId) { Remove-Item Env:STORAGE_NODE_ID -ErrorAction SilentlyContinue }
    else { $env:STORAGE_NODE_ID = $previousNodeId }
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
