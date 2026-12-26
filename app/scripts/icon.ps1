param([Parameter(Mandatory=$true)][string]$Source, [Parameter(Mandatory=$true)][string]$OutPng)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

$code = @'
using System;
using System.Drawing;
using System.Runtime.InteropServices;

public static class IconGrab {
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct SHFILEINFO {
        public IntPtr hIcon;
        public int iIcon;
        public uint dwAttributes;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string szDisplayName;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 80)] public string szTypeName;
    }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    static extern IntPtr SHGetFileInfo(string pszPath, uint dwFileAttributes, out SHFILEINFO psfi, uint cbFileInfo, uint uFlags);

    [ComImport, Guid("46EB5926-582E-4017-9FDF-E8998DAA0950"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IImageList {
        [PreserveSig] int Add(IntPtr hbmImage, IntPtr hbmMask, out int pi);
        [PreserveSig] int ReplaceIcon(int i, IntPtr hicon, out int pi);
        [PreserveSig] int SetOverlayImage(int iImage, int iOverlay);
        [PreserveSig] int Replace(int i, IntPtr hbmImage, IntPtr hbmMask);
        [PreserveSig] int AddMasked(IntPtr hbmImage, int crMask, out int pi);
        [PreserveSig] int Draw(IntPtr pimldp);
        [PreserveSig] int Remove(int i);
        [PreserveSig] int GetIcon(int i, int flags, out IntPtr picon);
    }
    [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
    static extern int SHGetImageList(int iImageList, ref Guid riid, out IImageList ppv);

    const uint SHGFI_SYSICONINDEX = 0x4000;
    const uint SHGFI_LINKOVERLAY = 0x8000;
    const uint FILE_ATTRIBUTE_NORMAL = 0x80;
    const int SHIL_EXTRALARGE = 2;
    const int SHIL_JUMBO = 4;

    public static Bitmap Grab(string path, int size) {
        Bitmap best = null;
        try { best = GrabEx(path, size >= 96 ? SHIL_JUMBO : SHIL_EXTRALARGE, size); } catch {}
        if (best == null) {
            try { best = GrabEx(path, SHIL_EXTRALARGE, size); } catch {}
        }
        if (best == null) {
            try {
                var ico = Icon.ExtractAssociatedIcon(path);
                if (ico != null) { best = ico.ToBitmap(); }
            } catch {}
        }
        if (best == null) return null;
        if (best.Width != size || best.Height != size) {
            var resized = new Bitmap(size, size);
            using (var g = Graphics.FromImage(resized)) {
                g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.HighQuality;
                g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
                g.DrawImage(best, 0, 0, size, size);
            }
            return resized;
        }
        return best;
    }

    static Bitmap GrabEx(string path, int shil, int size) {
        SHFILEINFO shfi;
        uint flags = SHGFI_SYSICONINDEX;
        IntPtr r = SHGetFileInfo(path, FILE_ATTRIBUTE_NORMAL, out shfi, (uint)Marshal.SizeOf(typeof(SHFILEINFO)), flags);
        if (r == IntPtr.Zero) return null;
        Guid iid = new Guid("46EB5926-582E-4017-9FDF-E8998DAA0950");
        IImageList il;
        int hr = SHGetImageList(shil, ref iid, out il);
        if (hr != 0 || il == null) return null;
        IntPtr hIcon;
        il.GetIcon(shfi.iIcon, 1 /* ILD_TRANSPARENT */, out hIcon);
        if (hIcon == IntPtr.Zero) return null;
        using (var ico = Icon.FromHandle(hIcon)) {
            var bmp = new Bitmap(size, size);
            using (var g = Graphics.FromImage(bmp)) {
                g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                g.DrawIcon(ico, new Rectangle(0, 0, size, size));
            }
            DestroyIcon(hIcon);
            return bmp;
        }
    }
    [DllImport("user32.dll")] static extern bool DestroyIcon(IntPtr hIcon);
}
'@

Add-Type -TypeDefinition $code -ReferencedAssemblies System.Drawing

$bmp = [IconGrab]::Grab($Source, 96)
if ($null -eq $bmp) { Write-Output "FAIL"; exit 1 }
$bmp.Save($OutPng, [System.Drawing.Imaging.ImageFormat]::Png)
$bmp.Dispose()
Write-Output "OK"
