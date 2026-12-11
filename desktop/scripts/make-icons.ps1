$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$DesktopDir = Split-Path -Parent $PSScriptRoot
$AssetsDir = Join-Path $DesktopDir "assets"
New-Item -ItemType Directory -Force -Path $AssetsDir | Out-Null

$bgTop = [System.Drawing.Color]::FromArgb(255, 15, 23, 42)     # #0F172A
$bgBot = [System.Drawing.Color]::FromArgb(255, 19, 40, 45)     # #13282D
$mint  = [System.Drawing.Color]::FromArgb(255, 94, 234, 212)   # #5EEAD4
$teal  = [System.Drawing.Color]::FromArgb(255, 20, 156, 154)   # #149C9A

function New-RoundedRectPath([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
  $d = [Math]::Min($r * 2, [Math]::Min($w, $h))
  $p = New-Object System.Drawing.Drawing2D.GraphicsPath
  $p.AddArc($x, $y, $d, $d, 180, 90)
  $p.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
  $p.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
  $p.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
  $p.CloseFigure()
  return $p
}

function Render-IconPng([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap $size, $size, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

  $pad = if ($size -ge 64) { $size * 0.06 } else { 0.5 }
  $d = $size - 2 * $pad
  $rect = New-Object System.Drawing.RectangleF $pad, $pad, $d, $d
  $fill = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, $bgTop, $bgBot, 90
  $bgPath = New-RoundedRectPath $pad $pad $d $d ($d * 0.24)
  $g.FillPath($fill, $bgPath)
  $fill.Dispose()
  $bgPath.Dispose()

  $innerPad = $d * 0.14
  $x0 = $pad + $innerPad
  $y0 = $pad + $innerPad
  $scale = ($d - 2 * $innerPad) / 24.0
  $bars = @(
    @{ bx = 4.2;  by = 9.0; bw = 2.6; bh = 6.0;  col = $mint },
    @{ bx = 8.7;  by = 5.0; bw = 2.6; bh = 14.0; col = $teal },
    @{ bx = 13.2; by = 3.0; bw = 2.6; bh = 18.0; col = $teal },
    @{ bx = 17.7; by = 7.0; bw = 2.6; bh = 10.0; col = $mint }
  )
  foreach ($b in $bars) {
    $rx = $x0 + $b.bx * $scale
    $ry = $y0 + $b.by * $scale
    $rw = [Math]::Max(1.4, $b.bw * $scale)
    $rh = [Math]::Max($rw, $b.bh * $scale)
    $path = New-RoundedRectPath $rx $ry $rw $rh ($rw / 2.0)
    $brush = New-Object System.Drawing.SolidBrush $b.col
    $g.FillPath($brush, $path)
    $brush.Dispose()
    $path.Dispose()
  }

  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $bytes = $ms.ToArray()
  $ms.Dispose(); $g.Dispose(); $bmp.Dispose()
  return $bytes
}

# Build multi-resolution Windows ICO (PNG-encoded entries supported on Vista/7/10/11)
$sizes = @(16, 24, 32, 48, 64, 128, 256)
$entries = @()
foreach ($s in $sizes) {
  $entries += ,@($s, (Render-IconPng $s))
}

$icoPath = Join-Path $AssetsDir "sayease.ico"
$fs = [System.IO.File]::Open($icoPath, [System.IO.FileMode]::Create)
$bw = New-Object System.IO.BinaryWriter($fs)
# ICONDIR header
$bw.Write([UInt16]0)
$bw.Write([UInt16]1)
$bw.Write([UInt16]$entries.Count)

$offset = 6 + 16 * $entries.Count
foreach ($e in $entries) {
  $s = [int]$e[0]
  $data = [byte[]]$e[1]
  $dim = if ($s -ge 256) { [byte]0 } else { [byte]$s }
  $bw.Write($dim)               # width
  $bw.Write($dim)               # height
  $bw.Write([byte]0)            # color count
  $bw.Write([byte]0)            # reserved
  $bw.Write([UInt16]1)          # planes
  $bw.Write([UInt16]32)         # bpp
  $bw.Write([UInt32]$data.Length)
  $bw.Write([UInt32]$offset)
  $offset += $data.Length
}
foreach ($e in $entries) {
  $bw.Write([byte[]]$e[1])
}
$bw.Close()
$fs.Close()
Write-Host "Generated ICO: $icoPath"

# Write resource script and compile Windows .syso so Go embeds the app icon into SayEase.exe
$rcPath = Join-Path $AssetsDir "app.rc"
Set-Content -Path $rcPath -Value '1 ICON "sayease.ico"' -Encoding Ascii

$env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
$windres = Get-Command windres -ErrorAction SilentlyContinue
if (-not $windres) {
  throw "windres.exe not found on PATH; cannot build app_windows.syso"
}
$sysoPath = Join-Path $DesktopDir "app_windows.syso"
& $windres.Source -i $rcPath -O coff -o $sysoPath --target=pe-x86-64
if ($LASTEXITCODE -ne 0) { throw "windres failed ($LASTEXITCODE)" }
Write-Host "Generated SYSO: $sysoPath"
