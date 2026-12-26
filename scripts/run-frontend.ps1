# Starts the Vue 3 + Vite dev server (http://127.0.0.1:5173) with /api proxied to VITE_PROXY_TARGET.
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\run-frontend.ps1
$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
Push-Location (Join-Path $projectRoot "frontend")
try {
    if (-not (Test-Path "node_modules")) {
        Write-Host "[run-frontend] Installing dependencies with npm ci ..."
        npm ci
        if ($LASTEXITCODE -ne 0) { throw "npm ci failed" }
    }
    Write-Host "[run-frontend] Starting Vite dev server at http://127.0.0.1:5173 ..."
    npm run dev
} finally {
    Pop-Location
}
