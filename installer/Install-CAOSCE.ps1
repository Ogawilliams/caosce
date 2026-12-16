param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
function Run-Step([string]$Program, [string[]]$Arguments) {
    & $Program @Arguments
    if ($LASTEXITCODE -ne 0) { throw "$Program failed. Setup stopped without deleting existing data." }
}
$node = (Get-Command node.exe -ErrorAction Stop).Source
$npm = (Get-Command npm.cmd -ErrorAction Stop).Source
$docker = (Get-Command docker.exe -ErrorAction Stop).Source
$major = [int]((& $node --version).TrimStart('v').Split('.')[0])
if ($major -lt 24) { throw 'Install Node.js 24 or newer first.' }
Run-Step $docker @('info','--format','{{.OSType}}')
if ($CheckOnly) { Write-Host 'Prerequisite checks passed. No installation or data changes were made.'; exit 0 }
if (Test-Path -LiteralPath (Join-Path $root '.env')) { throw 'Configuration already exists. Use Start CAOSCE, or ask for help resuming incomplete setup. Do not delete the database.' }
$existing = & $docker volume ls --filter 'label=com.docker.compose.project=caosce_install' --format '{{.Name}}'
if ($LASTEXITCODE -ne 0) { throw 'Could not check for an existing installation.' }
if ($existing) { throw 'An installed CAOSCE database already exists on this PC. Use its original installation folder; setup will not overwrite it.' }
Write-Host 'Windows practice installation. First setup requires internet, Node.js 24+ and running Docker Desktop with Linux containers.'
$originText = Read-Host 'Address every browser will use (Enter for http://localhost:3000)'
if ([string]::IsNullOrWhiteSpace($originText)) { $originText = 'http://localhost:3000' }
$origin = $null
if (-not [Uri]::TryCreate($originText,[UriKind]::Absolute,[ref]$origin) -or $origin.Scheme -ne 'http' -or $origin.Port -ne 3000 -or $origin.UserInfo -or $origin.Query -or $origin.Fragment -or $origin.AbsolutePath -ne '/') { throw 'Use an HTTP server address with port 3000 and no path, for example http://192.168.1.10:3000.' }
$adminName = Read-Host 'Choose the administrator username'
if ($adminName -notmatch '^[a-zA-Z0-9._-]{3,100}$') { throw 'Username must contain 3-100 letters, digits, dots, underscores or hyphens.' }
$securePassword = Read-Host 'Choose an administrator password (at least 14 characters)' -AsSecureString
$credential = New-Object System.Management.Automation.PSCredential($adminName,$securePassword)
$adminPassword = $credential.GetNetworkCredential().Password
if ($adminPassword.Length -lt 14) { throw 'Administrator password must contain at least 14 characters.' }
Run-Step $npm @('ci')
Run-Step $npm @('run','build')
$bytes = New-Object byte[] 32
$rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
$dbPassword = -join ($bytes | ForEach-Object { $_.ToString('x2') })
$config = @"
DATABASE_URL=postgres://caosce:${dbPassword}@127.0.0.1:55440/caosce
POSTGRES_PASSWORD=$dbPassword
POSTGRES_PORT=55440
COMPOSE_PROJECT_NAME=caosce_install
APP_ORIGIN=$($origin.GetLeftPart([UriPartial]::Authority))
PORT=3001
COOKIE_SECURE=false
BROWSER_PAIRING_REQUIRED=false
CANDIDATE_SESSION_LIMIT=25
CANDIDATE_ACCESS_HOURS=8
NODE_ENV=development
"@
[IO.File]::WriteAllText((Join-Path $root '.env'),$config,(New-Object Text.UTF8Encoding($false)))
Run-Step $docker @('compose','up','-d','--wait','db')
Run-Step $node @('--env-file=.env','--import','tsx','scripts/migrate.ts')
try {
    $env:ADMIN_USERNAME = $adminName
    $env:ADMIN_PASSWORD = $adminPassword
    Run-Step $node @('--env-file=.env','--import','tsx','scripts/create-admin.ts')
} finally {
    Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:ADMIN_USERNAME -ErrorAction SilentlyContinue
    $adminPassword = $null
    $credential = $null
}
Write-Host 'Installation complete. Use Start CAOSCE.cmd. Keep this folder and configuration private.'
Write-Host 'This is an HTTP practice installation. Live exams still require HTTPS and operational acceptance.'
