# Real-backend Playwright E2E against the ISOLATED PostgreSQL and an ISOLATED extension build.
# Never touches chrome_app\.output, the user's Playwright reports, Chrome profile, or any real database/Discord.
param(
  [string]$Root = $(if ($env:DH_E2E_ROOT) { $env:DH_E2E_ROOT } else { Join-Path $env:TEMP 'dh-pg16-e2e' }),
  [string]$Repo = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path,
  [string]$Project = ''
)
$ErrorActionPreference = 'Stop'
$backendDir = Join-Path $Repo 'dragon-house-backend'
$frontendDir = Join-Path $Repo 'chrome_app'
$ext = Join-Path $Root 'ext\chrome-mv3'
if (-not (Test-Path (Join-Path $ext 'dashboard.html'))) { throw "isolated extension build not found: $ext" }
if ($ext -like "*\chrome_app\.output*") { throw 'refusing to serve the default .output build' }

# 1) Ambient credentials never reach any child process.
Get-ChildItem Env: | Where-Object { $_.Name -match '^(DISCORD_|DATABASE_URL$|DRAGON_HOUSE_TEST_DATABASE_URL$|PG|E2E_)' } | ForEach-Object { Remove-Item "Env:$($_.Name)" }
$safe = @{}; Get-Content (Join-Path $Root 'safe.env') | Where-Object { $_ -match '^[A-Z0-9_]+=' } | ForEach-Object { $k,$v = $_ -split '=',2; $safe[$k]=$v }
$u = [Uri]$safe['DATABASE_URL']
if ($u.Host -ne '127.0.0.1' -or $u.Port -ne 57183 -or $u.AbsolutePath.TrimStart('/') -ne 'dragon_house_e2e') { throw 'safe.env does not point at the isolated cluster' }

# 2) Isolated PostgreSQL must be running (this script never starts or stops it).
& (Join-Path $Root 'pg\pgsql\bin\pg_isready.exe') -h 127.0.0.1 -p 57183 | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'isolated PostgreSQL is not running on 127.0.0.1:57183' }
foreach ($p in 58246, 4176) { if (Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue) { throw "port $p is already in use" } }

# 3) Explicit test connection for the destructive reset (passed explicitly, never read from .env).
$env:E2E_DATABASE_URL = $safe['DATABASE_URL']
$env:E2E_EXPECTED_DATA_DIR = $safe['E2E_EXPECTED_DATA_DIR']
$env:PLAYWRIGHT_EXTENSION_DIR = $ext
$env:PLAYWRIGHT_BACKEND_URL = 'http://127.0.0.1:58246'
$env:PLAYWRIGHT_JSON_OUTPUT_NAME = Join-Path $Root 'playwright-results.json'
$env:PLAYWRIGHT_HTML_REPORT = Join-Path $Root 'playwright-report'

# 4) Start the backend detached (parent = WMI), with the safe dotenv file.
$backendCmd = "cmd.exe /c `"powershell -NoProfile -File `"$PSScriptRoot\run-safe.ps1`" -WorkDir `"$backendDir`" node --import tsx src/server.ts > `"$Root\backend.out.log`" 2> `"$Root\backend.err.log`"`""
$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = $backendCmd; CurrentDirectory = $backendDir }
$wrapperPid = $r.ProcessId
"backend wrapper pid: $wrapperPid"
try {
  $live = $false
  foreach ($i in 1..90) { try { if ((Invoke-WebRequest -Uri 'http://127.0.0.1:58246/api/health/live' -UseBasicParsing -TimeoutSec 2).StatusCode -eq 200) { $live = $true; break } } catch {}; Start-Sleep -Seconds 1 }
  if (-not $live) { throw 'backend did not become live' }
  "backend live on 127.0.0.1:58246"

  # 5) Real Playwright run (global setup resets/seeds the isolated DB through the guarded scripts).
  Set-Location $frontendDir
  $args2 = @('playwright','test','--config','playwright.real-backend.config.ts','--reporter=list,json','--output',(Join-Path $Root 'playwright-output'))
  if ($Project) { $args2 += @('--project',$Project) }
  & npx @args2
  "playwright exit: $LASTEXITCODE"
  $script:code = $LASTEXITCODE
} finally {
  # 6) Stop only the processes started here.
  & taskkill.exe /PID $wrapperPid /T /F | Out-Null
  Start-Sleep -Seconds 2
  "backend port 58246 closed: $(-not (Get-NetTCPConnection -State Listen -LocalPort 58246 -ErrorAction SilentlyContinue))"
  "static port 4176 closed: $(-not (Get-NetTCPConnection -State Listen -LocalPort 4176 -ErrorAction SilentlyContinue))"
}
exit $script:code
