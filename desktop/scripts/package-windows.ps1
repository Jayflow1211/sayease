param(
  [switch]$SkipTests
)

$ErrorActionPreference = "Stop"

$Version = "0.1.0"
$DesktopDir = Split-Path -Parent $PSScriptRoot
Push-Location $DesktopDir
try {
  $env:GOROOT = ""
  $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
  $env:CGO_ENABLED = "1"

  # Ensure Windows .ico & .syso app icon resources are up to date
  if (-not (Test-Path (Join-Path $DesktopDir "app_windows.syso")) -or -not (Test-Path (Join-Path $DesktopDir "assets\sayease.ico"))) {
    & (Join-Path $PSScriptRoot "make-icons.ps1")
  }

  # Run full UI + functional smoke test gate before packaging
  if (-not $SkipTests) {
    & (Join-Path $PSScriptRoot "smoke-test.ps1")
  }

  $OutDir = Join-Path $DesktopDir "release\SayEase-windows-amd64"
  $ZipPath = Join-Path $DesktopDir "release\SayEase-$Version-windows-amd64.zip"
  $SetupPath = Join-Path $DesktopDir "release\SayEase-Setup-$Version.exe"
  Remove-Item -Recurse -Force $OutDir -ErrorAction SilentlyContinue
  Remove-Item -Force $ZipPath, $SetupPath -ErrorAction SilentlyContinue
  New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

  # Build GUI binary (no console window)
  go build -ldflags "-H=windowsgui -s -w" -o (Join-Path $OutDir "SayEase.exe") .

  # Copy sherpa-onnx & onnxruntime DLLs
  $BinDir = Join-Path $DesktopDir "bin"
  $Dlls = @("onnxruntime.dll", "sherpa-onnx-c-api.dll", "sherpa-onnx-cxx-api.dll")
  foreach ($dll in $Dlls) {
    $src = Join-Path $BinDir $dll
    if (-not (Test-Path $src)) {
      throw "Missing required DLL: $src"
    }
    Copy-Item $src (Join-Path $OutDir $dll) -Force
  }

  Compress-Archive -Path "$OutDir\*" -DestinationPath $ZipPath -Force
  $zipMb = [Math]::Round((Get-Item $ZipPath).Length / 1MB, 2)
  Write-Host "Packaged ZIP: $ZipPath ($zipMb MB)"

  $makensis = @(
    "C:\Program Files (x86)\NSIS\makensis.exe",
    "C:\Program Files\NSIS\makensis.exe"
  ) | Where-Object { Test-Path $_ } | Select-Object -First 1

  if ($makensis) {
    & $makensis (Join-Path $PSScriptRoot "installer.nsi")
    if ($LASTEXITCODE -ne 0) { throw "NSIS build failed ($LASTEXITCODE)" }
    $exeMb = [Math]::Round((Get-Item $SetupPath).Length / 1MB, 2)
    $sha = (Get-FileHash -Algorithm SHA256 $SetupPath).Hash.ToLower()
    Write-Host "Packaged Installer: $SetupPath ($exeMb MB) sha256=$sha"
  }
} finally {
  Pop-Location
}
