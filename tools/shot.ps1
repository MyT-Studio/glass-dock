param([Parameter(Mandatory=$true)][string]$Out, [string]$X = "", [string]$Y = "", [string]$W = "", [string]$H = "")
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class Dpi {
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] public static extern bool SetProcessDpiAwarenessContext(IntPtr v);
}
'@
try { [Dpi]::SetProcessDpiAwarenessContext([IntPtr]-4) | Out-Null } catch {}
try { [Dpi]::SetProcessDPIAware() | Out-Null } catch {}

$vs = [System.Windows.Forms.SystemInformation]::VirtualScreen
$rx = if ($X -ne "") { [int]$X } else { $vs.Left }
$ry = if ($Y -ne "") { [int]$Y } else { $vs.Top }
$rw = if ($W -ne "") { [int]$W } else { $vs.Width }
$rh = if ($H -ne "") { [int]$H } else { $vs.Height }

$bmp = New-Object System.Drawing.Bitmap $rw, $rh
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($rx, $ry, 0, 0, (New-Object System.Drawing.Size $rw, $rh))
$g.Dispose()
$bmp.Save($Out, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Output "OK ${rw}x${rh}"
