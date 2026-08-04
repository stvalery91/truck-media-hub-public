# Sync a public-safe tree to remote "public" (does not modify private main files permanently).
# Usage (from repo root, clean working tree recommended):
#   powershell -ExecutionPolicy Bypass -File scripts\sync-public.ps1
#
# Removes internal/dev docs and research assets, then force-pushes branch public-clean → public/main.
# Does NOT touch GitHub Release ZIP assets.

param(
  [switch]$DryRun,
  [string]$PublicRemote = "public",
  [string]$PublicBranch = "main"
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

$remove = @(
  "WORK_CONTEXT.md",
  "TruckMediaSystem_ProjectBrief.md",
  "TruckMediaSystem_UnifiedBrief.md",
  "docs/PLAN_POST_1.0.md",
  "docs/STATUS_v1.0.md",
  "docs/STATUS_v1.0.1.md",
  "docs/MINI_DISPLAY_BRANCH.md",
  "docs/MINI_DISPLAY_DESIGN.md",
  "docs/MICRO_DISPLAY.md",
  "refer",
  "scripts/_patch_settings_html.py",
  "scripts/patch_help_i18n.py",
  ".vscode"
)

Write-Host "Creating branch public-clean from HEAD..."
git branch -D public-clean 2>$null | Out-Null
git checkout -b public-clean
if ($LASTEXITCODE -ne 0) { throw "checkout -b public-clean failed" }

foreach ($p in $remove) {
  if (Test-Path $p) {
    Write-Host "Remove $p"
    git rm -rf --ignore-unmatch -- $p 2>$null | Out-Null
  }
}

# Also drop tracked paths that may remain
git rm -rf --ignore-unmatch -- `
  WORK_CONTEXT.md `
  TruckMediaSystem_ProjectBrief.md `
  TruckMediaSystem_UnifiedBrief.md `
  docs/PLAN_POST_1.0.md `
  docs/STATUS_v1.0.md `
  docs/STATUS_v1.0.1.md `
  docs/MINI_DISPLAY_BRANCH.md `
  docs/MINI_DISPLAY_DESIGN.md `
  docs/MICRO_DISPLAY.md `
  refer `
  scripts/_patch_settings_html.py `
  scripts/patch_help_i18n.py `
  .vscode 2>$null | Out-Null

git status -sb
if ($DryRun) {
  Write-Host "DryRun: aborting without commit/push"
  git checkout main
  git branch -D public-clean 2>$null | Out-Null
  exit 0
}

git commit -m "chore(public): strip internal docs and research assets"
if ($LASTEXITCODE -ne 0) { throw "commit failed (nothing to strip?)" }
Write-Host "Pushing to ${PublicRemote}/${PublicBranch}..."
git push -f $PublicRemote "HEAD:${PublicBranch}"
if ($LASTEXITCODE -ne 0) { throw "push public failed" }
git checkout main
git branch -D public-clean 2>$null | Out-Null
Write-Host "Done. Private main restored; public remote updated."
