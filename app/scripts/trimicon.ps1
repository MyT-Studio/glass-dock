param(
  [string]$Path = '',
  [string]$Dir = '',
  [int]$Size = 128,
  [int]$Box = 108,
  [int]$Thr = 24
)

Add-Type -AssemblyName System.Drawing

function Normalize-One([string]$file) {
  $bmp = $null; $ms = $null; $out = $null
  try {
    $bytes = [System.IO.File]::ReadAllBytes($file)
    $ms = New-Object System.IO.MemoryStream(,$bytes)
    $bmp = New-Object System.Drawing.Bitmap($ms)
    $w = $bmp.Width; $h = $bmp.Height
    if ($w -le 0 -or $h -le 0) { return "SKIP $file" }
    $rect = New-Object System.Drawing.Rectangle(0, 0, $w, $h)
    $data = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $stride = $data.Stride
    $len = $stride * $h
    $buf = New-Object byte[] $len
    [System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $buf, 0, $len)
    $bmp.UnlockBits($data)
    $minX = $w; $minY = $h; $maxX = -1; $maxY = -1
    for ($y = 0; $y -lt $h; $y++) {
      $row = $y * $stride
      for ($x = 0; $x -lt $w; $x++) {
        if ($buf[$row + $x * 4 + 3] -gt $Thr) {
          if ($x -lt $minX) { $minX = $x }
          if ($x -gt $maxX) { $maxX = $x }
          if ($y -lt $minY) { $minY = $y }
          if ($y -gt $maxY) { $maxY = $y }
        }
      }
    }
    if ($maxX -lt 0) { return "SKIP $file" }
    $bw = $maxX - $minX + 1
    $bh = $maxY - $minY + 1
    $scale = [Math]::Min($Box / $bw, $Box / $bh)
    $dw = [int][Math]::Round($bw * $scale)
    $dh = [int][Math]::Round($bh * $scale)
    if ($dw -lt 1) { $dw = 1 }
    if ($dh -lt 1) { $dh = 1 }
    $out = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($out)
    $g.Clear([System.Drawing.Color]::Transparent)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
    $dx = [int](($Size - $dw) / 2)
    $dy = [int](($Size - $dh) / 2)
    $dst = New-Object System.Drawing.Rectangle($dx, $dy, $dw, $dh)
    $src = New-Object System.Drawing.Rectangle($minX, $minY, $bw, $bh)
    $g.DrawImage($bmp, $dst, $src, [System.Drawing.GraphicsUnit]::Pixel)
    $g.Dispose()
    $bmp.Dispose(); $bmp = $null
    $ms.Dispose(); $ms = $null
    $tmp = $file + '.tmp.png'
    $out.Save($tmp, [System.Drawing.Imaging.ImageFormat]::Png)
    $out.Dispose(); $out = $null
    [System.IO.File]::Copy($tmp, $file, $true)
    Remove-Item -LiteralPath $tmp -Force -ErrorAction SilentlyContinue
    return "OK $bw x $bh -> $dw x $dh"
  }
  catch {
    if ($out) { try { $out.Dispose() } catch {} }
    if ($bmp) { try { $bmp.Dispose() } catch {} }
    if ($ms) { try { $ms.Dispose() } catch {} }
    return "FAIL $($_.Exception.Message)"
  }
}

if ($Path) {
  Write-Output (Normalize-One $Path)
  exit 0
}

if ($Dir) {
  $ok = 0; $fail = 0
  Get-ChildItem -LiteralPath $Dir -Filter *.png -File | ForEach-Object {
    $r = Normalize-One $_.FullName
    if ($r -like 'FAIL*') { $fail++ } elseif ($r -like 'OK*') { $ok++ }
  }
  Write-Output "DONE ok=$ok fail=$fail"
  exit 0
}

Write-Output 'FAIL no path'
exit 2
