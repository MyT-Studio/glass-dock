param(
  [Parameter(Mandatory = $true)][string]$Aumid,
  [Parameter(Mandatory = $true)][string]$OutPng,
  [int]$Size = 96
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$code = @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class AppsIcon {
    [StructLayout(LayoutKind.Sequential)]
    struct SIZE { public int cx; public int cy; }

    [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IShellItemImageFactory {
        void GetImage(SIZE size, int flags, out IntPtr phbm);
    }

    [DllImport("shell32.dll", CharSet = CharSet.Unicode, PreserveSig = false)]
    static extern void SHCreateItemFromParsingName(string pszPath, IntPtr pbc, ref Guid riid,
        [MarshalAs(UnmanagedType.Interface)] out IShellItemImageFactory ppv);

    [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr hObject);

    // 32bpp premultiplied HBITMAP -> ARGB bitmap (keeps transparency via AlphaBlend)
    static Bitmap ToBitmap(IntPtr hbm) {
        BITMAP bm;
        GetObject(hbm, Marshal.SizeOf(typeof(BITMAP)), out bm);
        int w = bm.bmWidth, h = bm.bmHeight;
        var bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb);
        IntPtr hdcSrc = CreateCompatibleDC(IntPtr.Zero);
        IntPtr old = SelectObject(hdcSrc, hbm);
        using (var g = Graphics.FromImage(bmp)) {
            IntPtr hdcDst = g.GetHdc();
            var bf = new BLENDFUNCTION { BlendOp = 0, BlendFlags = 0, SourceConstantAlpha = 255, AlphaFormat = 1 };
            AlphaBlend(hdcDst, 0, 0, w, h, hdcSrc, 0, 0, w, h, bf);
            g.ReleaseHdc(hdcDst);
        }
        SelectObject(hdcSrc, old);
        DeleteDC(hdcSrc);
        return bmp;
    }

    [StructLayout(LayoutKind.Sequential, Pack = 1)]
    struct BLENDFUNCTION { public byte BlendOp; public byte BlendFlags; public byte SourceConstantAlpha; public byte AlphaFormat; }

    [DllImport("msimg32.dll")] static extern bool AlphaBlend(IntPtr hdcDest, int xDest, int yDest, int wDest, int hDest,
        IntPtr hdcSrc, int xSrc, int ySrc, int wSrc, int hSrc, BLENDFUNCTION bf);

    public static bool Grab(string appId, int size, string outPng) {
        string[] forms = new string[] {
            "shell:AppsFolder\\" + appId,
            "::{4234D49B-0245-4DF3-B780-3893943456E1}\\" + appId
        };
        foreach (string name in forms) {
            try {
                Guid iid = new Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b");
                IShellItemImageFactory f = null;
                SHCreateItemFromParsingName(name, IntPtr.Zero, ref iid, out f);
                if (f == null) continue;
                IntPtr hbm = IntPtr.Zero;
                f.GetImage(new SIZE { cx = size, cy = size }, 0, out hbm);
                if (hbm == IntPtr.Zero) continue;
                using (var bmp = ToBitmap(hbm)) {
                    var scaled = new Bitmap(size, size, PixelFormat.Format32bppArgb);
                    using (var g = Graphics.FromImage(scaled)) {
                        g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic;
                        g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.HighQuality;
                        g.PixelOffsetMode = System.Drawing.Drawing2D.PixelOffsetMode.HighQuality;
                        g.DrawImage(bmp, 0, 0, size, size);
                    }
                    scaled.Save(outPng, ImageFormat.Png);
                    scaled.Dispose();
                }
                DeleteObject(hbm);
                return true;
            } catch { }
        }
        return false;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct BITMAP { public int bmType; public int bmWidth; public int bmHeight; public int bmWidthBytes; public ushort bmPlanes; public ushort bmBitsPixel; public IntPtr bmBits; }

    [StructLayout(LayoutKind.Sequential)]
    struct BITMAPINFOHEADER {
        public int biSize; public int biWidth; public int biHeight; public ushort biPlanes; public ushort biBitCount;
        public int biCompression; public int biSizeImage; public int biXPelsPerMeter; public int biYPelsPerMeter;
        public int biClrUsed; public int biClrImportant;
    }

    [DllImport("gdi32.dll")] static extern int GetObject(IntPtr h, int c, out BITMAP pv);
    [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr hdc);
    [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr hdc, IntPtr obj);
    [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr hdc);
    [DllImport("gdi32.dll")] static extern bool BitBlt(IntPtr d, int x, int y, int w, int h, IntPtr s, int sx, int sy, int rop);
    [DllImport("gdi32.dll")] static extern int GetDIBits(IntPtr hdc, IntPtr hbm, uint start, uint lines, byte[] bits, ref BITMAPINFOHEADER bi, uint usage);
}
'@

Add-Type -TypeDefinition $code -ReferencedAssemblies System.Drawing
if ([AppsIcon]::Grab($Aumid, $Size, $OutPng)) { Write-Output 'OK'; exit 0 }
Write-Output 'FAIL'
exit 1
