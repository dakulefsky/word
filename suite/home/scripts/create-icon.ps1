Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$buildDir = Join-Path $root "build"
New-Item -ItemType Directory -Force -Path $buildDir | Out-Null

function New-RoundedPath([float]$x, [float]$y, [float]$width, [float]$height, [float]$radius) {
    $path = [System.Drawing.Drawing2D.GraphicsPath]::new()
    $diameter = [Math]::Max(1.0, $radius * 2)
    $path.AddArc($x, $y, $diameter, $diameter, 180, 90)
    $path.AddArc($x + $width - $diameter, $y, $diameter, $diameter, 270, 90)
    $path.AddArc($x + $width - $diameter, $y + $height - $diameter, $diameter, $diameter, 0, 90)
    $path.AddArc($x, $y + $height - $diameter, $diameter, $diameter, 90, 90)
    $path.CloseFigure()
    return $path
}

$frames = @()
$sizes = @(16, 20, 24, 32, 40, 48, 64, 128, 256)

foreach ($size in $sizes) {
    $bitmap = [System.Drawing.Bitmap]::new($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $graphics.Clear([System.Drawing.Color]::Transparent)

    $scale = [double]$size / 256.0
    $navy = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(255, 23, 47, 80))
    $gold = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(255, 231, 211, 166))
    $paper = [System.Drawing.SolidBrush]::new([System.Drawing.Color]::FromArgb(255, 250, 249, 245))
    $outline = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(255, 211, 222, 233), [Math]::Max(1.0, 4.0 * $scale))
    $detail = [System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(255, 112, 139, 164), [Math]::Max(1.0, 2.4 * $scale))

    $background = New-RoundedPath (8 * $scale) (8 * $scale) (240 * $scale) (240 * $scale) (48 * $scale)
    $graphics.FillPath($navy, $background)

    $leftPage = [System.Drawing.PointF[]]@(
        [System.Drawing.PointF]::new(61 * $scale, 75 * $scale),
        [System.Drawing.PointF]::new(119 * $scale, 88 * $scale),
        [System.Drawing.PointF]::new(119 * $scale, 190 * $scale),
        [System.Drawing.PointF]::new(61 * $scale, 177 * $scale)
    )
    $rightPage = [System.Drawing.PointF[]]@(
        [System.Drawing.PointF]::new(137 * $scale, 88 * $scale),
        [System.Drawing.PointF]::new(195 * $scale, 75 * $scale),
        [System.Drawing.PointF]::new(195 * $scale, 177 * $scale),
        [System.Drawing.PointF]::new(137 * $scale, 190 * $scale)
    )

    $graphics.FillPolygon($paper, $leftPage)
    $graphics.FillPolygon($paper, $rightPage)
    $graphics.DrawPolygon($outline, $leftPage)
    $graphics.DrawPolygon($outline, $rightPage)
    $graphics.DrawLine($outline, [single]($size * 0.5), [single]($size * 0.34), [single]($size * 0.5), [single]($size * 0.76))
    $graphics.DrawLine($detail, [single]($size * 0.29), [single]($size * 0.46), [single]($size * 0.43), [single]($size * 0.49))
    $graphics.DrawLine($detail, [single]($size * 0.29), [single]($size * 0.53), [single]($size * 0.43), [single]($size * 0.56))
    $graphics.DrawLine($detail, [single]($size * 0.57), [single]($size * 0.49), [single]($size * 0.71), [single]($size * 0.46))
    $graphics.DrawLine($detail, [single]($size * 0.57), [single]($size * 0.56), [single]($size * 0.71), [single]($size * 0.53))
    $graphics.FillRectangle($gold, [single]($size * 0.485), [single]($size * 0.33), [single]($size * 0.03), [single]($size * 0.46))

    $stream = [System.IO.MemoryStream]::new()
    $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
    $frames += ,@{ Size = $size; Bytes = $stream.ToArray() }

    $stream.Dispose()
    $background.Dispose()
    $navy.Dispose()
    $gold.Dispose()
    $paper.Dispose()
    $outline.Dispose()
    $detail.Dispose()
    $graphics.Dispose()
    $bitmap.Dispose()
}

$iconStream = [System.IO.MemoryStream]::new()
$writer = [System.IO.BinaryWriter]::new($iconStream)
$writer.Write([UInt16]0)
$writer.Write([UInt16]1)
$writer.Write([UInt16]$frames.Count)
$offset = 6 + (16 * $frames.Count)

foreach ($frame in $frames) {
    $dimension = if ($frame.Size -eq 256) { [byte]0 } else { [byte]$frame.Size }
    $writer.Write($dimension)
    $writer.Write($dimension)
    $writer.Write([byte]0)
    $writer.Write([byte]0)
    $writer.Write([UInt16]1)
    $writer.Write([UInt16]32)
    $writer.Write([UInt32]$frame.Bytes.Length)
    $writer.Write([UInt32]$offset)
    $offset += $frame.Bytes.Length
}
foreach ($frame in $frames) {
    $writer.Write($frame.Bytes)
}

$iconPath = Join-Path $buildDir "icon.ico"
[System.IO.File]::WriteAllBytes($iconPath, $iconStream.ToArray())
$writer.Dispose()
$iconStream.Dispose()

if ((Get-Item $iconPath).Length -lt 10000) {
    throw "Generated Suite Home icon is unexpectedly small."
}
Write-Host "Generated multi-resolution Suite Home icon: $iconPath"
