param([Parameter(Mandatory=$true)][string]$WorkDir,[Parameter(ValueFromRemainingArguments=$true)][string[]]$Cmd)
$root = if ($env:DH_E2E_ROOT) { $env:DH_E2E_ROOT } else { Join-Path $env:TEMP 'dh-pg16-e2e' }
# 1) Remove any inherited credentials/config that could point at real systems.
Get-ChildItem Env: | Where-Object { $_.Name -match '^(DISCORD_|DATABASE_URL$|DRAGON_HOUSE_TEST_DATABASE_URL$|PG|E2E_)' } | ForEach-Object { Remove-Item "Env:$($_.Name)" }
# 2) dotenv must read ONLY the safe file, never the repo .env.
$env:DOTENV_CONFIG_PATH = "$root\safe.env"
$safe = @{}; Get-Content "$root\safe.env" | Where-Object { $_ -match '^[A-Z0-9_]+=' } | ForEach-Object { $k,$v = $_ -split '=',2; $safe[$k]=$v }
$env:DRAGON_HOUSE_TEST_DATABASE_URL = $safe['DATABASE_URL']
# Explicit test connection for destructive E2E commands (the guard refuses to derive it from any .env).
$env:E2E_DATABASE_URL = $safe['DATABASE_URL']
if ($safe['E2E_EXPECTED_DATA_DIR']) { $env:E2E_EXPECTED_DATA_DIR = $safe['E2E_EXPECTED_DATA_DIR'] }
# 3) Hard guard: target must be loopback + port 57183 + db dragon_house_e2e.
$u = [Uri]$safe['DATABASE_URL']
if ($u.Host -ne '127.0.0.1' -or $u.Port -ne 57183 -or $u.AbsolutePath.TrimStart('/') -ne 'dragon_house_e2e') { throw 'safe.env does not point at the isolated cluster' }
Set-Location $WorkDir
& $Cmd[0] $Cmd[1..($Cmd.Length-1)]
exit $LASTEXITCODE

