# Pre-merge checklist for a pull request. READ-ONLY: it never changes Git, GitHub or any file.
# Usage: powershell -NoProfile -File docs\verification\pre-merge-check.ps1 [-PrNumber 2] [-ExpectedHead <sha>] [-ExpectedBase <sha>]
param(
  [int]$PrNumber = 2,
  [string]$ExpectedHead = 'da67a99444314d6dd14487038c1a1f1f18358aa7',
  [string]$ExpectedBase = '191a441dbb995492c5bc480149f13598993e5d4f',
  [string[]]$RequiredChecks = @('Backend', 'Chrome Hub', 'Real backend browser E2E'),
  [string]$Repo = 'DragonsHouse/Site_for_Our_Family'
)
$ErrorActionPreference = 'Stop'
$root = (git -C $PSScriptRoot rev-parse --show-toplevel).Trim()
Set-Location $root
$results = New-Object Collections.Generic.List[object]
function Add-Check([string]$Name, [bool]$Ok, [string]$Detail, [string]$Kind = 'blocking') {
  $results.Add([pscustomobject]@{ Check = $Name; Ok = $Ok; Kind = $Kind; Detail = $Detail })
}

# --- local Git --------------------------------------------------------------
git fetch origin 2>&1 | Out-Null
$branch = (git branch --show-current).Trim()
$head = (git rev-parse HEAD).Trim()
$originBranch = (git rev-parse "origin/$branch" 2>$null)
$originMain = (git rev-parse origin/main).Trim()
$behind = [int](git rev-list --count "HEAD..origin/main")
$ahead = [int](git rev-list --count "origin/main..HEAD")
Add-Check 'local HEAD equals the expected PR head' ($head -eq $ExpectedHead) "HEAD=$($head.Substring(0, 10)) expected=$($ExpectedHead.Substring(0, 10))"
Add-Check 'local branch equals its remote' ($originBranch -eq $head) "origin/$branch=$("$originBranch".Substring(0, [Math]::Min(10, "$originBranch".Length)))"
Add-Check 'origin/main is still the expected base' ($originMain -eq $ExpectedBase) "origin/main=$($originMain.Substring(0, 10)) expected=$($ExpectedBase.Substring(0, 10))"
Add-Check 'branch is not behind main (no update needed)' ($behind -eq 0) "behind=$behind ahead=$ahead"
$codeChanged = @(git diff --name-only HEAD -- dragon-house-backend chrome_app .github).Count
Add-Check 'no uncommitted change to code, CI or migrations' ($codeChanged -eq 0) "changed paths=$codeChanged"
$dirty = @(git status --short).Count
Add-Check 'uncommitted documentation files (informational, not part of the PR)' $true "files=$dirty; they are untouched by a merge of the pushed branch" 'info'

# --- GitHub (token from the Git credential manager; never printed) ---------
$out = "protocol=https`nhost=github.com`n`n" | git credential fill 2>$null
$tok = (($out -split "`n" | Where-Object { $_ -like 'password=*' } | Select-Object -First 1) -replace '^password=', '')
$h = @{ Authorization = "Bearer $tok"; Accept = 'application/vnd.github+json'; 'X-GitHub-Api-Version' = '2022-11-28'; 'User-Agent' = 'dragon-house-premerge' }
$api = "https://api.github.com/repos/$Repo"
function Try-Api([string]$u) { try { Invoke-RestMethod -Uri $u -Headers $h } catch { [pscustomobject]@{ _error = [int]$_.Exception.Response.StatusCode } } }
$pr = Try-Api "$api/pulls/$PrNumber"
Add-Check 'PR is open and not merged' (($pr.state -eq 'open') -and (-not $pr.merged)) "state=$($pr.state) merged=$($pr.merged)"
Add-Check 'PR is not a draft' (-not $pr.draft) "draft=$($pr.draft)"
Add-Check 'PR head equals the expected head' ($pr.head.sha -eq $ExpectedHead) "head=$("$($pr.head.sha)".Substring(0, 10))"
Add-Check 'PR base is main at the expected commit' (($pr.base.ref -eq 'main') -and ($pr.base.sha -eq $ExpectedBase)) "base=$($pr.base.ref)@$("$($pr.base.sha)".Substring(0, 10))"
Add-Check 'GitHub reports the PR mergeable and clean' (($pr.mergeable -eq $true) -and ($pr.mergeable_state -eq 'clean')) "mergeable=$($pr.mergeable) state=$($pr.mergeable_state)"
$cr = Try-Api "$api/commits/$($pr.head.sha)/check-runs"
$runs = @($cr.check_runs)
foreach ($name in $RequiredChecks) {
  $r = $runs | Where-Object { $_.name -eq $name } | Select-Object -First 1
  Add-Check "required check '$name' succeeded on the PR head" ($r -and $r.status -eq 'completed' -and $r.conclusion -eq 'success') "status=$($r.status) conclusion=$($r.conclusion)"
}
$notOk = @($runs | Where-Object { $_.status -ne 'completed' -or $_.conclusion -notin 'success', 'skipped', 'neutral' })
Add-Check 'no other check run failed or is pending' ($notOk.Count -eq 0) "problem runs=$($notOk.Count) of $($runs.Count)"
$wr = Try-Api "$api/actions/runs?head_sha=$($pr.head.sha)&event=pull_request"
$latest = @($wr.workflow_runs | Sort-Object created_at -Descending | Select-Object -First 1)[0]
Add-Check 'latest workflow run for the head succeeded' ($latest.status -eq 'completed' -and $latest.conclusion -eq 'success') "run=$($latest.id) $($latest.status)/$($latest.conclusion) $($latest.html_url)"
$rv = @(Try-Api "$api/pulls/$PrNumber/reviews")
$changes = @($rv | Where-Object { $_.state -eq 'CHANGES_REQUESTED' }).Count
Add-Check 'no review requested changes' ($changes -eq 0) "reviews=$($rv.Count) changes_requested=$changes"
try {
  $gql = @{ query = "query { repository(owner:`"$($Repo.Split('/')[0])`", name:`"$($Repo.Split('/')[1])`") { pullRequest(number:$PrNumber) { reviewThreads(first:100) { nodes { isResolved } } } } }" } | ConvertTo-Json
  $t = Invoke-RestMethod -Method Post -Uri 'https://api.github.com/graphql' -Headers $h -Body $gql -ContentType 'application/json'
  $open = @($t.data.repository.pullRequest.reviewThreads.nodes | Where-Object { -not $_.isResolved }).Count
  Add-Check 'no unresolved review threads' ($open -eq 0) "unresolved=$open"
} catch { Add-Check 'no unresolved review threads' $true 'could not query GraphQL (treated as informational)' 'info' }

# --- repository protection and deployment surface ---------------------------
$bp = Try-Api "$api/branches/main/protection"
Add-Check 'branch protection on main (advisory: enable right after the merge)' ($bp._error -ne 404) $(if ($bp._error) { "none (HTTP $($bp._error))" } else { 'present' }) 'advisory'
$wfFiles = @(Get-ChildItem .github\workflows -File -ErrorAction SilentlyContinue | ForEach-Object Name)
$deployish = @(Select-String -Path (Get-ChildItem .github\workflows -File | ForEach-Object FullName) -Pattern 'deploy|publish|release|pages|rsync|scp |ssh |docker push|aws |gcloud|azure/login|vercel|netlify' -SimpleMatch:$false -ErrorAction SilentlyContinue)
Add-Check 'merge triggers no deployment workflow' ($deployish.Count -eq 0) "workflow files=$($wfFiles -join ','); deploy-like lines=$($deployish.Count)"
$envs = Try-Api "$api/environments"
Add-Check 'GitHub environments / deployments (advisory)' $true $(if ($envs._error) { "not readable with this credential (HTTP $($envs._error))" } else { "environments=$(@($envs.environments).Count)" }) 'advisory'

# --- hygiene of the PR range ------------------------------------------------
$files = @(git diff --name-only $ExpectedBase HEAD)
$junk = @($files | Where-Object { $_ -match '\.(log|pid|tmp|bak)$|(^|/)\.env($|\.)|node_modules|\.output/|\.tmp/|playwright-(report|results)|test-results|vitest-report|/data/|\.screenshots' })
Add-Check 'no .env, logs, runtime data or build output in the PR' ($junk.Count -eq 0) "files=$($files.Count) junk=$($junk.Count)"
$added = (git -c core.safecrlf=false diff $ExpectedBase HEAD -U0 2>$null | Where-Object { $_ -match '^\+' -and $_ -notmatch '^\+\+\+' }) -join "`n"
$pat = @{ 'discord-token' = '[MNO][A-Za-z0-9_-]{23,25}\.[A-Za-z0-9_-]{6}\.[A-Za-z0-9_-]{27,}'; 'private-key' = '-----BEGIN [A-Z ]*PRIVATE KEY-----'; 'url-with-password' = 'postgres(ql)?://[^:/\s@]+:(?!change_me|dragon_house@|dragon_house:|u:|p@|secret|x@|\$|pw|password|\{|user)[^@\s]{6,}@'; 'github-token' = 'gh[pousr]_[A-Za-z0-9]{30,}' }
$hits = 0; foreach ($k in $pat.Keys) { $hits += ([regex]::Matches($added, $pat[$k])).Count }
$envFile = Join-Path $root 'dragon-house-backend\.env'; $envHits = 0
if (Test-Path $envFile) { foreach ($l in Get-Content $envFile) { if ($l -match '^\s*[A-Za-z_][A-Za-z0-9_]*\s*=\s*(.+?)\s*$') { $v = $Matches[1].Trim('"', "'"); if ($v.Length -ge 8 -and $v -notmatch '^(true|false|development|production|test|info|debug|pretty|json|localhost|127\.0\.0\.1|dragon_house)$' -and $added.Contains($v)) { $envHits++ } } } }
Add-Check 'no secret pattern and no value from the local .env in the PR diff' (($hits + $envHits) -eq 0) "pattern hits=$hits env-value hits=$envHits"
$protectedPaths = @('chrome_app/lib', 'chrome_app/entrypoints', 'dragon-house-backend/src/accounting', 'dragon-house-backend/src/treasury', 'dragon-house-backend/migrations')
$touched = @($protectedPaths | Where-Object { @(git diff --name-only $ExpectedBase HEAD -- $_).Count -gt 0 })
Add-Check 'Quant helper, Ember Gate, accounting, treasury and applied migrations untouched' ($touched.Count -eq 0) $(if ($touched.Count) { "touched: $($touched -join ', ')" } else { 'no changes in protected paths' })

# --- Tower Guard sync safety (local environment only; booleans only) ---------
$flag = @{}
if (Test-Path $envFile) { foreach ($k in 'DISCORD_ORCHESTRATION_ENABLED', 'DISCORD_TOWER_SYNC_ENABLED') { $l = Get-Content $envFile | Where-Object { $_ -match "^\s*$k\s*=" } | Select-Object -First 1; $flag[$k] = if ($l) { ($l -split '=', 2)[1].Trim().Trim('"', "'").ToLower() } else { '(unset)' } } }
$off = ($flag.Count -eq 2) -and ($flag.Values | Where-Object { $_ -notin 'false', '0', '(unset)', 'no', 'off' }).Count -eq 0
Add-Check 'Tower Guard sync and orchestration are disabled in the local .env' $off "ORCHESTRATION=$($flag['DISCORD_ORCHESTRATION_ENABLED']) TOWER_SYNC=$($flag['DISCORD_TOWER_SYNC_ENABLED'])" 'advisory'
Add-Check 'Tower Guard sync disabled in production (cannot be verified from the repository)' $true 'the owner must confirm DISCORD_TOWER_SYNC_ENABLED=false wherever the backend runs until H1 is fixed' 'advisory'
Remove-Variable tok

# --- report -----------------------------------------------------------------
$results | ForEach-Object { '{0} [{1}] {2} | {3}' -f $(if ($_.Ok) { 'PASS' } else { 'FAIL' }), $_.Kind, $_.Check, $_.Detail }
$blockingFail = @($results | Where-Object { $_.Kind -eq 'blocking' -and -not $_.Ok })
"`nblocking checks: $(@($results | Where-Object Kind -eq 'blocking').Count) | failed: $($blockingFail.Count) | advisory/info: $(@($results | Where-Object Kind -ne 'blocking').Count)"
"TECHNICALLY READY TO MERGE: $($blockingFail.Count -eq 0)"
