Add-Type -AssemblyName System.Drawing

$root = Split-Path $PSScriptRoot -Parent
$iconDir = Join-Path $root "static\icons"
$storeDir = Join-Path $root "store"
New-Item -ItemType Directory -Force $iconDir, $storeDir | Out-Null

$green = [System.Drawing.Color]::FromArgb(255, 34, 197, 94)
$greenLight = [System.Drawing.Color]::FromArgb(255, 74, 222, 128)
$ink = [System.Drawing.Color]::FromArgb(255, 32, 33, 36)

function Draw-Mic($g, [float]$cx, [float]$cy, [float]$s, $color) {
  $brush = New-Object System.Drawing.SolidBrush $color
  $pen = New-Object System.Drawing.Pen $color, ([Math]::Max(1.2, $s * 0.09))
  $pen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $pen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $w = $s * 0.30; $h = $s * 0.50
  $capsule = New-Object System.Drawing.Drawing2D.GraphicsPath
  $x = $cx - $w / 2; $y = $cy - $s * 0.45
  $capsule.AddArc($x, $y, $w, $w, 180, 180)
  $capsule.AddArc($x, $y + $h - $w, $w, $w, 0, 180)
  $capsule.CloseFigure()
  $g.FillPath($brush, $capsule)
  $r = $s * 0.30
  $g.DrawArc($pen, $cx - $r, $cy - $s * 0.18 - $r + $s * 0.08, 2 * $r, 2 * $r, 0, 180)
  $g.DrawLine($pen, $cx, $cy + $s * 0.20, $cx, $cy + $s * 0.36)
  $g.DrawLine($pen, $cx - $s * 0.14, $cy + $s * 0.36, $cx + $s * 0.14, $cy + $s * 0.36)
}

function New-Canvas([int]$w, [int]$h) {
  $bmp = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  return @($bmp, $g)
}

function Draw-Badge($g, [float]$x, [float]$y, [float]$d) {
  $rect = New-Object System.Drawing.RectangleF $x, $y, $d, $d
  $fill = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, $greenLight, $green, 90
  $g.FillEllipse($fill, $rect)
  Draw-Mic $g ($x + $d / 2) ($y + $d / 2) ($d * 0.62) ([System.Drawing.Color]::White)
}

foreach ($size in 16, 32, 48, 128) {
  $bmp, $g = New-Canvas $size $size
  $pad = if ($size -eq 128) { 16 } elseif ($size -ge 48) { 3 } else { 1 }
  Draw-Badge $g $pad $pad ($size - 2 * $pad)
  $bmp.Save((Join-Path $iconDir "icon$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}

$bmp, $g = New-Canvas 440 280
$g.Clear($ink)
Draw-Badge $g 34 70 140
$title = New-Object System.Drawing.Font "Segoe UI Semibold", 34
$body = New-Object System.Drawing.Font "Segoe UI", 15
$g.DrawString("SayEase", $title, [System.Drawing.Brushes]::White, 196, 82)
$g.DrawString("Tap, speak, tap.`nYour words land in`nany text box.", $body, (New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 189, 193, 198))), 200, 136)
$bmp.Save((Join-Path $storeDir "promo-small-440x280.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$g.Dispose(); $bmp.Dispose()

Get-ChildItem $iconDir, $storeDir -Filter *.png | ForEach-Object { $_.FullName }
