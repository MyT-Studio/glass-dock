param([Parameter(Mandatory=$true)][long]$Hwnd, [string]$Mode = "acrylic", [string]$Tint = "0x99201A10")
Add-Type @'
using System;
using System.Runtime.InteropServices;
public static class WCA {
    [StructLayout(LayoutKind.Sequential)]
    public struct AccentPolicy { public int AccentState; public int AccentFlags; public int GradientColor; public int AnimationId; }
    [StructLayout(LayoutKind.Sequential)]
    public struct WData { public int Attribute; public IntPtr Ptr; public int SizeOfData; }
    [DllImport("user32.dll")]
    public static extern int SetWindowCompositionAttribute(IntPtr hwnd, ref WData data);
    public static int Apply(IntPtr hwnd, int state, int flags, int color) {
        AccentPolicy ap = new AccentPolicy();
        ap.AccentState = state; ap.AccentFlags = flags; ap.GradientColor = color; ap.AnimationId = 0;
        int size = Marshal.SizeOf(ap);
        IntPtr p = Marshal.AllocHGlobal(size);
        Marshal.StructureToPtr(ap, p, false);
        WData d = new WData(); d.Attribute = 19; d.Ptr = p; d.SizeOfData = size;
        int r = SetWindowCompositionAttribute(hwnd, ref d);
        Marshal.FreeHGlobal(p);
        return r;
    }
}
'@
$state = if ($Mode -eq "blur") { 3 } else { 4 }
$color = [int][uint32]$Tint
$res = [WCA]::Apply([IntPtr]$Hwnd, $state, 2, $color)
Write-Output ("applied state={0} color={1} ret={2}" -f $state, $Tint, $res)
