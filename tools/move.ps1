param([int]$X, [int]$Y)
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class Cur {
    [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
    [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
    [DllImport("user32.dll")] public static extern int GetSystemMetrics(int n);
    public struct POINT { public int X, Y; }
}
'@
[Cur]::SetCursorPos($X, $Y) | Out-Null
$p = New-Object Cur+POINT
[Cur]::GetCursorPos([ref]$p) | Out-Null
Write-Output ("now {0},{1} screen {2}x{3}" -f $p.X, $p.Y, [Cur]::GetSystemMetrics(0), [Cur]::GetSystemMetrics(1))
