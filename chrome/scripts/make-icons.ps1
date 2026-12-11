Add-Type -AssemblyName System.Drawing

$root = Split-Path $PSScriptRoot -Parent
$iconDir = Join-Path $root "static\icons"
$storeDir = Join-Path $root "store"
New-Item -ItemType Directory -Force $iconDir, $storeDir | Out-Null

$bgTop = [System.Drawing.Color]::FromArgb(255, 15, 23, 42)     # #0F172A
$bgBot = [System.Drawing.Color]::FromArgb(255, 19, 40, 45)     # #13282D
$mint  = [System.Drawing.Color]::FromArgb(255, 94, 234, 212)   # #5EEAD4
$teal  = [System.Drawing.Color]::FromArgb(255, 20, 156, 154)   # #149C9A
$tealHi = [System.Drawing.Color]::FromArgb(255, 45, 212, 191)  # #2DD4BF
$ink   = [System.Drawing.Color]::FromArgb(255, 11, 15, 20)     # #0B0F14

function New-Canvas([int]$w, [int]$h) {
  $bmp = New-Object System.Drawing.Bitmap $w, $h, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  return @($bmp, $g)
}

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

function Draw-WaveformMark($g, [float]$x, [float]$y, [float]$size, [bool]$brightInner) {
  $scale = $size / 24.0
  $inner = if ($brightInner) { $tealHi } else { $teal }
  $bars = @(
    @{ bx = 4.2;  by = 9.0; bw = 2.6; bh = 6.0;  col = $mint  },
    @{ bx = 8.7;  by = 5.0; bw = 2.6; bh = 14.0; col = $inner },
    @{ bx = 13.2; by = 3.0; bw = 2.6; bh = 18.0; col = $inner },
    @{ bx = 17.7; by = 7.0; bw = 2.6; bh = 10.0; col = $mint  }
  )
  foreach ($b in $bars) {
    $rx = $x + $b.bx * $scale
    $ry = $y + $b.by * $scale
    $rw = [Math]::Max(1.4, $b.bw * $scale)
    $rh = [Math]::Max($rw, $b.bh * $scale)
    $path = New-RoundedRectPath $rx $ry $rw $rh ($rw / 2.0)
    $brush = New-Object System.Drawing.SolidBrush $b.col
    $g.FillPath($brush, $path)
    $brush.Dispose()
    $path.Dispose()
  }
}

function Draw-AppIcon($g, [float]$x, [float]$y, [float]$d) {
  $rect = New-Object System.Drawing.RectangleF $x, $y, $d, $d
  $fill = New-Object System.Drawing.Drawing2D.LinearGradientBrush $rect, $bgTop, $bgBot, 90
  $path = New-RoundedRectPath $x $y $d $d ($d * 0.24)
  $g.FillPath($fill, $path)
  $fill.Dispose()
  $path.Dispose()
  $pad = $d * 0.14
  Draw-WaveformMark $g ($x + $pad) ($y + $pad) ($d - 2 * $pad) $false
}

foreach ($size in 16, 32, 48, 128) {
  $bmp, $g = New-Canvas $size $size
  $pad = if ($size -eq 128) { 10 } elseif ($size -ge 48) { 2 } else { 0.5 }
  Draw-AppIcon $g $pad $pad ($size - 2 * $pad)
  $bmp.Save((Join-Path $iconDir "icon$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose()
}

# Chrome Web Store small promo tile (440x280) with unified logo + SayEase lockup
$bmp, $g = New-Canvas 440 280
$g.Clear($ink)
Draw-WaveformMark $g 62 68 58 $true
$title = New-Object System.Drawing.Font "Segoe UI", 36, ([System.Drawing.FontStyle]::Bold)
$body  = New-Object System.Drawing.Font "Segoe UI", 14.5
$mintBrush = New-Object System.Drawing.SolidBrush $mint
$mutedBrush = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 148, 163, 184))
$g.DrawString("SayEase", $title, $mintBrush, 130, 68)
$g.DrawString("Press Right Alt to speak anywhere.`n1-click AI polish & custom dictionary.", $body, $mutedBrush, 68, 150)
$bmp.Save((Join-Path $storeDir "promo-small-440x280.png"), [System.Drawing.Imaging.ImageFormat]::Png)
$mintBrush.Dispose(); $mutedBrush.Dispose(); $title.Dispose(); $body.Dispose()
$g.Dispose(); $bmp.Dispose()

Get-ChildItem $iconDir, $storeDir -Filter *.png | ForEach-Object { $_.FullName }
