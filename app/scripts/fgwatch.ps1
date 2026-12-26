# Watches the foreground window and prints 1 (fullscreen app) or 0 on every change.
Add-Type @'
using System;
using System.Text;
using System.Runtime.InteropServices;

public static class FgWatch {
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] public struct MONITORINFO { public int cbSize; public RECT rcMonitor; public RECT rcWork; public uint dwFlags; }

    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT r);
    [DllImport("user32.dll")] public static extern IntPtr MonitorFromWindow(IntPtr hWnd, uint flags);
    [DllImport("user32.dll")] public static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO mi);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder sb, int max);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);

    static readonly string[] Ignored = { "Progman", "WorkerW", "Shell_TrayWnd", "Shell_SecondaryTrayWnd", "Windows.UI.Core.CoreWindow", "MultitaskingViewFrame", "ForegroundStaging" };

    public static bool IsFullscreen(IntPtr hWnd) {
        if (hWnd == IntPtr.Zero || !IsWindowVisible(hWnd)) return false;
        var sb = new StringBuilder(256);
        GetClassName(hWnd, sb, sb.Capacity);
        string cls = sb.ToString();
        foreach (var ig in Ignored) if (cls == ig) return false;
        RECT r;
        if (!GetWindowRect(hWnd, out r)) return false;
        IntPtr mon = MonitorFromWindow(hWnd, 2);
        var mi = new MONITORINFO(); mi.cbSize = Marshal.SizeOf(typeof(MONITORINFO));
        if (!GetMonitorInfo(mon, ref mi)) return false;
        var m = mi.rcMonitor;
        // must cover the monitor (allow 1px rounding)
        return r.Left <= m.Left + 1 && r.Top <= m.Top + 1 && r.Right >= m.Right - 1 && r.Bottom >= m.Bottom - 1;
    }

    public static bool Current() {
        return IsFullscreen(GetForegroundWindow());
    }
}
'@

$last = ""
while ($true) {
    try {
        $v = if ([FgWatch]::Current()) { "1" } else { "0" }
    } catch { $v = "0" }
    if ($v -ne $last) {
        [Console]::Out.WriteLine($v)
        [Console]::Out.Flush()
        $last = $v
    }
    Start-Sleep -Milliseconds 400
}
