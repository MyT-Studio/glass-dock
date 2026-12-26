param([int]$X, [int]$Y, [int]$N = 8, [int]$Ms = 300)
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class Cur2 {
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
    public struct POINT { public int X, Y; }
}
'@
[Cur2]::SetCursorPos($X, $Y) | Out-Null
$out = @()
for ($i = 0; $i -lt $N; $i++) {
  Start-Sleep -Milliseconds $Ms
  $p = New-Object Cur2+POINT
  [Cur2]::GetCursorPos([ref]$p) | Out-Null
  $out += ("{0},{1}" -f $p.X, $p.Y)
}
Write-Output ($out -join "  ")
