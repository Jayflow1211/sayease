$ErrorActionPreference = "Stop"

$DesktopDir = Split-Path -Parent $PSScriptRoot
Push-Location $DesktopDir
try {
  $env:GOROOT = ""
  $env:Path = (Join-Path $DesktopDir "bin") + ";" + [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
  $env:CGO_ENABLED = "1"

  Write-Host "=== SayEase Desktop Smoke & Regression Suite ===" -ForegroundColor Cyan

  $packages = @(
    "./core/...",
    "./ui/...",
    "./infra/audio/...",
    "./infra/auth/...",
    "./infra/holdkey/...",
    "./infra/injector/...",
    "./infra/asr/sherpa/...",
    "./infra/updater/..."
  )

  go test -p 1 -v -count=1 @packages
  if ($LASTEXITCODE -ne 0) {
    throw "Smoke tests FAILED (exit code $LASTEXITCODE)"
  }

  # Verify embedded assets & required runtime DLLs exist before packaging
  $requiredFiles = @(
    "bin\onnxruntime.dll",
    "bin\sherpa-onnx-c-api.dll",
    "bin\sherpa-onnx-cxx-api.dll",
    "configs\languages.json",
    "configs\models.json",
    "configs\profiles.json",
    "assets\sayease.ico",
    "app_windows.syso"
  )
  foreach ($rel in $requiredFiles) {
    $full = Join-Path $DesktopDir $rel
    if (-not (Test-Path $full)) {
      throw "Missing required asset: $rel"
    }
  }

  Write-Host "=== ALL SMOKE CHECKS PASSED ===" -ForegroundColor Green
} finally {
  Pop-Location
}
