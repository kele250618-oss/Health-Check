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
# 高德/模型密钥不写入仓库：按 application.yml 约定读取环境变量。
# 从已有终端/IDE 启动时这些变量通常会随进程继承；若从长时间运行的宿主进程启动而拿不到
# Windows 用户级/机器级变量，这里补读，避免误判为未配置。
foreach ($keyName in @('GAODE_API_KEY', 'AMAP_WEB_KEY', 'MODEL_API_KEY', 'DEEPSEEK_API_KEY', 'MODEL_FALLBACK_1_API_KEY', 'ZAI_API_KEY')) {
    if (-not [Environment]::GetEnvironmentVariable($keyName)) {
        $systemValue = [Environment]::GetEnvironmentVariable($keyName, "Machine")
        if (-not $systemValue) {
            $systemValue = [Environment]::GetEnvironmentVariable($keyName, "User")
        }
        if ($systemValue) {
            [Environment]::SetEnvironmentVariable($keyName, $systemValue, "Process")
        }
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
