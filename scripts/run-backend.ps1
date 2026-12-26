# Builds and runs the Spring Boot backend using environment variables from the project .env file.
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\run-backend.ps1
$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $projectRoot ".env"
if (-not (Test-Path $envFile)) {
    throw "Missing .env. Copy .env.example to .env and fill DB_* / MODEL_* values first."
}
Get-Content $envFile -Encoding UTF8 | ForEach-Object {
    $line = $_.Trim()
    if ($line -eq "" -or $line.StartsWith("#") -or -not $line.Contains("=")) { return }
    $idx = $line.IndexOf("=")
    $key = $line.Substring(0, $idx).Trim()
    $value = $line.Substring($idx + 1).Trim()
    if (-not [Environment]::GetEnvironmentVariable($key)) {
        [Environment]::SetEnvironmentVariable($key, $value, "Process")
    }
}
# 高德 Key 按 application.yml 约定优先读取 AMAP_WEB_KEY，未配置时回退 GAODE_API_KEY。
# 从已有终端/IDE 启动时 GAODE_API_KEY 会随进程继承；若当前终端未继承到系统级变量（例如在
# 长时间运行的宿主进程中启动），这里补读 Windows 用户级/机器级环境变量，避免误判为未配置。
if (-not [Environment]::GetEnvironmentVariable("GAODE_API_KEY")) {
    $systemGaodeKey = [Environment]::GetEnvironmentVariable("GAODE_API_KEY", "Machine")
    if (-not $systemGaodeKey) {
        $systemGaodeKey = [Environment]::GetEnvironmentVariable("GAODE_API_KEY", "User")
    }
    if ($systemGaodeKey) {
        [Environment]::SetEnvironmentVariable("GAODE_API_KEY", $systemGaodeKey, "Process")
    }
}
Push-Location (Join-Path $projectRoot "backend")
try {
    Write-Host "[run-backend] Building backend (skip tests; use mvnw verify for full checks)..."
    & .\mvnw.cmd -q -DskipTests package
    if ($LASTEXITCODE -ne 0) { throw "Maven build failed" }
    $jar = Join-Path $projectRoot "backend\target\health-check-backend-1.0.0.jar"
    Write-Host "[run-backend] Starting http://127.0.0.1:$($env:SERVER_PORT)/ ..."
    & java -jar $jar
} finally {
    Pop-Location
}
