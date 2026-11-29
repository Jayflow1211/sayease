# Unpack chrome/release/sayease-<version>.zip for loading in chrome://extensions.
# Default: D:\workspace\indie\expo-go\sayease-<version> (same path as full-test.md step 2).

param(
  [string]$DestRoot = "D:\workspace\indie\expo-go"
)

$ErrorActionPreference = "Stop"
$chrome = Split-Path $PSScriptRoot -Parent
$manifestPath = Join-Path $chrome "static\manifest.json"
if (-not (Test-Path $manifestPath)) {
  throw "Missing $manifestPath"
}
$version = (Get-Content $manifestPath -Raw | ConvertFrom-Json).version
$zip = Join-Path $chrome "release\sayease-$version.zip"
if (-not (Test-Path $zip)) {
  throw "Missing $zip. Run: npm run package"
}
$dest = Join-Path $DestRoot "sayease-$version"
New-Item -ItemType Directory -Path $dest -Force | Out-Null
Expand-Archive -Path $zip -DestinationPath $dest -Force
Write-Host $dest
Write-Host "Reload this folder at chrome://extensions (not chrome/dist)."