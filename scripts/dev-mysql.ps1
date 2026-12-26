# Starts a project-isolated MySQL 8 instance for local development/demo (default port 3307).
# It does NOT touch any existing MySQL service on port 3306 and never drops databases.
# Usage:  powershell -ExecutionPolicy Bypass -File scripts\dev-mysql.ps1
param(
    [int]$Port = 3307,
    [string]$MysqlHome = $env:MYSQL_HOME,
    [string]$AppUser = "health_app",
    [string]$AppPassword = "HealthCheck@2026!"
)

$ErrorActionPreference = "Stop"
$projectRoot = Split-Path -Parent $PSScriptRoot
$runtimeDir = Join-Path $projectRoot ".runtime\mysql"
$dataDir = Join-Path $runtimeDir "data"
$logDir = Join-Path $runtimeDir "logs"

if (-not $MysqlHome) {
    $candidates = @("D:\MySQL\MySQL Server 8.0", "C:\Program Files\MySQL\MySQL Server 8.0", "C:\Program Files\MySQL\MySQL Server 8.4")
    $MysqlHome = $candidates | Where-Object { Test-Path (Join-Path $_ "bin\mysqld.exe") } | Select-Object -First 1
}
if (-not $MysqlHome -or -not (Test-Path (Join-Path $MysqlHome "bin\mysqld.exe"))) {
    throw "MySQL 8 not found. Set MYSQL_HOME to your MySQL Server 8.0 installation directory."
}
$mysqld = Join-Path $MysqlHome "bin\mysqld.exe"
$mysql = Join-Path $MysqlHome "bin\mysql.exe"

New-Item -ItemType Directory -Force -Path $runtimeDir, $logDir | Out-Null

if (-not (Test-Path (Join-Path $dataDir "mysql"))) {
    Write-Host "[dev-mysql] Initializing isolated data directory: $dataDir"
    New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
    & $mysqld --initialize-insecure "--datadir=$dataDir" "--basedir=$MysqlHome" --console
    if ($LASTEXITCODE -ne 0) { throw "mysqld --initialize-insecure failed with exit code $LASTEXITCODE" }
} else {
    Write-Host "[dev-mysql] Reusing existing isolated data directory: $dataDir"
}

function Test-PortOpen([int]$p) {
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $async = $client.BeginConnect("127.0.0.1", $p, $null, $null)
        $ok = $async.AsyncWaitHandle.WaitOne(500)
        if ($ok -and $client.Connected) { $client.Close(); return $true }
        $client.Close()
        return $false
    } catch { return $false }
}

if (-not (Test-PortOpen $Port)) {
    Write-Host "[dev-mysql] Starting isolated mysqld on 127.0.0.1:$Port ..."
    $argLine = "--datadir=`"$dataDir`" --basedir=`"$MysqlHome`" --port=$Port --bind-address=127.0.0.1 --mysqlx=0 --character-set-server=utf8mb4 --collation-server=utf8mb4_0900_ai_ci"
    Start-Process -FilePath $mysqld -ArgumentList $argLine -WindowStyle Hidden | Out-Null
    $ready = $false
    for ($i = 0; $i -lt 40; $i++) {
        Start-Sleep -Milliseconds 500
        if (Test-PortOpen $Port) { $ready = $true; break }
    }
    if (-not $ready) { throw "mysqld did not become ready on port $Port. Check whether the port is occupied." }
} else {
    Write-Host "[dev-mysql] Port $Port is already listening; assuming the isolated instance is running."
}

$sql = @"
CREATE DATABASE IF NOT EXISTS health_check CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE DATABASE IF NOT EXISTS health_check_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
CREATE USER IF NOT EXISTS '$AppUser'@'127.0.0.1' IDENTIFIED BY '$AppPassword';
CREATE USER IF NOT EXISTS '$AppUser'@'localhost' IDENTIFIED BY '$AppPassword';
ALTER USER '$AppUser'@'127.0.0.1' IDENTIFIED BY '$AppPassword';
ALTER USER '$AppUser'@'localhost' IDENTIFIED BY '$AppPassword';
GRANT ALL PRIVILEGES ON health_check.* TO '$AppUser'@'127.0.0.1';
GRANT ALL PRIVILEGES ON health_check_test.* TO '$AppUser'@'127.0.0.1';
GRANT ALL PRIVILEGES ON health_check.* TO '$AppUser'@'localhost';
GRANT ALL PRIVILEGES ON health_check_test.* TO '$AppUser'@'localhost';
FLUSH PRIVILEGES;
"@
$sql | & $mysql "--user=root" "--host=127.0.0.1" "--port=$Port" "--protocol=TCP" "--default-character-set=utf8mb4"
if ($LASTEXITCODE -ne 0) { throw "Failed to initialize databases/users on port $Port" }
Write-Host "[dev-mysql] Ready. Databases: health_check, health_check_test. Port: $Port. App user: $AppUser"
Write-Host "[dev-mysql] Make sure .env DB_URL uses port $Port and DB_PASSWORD matches the app user password."
