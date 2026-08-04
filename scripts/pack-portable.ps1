# Build portable ZIP: release exe + music + live_streams + rights docs
# Usage (from repo root):
#   powershell -ExecutionPolicy Bypass -File scripts\pack-portable.ps1
# Optional:
#   -SkipBuild   use existing release exe
#   -OutDir      default: dist

param(
  [switch]$SkipBuild,
  [string]$OutDir = "dist"
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $Root "package.json"))) {
  $Root = (Get-Location).Path
}

Set-Location $Root
Write-Host "Repo root: $Root"

$cargoToml = Join-Path $Root "src-tauri\Cargo.toml"
$verLine = Select-String -Path $cargoToml -Pattern '^version\s*=\s*"([^"]+)"' | Select-Object -First 1
$Version = if ($verLine) { $verLine.Matches.Groups[1].Value } else { "1.0.0" }
$Name = "TruckMediaHub-$Version-win64"
$Stage = Join-Path $Root (Join-Path $OutDir $Name)
$ZipPath = Join-Path $Root (Join-Path $OutDir "$Name.zip")
$ExeSrc = Join-Path $Root "src-tauri\target\release\truck-media-hub.exe"

if (-not $SkipBuild) {
  Write-Host "Building release..."
  Push-Location (Join-Path $Root "src-tauri")
  try {
    cargo build --release
    if ($LASTEXITCODE -ne 0) { throw "cargo build --release failed ($LASTEXITCODE)" }
  } finally {
    Pop-Location
  }
}

if (-not (Test-Path $ExeSrc)) {
  throw "Release exe not found: $ExeSrc  (run without -SkipBuild or build first)"
}

if (Test-Path $Stage) { Remove-Item $Stage -Recurse -Force }
New-Item -ItemType Directory -Path $Stage -Force | Out-Null

Copy-Item $ExeSrc (Join-Path $Stage "truck-media-hub.exe")

# Music library (demo)
$musicSrc = Join-Path $Root "music"
if (-not (Test-Path $musicSrc)) { throw "music/ folder missing" }
Copy-Item $musicSrc (Join-Path $Stage "music") -Recurse -Force

# live_streams.sii next to exe (default config path)
$sii = $null
foreach ($c in @(
    (Join-Path $Root "music\live_streams.sii"),
    (Join-Path $Root "refer\live_streams.sii"),
    (Join-Path $Root "live_streams.sii")
  )) {
  if (Test-Path $c) {
    $sii = $c
    break
  }
}
if ($null -ne $sii) {
  Copy-Item $sii (Join-Path $Stage "live_streams.sii") -Force
  Write-Host "Radio: $sii"
} else {
  Write-Warning "live_streams.sii not found - Radio needs a file from Settings"
}

# Docs
foreach ($f in @("LICENSE", "MUSIC_RIGHTS.md", "README.md")) {
  $p = Join-Path $Root $f
  if (Test-Path $p) { Copy-Item $p $Stage -Force }
}

# Locales (also embedded in Tauri frontendDist; copy for external override next to exe)
$localesSrc = Join-Path $Root "src\locales"
if (Test-Path $localesSrc) {
  Copy-Item $localesSrc (Join-Path $Stage "locales") -Recurse -Force
}

# Short RU readme for end users
$portableReadme = Join-Path $Root "pack\README.portable.txt"
$readmeDest = Join-Path $Stage "README.txt"
if (Test-Path $portableReadme) {
  $body = [System.IO.File]::ReadAllText($portableReadme)
  $header = "Truck Media Hub $Version - portable`r`n`r`n"
  [System.IO.File]::WriteAllText($readmeDest, $header + $body, [System.Text.UTF8Encoding]::new($false))
} else {
  [System.IO.File]::WriteAllText(
    $readmeDest,
    "Truck Media Hub $Version - portable. See MUSIC_RIGHTS.md and README.md.",
    [System.Text.UTF8Encoding]::new($false)
  )
}

# Zip
New-Item -ItemType Directory -Path (Join-Path $Root $OutDir) -Force | Out-Null
if (Test-Path $ZipPath) { Remove-Item $ZipPath -Force }
Write-Host "Zipping -> $ZipPath"
Compress-Archive -Path $Stage -DestinationPath $ZipPath -Force

$zipItem = Get-Item $ZipPath
$exeItem = Get-Item (Join-Path $Stage "truck-media-hub.exe")
Write-Host ""
Write-Host "OK portable package:"
Write-Host "  Folder: $Stage"
Write-Host ("  Zip:    $ZipPath  ({0:N2} MB)" -f ($zipItem.Length / 1MB))
Write-Host ("  Exe mtime: {0}" -f $exeItem.LastWriteTime)
