# ChainCert one-click start (Windows PowerShell)
# Usage:  powershell -ExecutionPolicy Bypass -File .\start.ps1  [-Mock] [-Reseed]
param(
    [switch]$Mock,     # skip Hardhat, use the simulated chain
    [switch]$Reseed    # wipe app data and seed demo data again
)
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $root

function Test-Port($port) {
    try { $c = New-Object Net.Sockets.TcpClient; $c.Connect("127.0.0.1", $port); $c.Close(); return $true } catch { return $false }
}
function Wait-Port($port, $seconds) {
    for ($i = 0; $i -lt $seconds; $i++) { if (Test-Port $port) { return $true }; Start-Sleep -Seconds 1 }
    return $false
}

Write-Host "== ChainCert ==" -ForegroundColor Cyan

# 0. MongoDB
if (-not (Test-Port 27017)) {
    Write-Host "MongoDB not reachable on 27017. Trying to start the MongoDB service..." -ForegroundColor Yellow
    try { Start-Service MongoDB } catch { Write-Host "Start MongoDB manually (mongod) and re-run." -ForegroundColor Red; exit 1 }
    Wait-Port 27017 20 | Out-Null
}

# 1. Install deps on first run
if (-not (Test-Path "$root\backend\.venv")) {
    Write-Host "Creating Python venv..." -ForegroundColor Cyan
    python -m venv "$root\backend\.venv"
    & "$root\backend\.venv\Scripts\pip.exe" install -r "$root\backend\requirements.txt"
}
if (-not (Test-Path "$root\frontend\node_modules")) { Push-Location "$root\frontend"; npm install; Pop-Location }

# 2. Blockchain
$chainMode = "auto"
if ($Mock) {
    $chainMode = "mock"
} else {
    if (-not (Test-Path "$root\contracts\node_modules")) { Push-Location "$root\contracts"; npm install; Pop-Location }
    if (-not (Test-Port 8545)) {
        Write-Host "Starting Hardhat node on :8545 ..." -ForegroundColor Cyan
        Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\contracts'; `$host.UI.RawUI.WindowTitle='ChainCert - Hardhat node'; npx hardhat node"
        if (-not (Wait-Port 8545 60)) { Write-Host "Hardhat node did not start; falling back to simulated chain." -ForegroundColor Yellow; $chainMode = "mock" }
    }
    if ($chainMode -ne "mock") {
        Write-Host "Deploying ChainCertRegistry..." -ForegroundColor Cyan
        Push-Location "$root\contracts"; npx hardhat run scripts/deploy.js --network localhost; Pop-Location
    }
}

# 3. Backend
$env:CHAIN_MODE = $chainMode
if ($Reseed) { Push-Location "$root\backend"; & ".\.venv\Scripts\python.exe" seed.py --reset; Pop-Location }
Write-Host "Starting backend on :8020 (chain mode: $chainMode) ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\backend'; `$host.UI.RawUI.WindowTitle='ChainCert - API'; `$env:CHAIN_MODE='$chainMode'; .\.venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8020"
if (-not (Wait-Port 8020 60)) { Write-Host "Backend did not start - check the API window." -ForegroundColor Red; exit 1 }
Start-Sleep -Seconds 3
if (-not $Reseed) { Push-Location "$root\backend"; & ".\.venv\Scripts\python.exe" seed.py; Pop-Location }

# 4. Frontend
Write-Host "Starting frontend on :5180 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\frontend'; `$host.UI.RawUI.WindowTitle='ChainCert - Web'; npm run dev"
Wait-Port 5180 60 | Out-Null
Start-Process "http://localhost:5180"

Write-Host ""
Write-Host "ChainCert is running:" -ForegroundColor Green
Write-Host "  Web      http://localhost:5180"
Write-Host "  API docs http://localhost:8020/docs"
Write-Host "  Admin    admin@chaincert.local / admin123"
Write-Host "  Issuer   demo@institute.edu / demo123"
