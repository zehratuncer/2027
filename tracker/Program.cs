using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using Accessibility;

namespace WindowTracker;

internal static class Program
{
    private const int GWL_STYLE = -16;
    private const int GWL_EXSTYLE = -20;

    private const uint WS_CHILD = 0x40000000;
    private const uint WS_VISIBLE = 0x10000000;
    private const uint WS_POPUP = 0x80000000;
    private const uint WS_CAPTION = 0x00C00000;
    private const uint WS_THICKFRAME = 0x00040000;
    private const uint WS_BORDER = 0x00800000;
    private const uint WS_DLGFRAME = 0x00400000;
    private const uint WS_SYSMENU = 0x00080000;
    private const uint WS_NONCLIENT_MASK = WS_CAPTION | WS_THICKFRAME | WS_BORDER | WS_DLGFRAME | WS_SYSMENU;

    private const uint SWP_NOSIZE = 0x0001;
    private const uint SWP_NOMOVE = 0x0002;
    private const uint SWP_NOZORDER = 0x0004;
    private const uint SWP_NOACTIVATE = 0x0010;
    private const uint SWP_FRAMECHANGED = 0x0020;

    private const int DWMWA_NCRENDERING_POLICY = 2;
    private const int DWMNCRP_DISABLED = 1;
    private const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
    private const int DWMWA_BORDER_COLOR = 34;
    private const int DWMWCP_DONOTROUND = 1;
    private const uint DWMWA_COLOR_NONE = 0xFFFFFFFEu;

    private const uint WS_EX_TOPMOST = 0x00000008;
    private const uint WS_EX_TOOLWINDOW = 0x00000080;
    private const uint WS_EX_TRANSPARENT = 0x00000020;
    private const uint WS_EX_LAYERED = 0x00080000;

    private const uint GW_HWNDPREV = 3;
    private const uint GA_ROOT = 2;
    private static readonly IntPtr HWND_NOTOPMOST = new(-2);

    private const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
    private const int DWMWA_CLOAKED = 14;

    private const uint MONITOR_DEFAULTTOPRIMARY = 1;
    private const uint LWA_ALPHA = 0x00000002;
    private const uint OBJID_CLIENT = 0xFFFFFFFCu;
    private const int VK_LBUTTON = 0x01;
    private const int VK_RBUTTON = 0x02;

    private static readonly Guid IID_IAccessible = new("618736E0-3C3D-11CF-810C-00AA00389B71");
    private static readonly IntPtr DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = new(-4);

    private static readonly HashSet<string> IgnoredClasses = new(StringComparer.OrdinalIgnoreCase)
    {
        "Progman",
        "WorkerW",
        "Shell_TrayWnd",
        "Shell_SecondaryTrayWnd",
        "NotifyIconOverflowWindow",
        "DV2ControlHost",
        "TopLevelWindowForOverflowXamlIsland",
        "Xaml_WindowedPopupClass",
        "MultitaskingViewFrame",
        "ForegroundStaging",
        "Windows.UI.Core.CoreWindow",
        "EdgeUiInputTopWndClass",
        "EdgeUiInputWndClass",
        "TaskListThumbnailWnd",
        "tooltips_class32"
    };

    private delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    private struct RECT
    {
        public int Left;
        public int Top;
        public int Right;
        public int Bottom;

        public int Width => Right - Left;
        public int Height => Bottom - Top;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct POINT
    {
        public int X;
        public int Y;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct MONITORINFO
    {
        public int cbSize;
        public RECT rcMonitor;
        public RECT rcWork;
        public uint dwFlags;
    }

    [DllImport("user32.dll")]
    private static extern bool SetProcessDpiAwarenessContext(IntPtr value);

    [DllImport("user32.dll")]
    private static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindow(string? lpClassName, string? lpWindowName);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern IntPtr FindWindowEx(IntPtr hWndParent, IntPtr hWndChildAfter, string? lpszClass, string? lpszWindow);

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool IsZoomed(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll")]
    private static extern bool GetCursorPos(out POINT lpPoint);

    [DllImport("user32.dll")]
    private static extern short GetAsyncKeyState(int vKey);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")]
    private static extern int GetWindowLong(IntPtr hWnd, int nIndex);

    [DllImport("user32.dll", EntryPoint = "SetWindowLongW")]
    private static extern int SetWindowLong(IntPtr hWnd, int nIndex, int dwNewLong);

    [DllImport("user32.dll")]
    private static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

    [DllImport("user32.dll")]
    private static extern IntPtr GetWindow(IntPtr hWnd, uint uCmd);

    [DllImport("user32.dll")]
    private static extern IntPtr WindowFromPoint(POINT point);

    [DllImport("user32.dll")]
    private static extern IntPtr GetAncestor(IntPtr hwnd, uint gaFlags);

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int dwAttribute, ref int pvAttribute, int cbAttribute);

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr hwnd, int dwAttribute, ref uint pvAttribute, int cbAttribute);

    [DllImport("user32.dll")]
    private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);

    [DllImport("user32.dll")]
    private static extern int GetWindowTextLength(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern IntPtr MonitorFromPoint(POINT pt, uint dwFlags);

    [DllImport("user32.dll")]
    private static extern bool GetMonitorInfo(IntPtr hMonitor, ref MONITORINFO lpmi);

    [DllImport("user32.dll")]
    private static extern bool GetLayeredWindowAttributes(IntPtr hwnd, out uint pcrKey, out byte pbAlpha, out uint pdwFlags);

    [DllImport("dwmapi.dll")]
    private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

    [DllImport("dwmapi.dll")]
    private static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

    [DllImport("oleacc.dll")]
    private static extern int AccessibleObjectFromWindow(
        IntPtr hwnd,
        uint dwId,
        ref Guid riid,
        [MarshalAs(UnmanagedType.Interface)] out object ppvObject);

    private sealed record CachedIcon(
        string Id,
        string Name,
        int X,
        int Y,
        int W,
        int H,
        int RawX,
        int RawY,
        int RawW,
        int RawH
    );

    private sealed record SegmentDto(
        [property: JsonPropertyName("x1")] int X1,
        [property: JsonPropertyName("x2")] int X2
    );

    private sealed record WindowDto(
        [property: JsonPropertyName("id")] long Id,
        [property: JsonPropertyName("title")] string Title,
        [property: JsonPropertyName("x")] int X,
        [property: JsonPropertyName("y")] int Y,
        [property: JsonPropertyName("w")] int W,
        [property: JsonPropertyName("h")] int H,
        [property: JsonPropertyName("z")] int Z,
        [property: JsonPropertyName("maximized")] bool Maximized,
        [property: JsonPropertyName("segments")] List<SegmentDto> Segments
    );

    private sealed record DesktopIconDto(
        [property: JsonPropertyName("id")] string Id,
        [property: JsonPropertyName("name")] string Name,
        [property: JsonPropertyName("x")] int X,
        [property: JsonPropertyName("y")] int Y,
        [property: JsonPropertyName("w")] int W,
        [property: JsonPropertyName("h")] int H
    );

    private sealed record IconDragDto(
        [property: JsonPropertyName("id")] string Id,
        [property: JsonPropertyName("dx")] int Dx,
        [property: JsonPropertyName("dy")] int Dy,
        [property: JsonPropertyName("offsetX")] int OffsetX,
        [property: JsonPropertyName("offsetY")] int OffsetY
    );

    private sealed record CursorDto(
        [property: JsonPropertyName("x")] int X,
        [property: JsonPropertyName("y")] int Y,
        [property: JsonPropertyName("down")] bool Down,
        [property: JsonPropertyName("rightDown")] bool RightDown,
        [property: JsonPropertyName("overDesktop")] bool OverDesktop
    );

    private sealed record WorkAreaDto(
        [property: JsonPropertyName("x")] int X,
        [property: JsonPropertyName("y")] int Y,
        [property: JsonPropertyName("w")] int W,
        [property: JsonPropertyName("h")] int H
    );

    private sealed record TaskbarRectDto(
        [property: JsonPropertyName("x")] int X,
        [property: JsonPropertyName("y")] int Y,
        [property: JsonPropertyName("w")] int W,
        [property: JsonPropertyName("h")] int H
    );

    private sealed record FrameDto(
        [property: JsonPropertyName("workArea")] WorkAreaDto WorkArea,
        [property: JsonPropertyName("desktopMode")] bool DesktopMode,
        [property: JsonPropertyName("hasFullscreenOrMaximized")] bool HasFullscreenOrMaximized,
        [property: JsonPropertyName("windows")] List<WindowDto> Windows,
        [property: JsonPropertyName("icons")] List<DesktopIconDto> Icons,
        [property: JsonPropertyName("iconDrag")] IconDragDto? IconDrag,
        [property: JsonPropertyName("cursor")] CursorDto? Cursor,
        [property: JsonPropertyName("taskbar")] TaskbarRectDto? Taskbar
    );

    private static List<CachedIcon> _cachedIcons = new();
    private static long _lastIconRefreshMs = -10000;
    private static long _pendingDropRefreshAtMs = -1;
    private static readonly Stopwatch Uptime = Stopwatch.StartNew();

    // Masaüstü simge sürükleme / sallama takip durumu
    private static bool _wasLeftMouseDown = false;
    private static string? _draggedIconId = null;
    private static POINT _dragStartCursor;
    private static POINT _lastDragCursor;

    [STAThread]
    public static void Main(string[] args)
    {
        Console.OutputEncoding = Encoding.UTF8;

        try
        {
            SetProcessDpiAwarenessContext(DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2);
        }
        catch
        {
            // Eski Windows sürümlerinde sessizce devam et
        }

        uint ignorePid = 0;
        int parentPid = 0;
        IntPtr overlayHwnd = IntPtr.Zero;
        int intervalMs = 33; // ~30 Hz
        bool singleShot = false;
        bool dumpDiag = false;

        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--ignore-pid" && i + 1 < args.Length && uint.TryParse(args[i + 1], out var ip))
            {
                ignorePid = ip;
                i++;
            }
            else if (args[i] == "--parent-pid" && i + 1 < args.Length && int.TryParse(args[i + 1], out var pp))
            {
                parentPid = pp;
                i++;
            }
            else if (args[i] == "--overlay-hwnd" && i + 1 < args.Length && long.TryParse(args[i + 1], out var oh))
            {
                overlayHwnd = new IntPtr(oh);
                i++;
            }
            else if (args[i] == "--interval" && i + 1 < args.Length && int.TryParse(args[i + 1], out var iv))
            {
                intervalMs = Math.Clamp(iv, 16, 250);
                i++;
            }
            else if (args[i] == "--once")
            {
                singleShot = true;
            }
            else if (args[i] == "--dump")
            {
                dumpDiag = true;
                singleShot = true;
            }
        }

        uint selfPid = (uint)Environment.ProcessId;
        string? lastPayload = null;
        var heartbeat = Stopwatch.StartNew();
        long lastStyleCheckMs = -10000;

        var jsonOptions = new JsonSerializerOptions
        {
            DefaultIgnoreCondition = JsonIgnoreCondition.Never
        };

        while (true)
        {
            if (parentPid > 0 && !IsProcessAlive(parentPid))
            {
                break;
            }

            // Windows 11'de şeffaf Electron penceresinin odak kaybında beyaz başlık şeridi çizmesini kalıcı önle
            if (overlayHwnd != IntPtr.Zero && Uptime.ElapsedMilliseconds - lastStyleCheckMs >= 400)
            {
                StripOverlayNonClientChrome(overlayHwnd);
                lastStyleCheckMs = Uptime.ElapsedMilliseconds;
            }

            var frame = CaptureFrame(ignorePid, selfPid, overlayHwnd, dumpDiag);
            string payload = JsonSerializer.Serialize(frame, jsonOptions);

            if (payload != lastPayload || heartbeat.ElapsedMilliseconds >= 1000 || singleShot)
            {
                Console.WriteLine(payload);
                Console.Out.Flush();
                lastPayload = payload;
                heartbeat.Restart();
            }

            if (singleShot)
            {
                break;
            }

            Thread.Sleep(intervalMs);
        }
    }

    private static void StripOverlayNonClientChrome(IntPtr hwnd)
    {
        try
        {
            uint style = unchecked((uint)GetWindowLong(hwnd, GWL_STYLE));
            if (style == 0) return;
            uint cleaned = (style & ~WS_NONCLIENT_MASK) | WS_POPUP;
            if (cleaned != style)
            {
                SetWindowLong(hwnd, GWL_STYLE, unchecked((int)cleaned));
                SetWindowPos(
                    hwnd,
                    IntPtr.Zero,
                    0, 0, 0, 0,
                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED
                );
            }

            int ncPolicy = DWMNCRP_DISABLED;
            DwmSetWindowAttribute(hwnd, DWMWA_NCRENDERING_POLICY, ref ncPolicy, sizeof(int));
            int corner = DWMWCP_DONOTROUND;
            DwmSetWindowAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, ref corner, sizeof(int));
            uint noBorder = DWMWA_COLOR_NONE;
            DwmSetWindowAttribute(hwnd, DWMWA_BORDER_COLOR, ref noBorder, sizeof(uint));
        }
        catch
        {
            // Pencere kapandıysa sessizce geç
        }
    }

    private static bool IsProcessAlive(int pid)
    {
        try
        {
            using var proc = Process.GetProcessById(pid);
            return !proc.HasExited;
        }
        catch
        {
            return false;
        }
    }

    private static (IntPtr desktopHost, IntPtr listView) FindDesktopHandles()
    {
        IntPtr progman = FindWindow("Progman", null);
        IntPtr defView = progman != IntPtr.Zero
            ? FindWindowEx(progman, IntPtr.Zero, "SHELLDLL_DefView", null)
            : IntPtr.Zero;
        IntPtr host = progman;

        if (defView == IntPtr.Zero)
        {
            IntPtr worker = IntPtr.Zero;
            while ((worker = FindWindowEx(IntPtr.Zero, worker, "WorkerW", null)) != IntPtr.Zero)
            {
                defView = FindWindowEx(worker, IntPtr.Zero, "SHELLDLL_DefView", null);
                if (defView != IntPtr.Zero)
                {
                    host = worker;
                    break;
                }
            }
        }

        IntPtr listView = defView != IntPtr.Zero
            ? FindWindowEx(defView, IntPtr.Zero, "SysListView32", "FolderView")
            : IntPtr.Zero;

        return (host, listView);
    }

    private static List<CachedIcon> ReadDesktopIcons(IntPtr listView, RECT work)
    {
        var icons = new List<CachedIcon>();
        if (listView == IntPtr.Zero || !IsWindowVisible(listView))
        {
            return icons;
        }

        try
        {
            Guid iid = IID_IAccessible;
            int hr = AccessibleObjectFromWindow(listView, OBJID_CLIENT, ref iid, out object obj);
            if (hr != 0 || obj is not IAccessible acc)
            {
                return icons;
            }

            int count = acc.accChildCount;
            if (count <= 0 || count > 400)
            {
                return icons;
            }

            var nameCounts = new Dictionary<string, int>(StringComparer.OrdinalIgnoreCase);

            for (int i = 1; i <= count; i++)
            {
                try
                {
                    acc.accLocation(out int x, out int y, out int w, out int h, i);
                    if (w < 20 || h < 20) continue;
                    if (x + w <= work.Left || x >= work.Right || y + h <= work.Top || y >= work.Bottom) continue;

                    string name = "";
                    try
                    {
                        name = acc.get_accName(i) ?? "";
                    }
                    catch
                    {
                        name = $"icon-{i}";
                    }

                    // Kararlı kimlik: simge taşındığında da aynı ID'yi korur ki kar birikintisi takip edilsin
                    nameCounts.TryGetValue(name, out int occ);
                    nameCounts[name] = occ + 1;
                    string stableId = occ == 0 ? name : $"{name}#{occ}";

                    int padX = Math.Min(12, Math.Max(4, w / 6));
                    int iconX = Math.Max(work.Left, x + padX);
                    int iconW = Math.Max(22, w - padX * 2);
                    int iconY = Math.Max(work.Top + 2, y + 4);

                    icons.Add(new CachedIcon(
                        Id: stableId,
                        Name: name.Length > 32 ? name[..29] + "..." : name,
                        X: iconX,
                        Y: iconY,
                        W: iconW,
                        H: h,
                        RawX: x,
                        RawY: y,
                        RawW: w,
                        RawH: h
                    ));
                }
                catch
                {
                    // Tekil simge okunamazsa devam et
                }
            }
        }
        catch
        {
            // Accessibility erişimi geçici olarak başarısız olursa sessizce devam et
        }

        return icons;
    }

    private static RECT GetPrimaryWorkArea()
    {
        var hMon = MonitorFromPoint(new POINT { X = 0, Y = 0 }, MONITOR_DEFAULTTOPRIMARY);
        var info = new MONITORINFO { cbSize = Marshal.SizeOf<MONITORINFO>() };
        if (GetMonitorInfo(hMon, ref info))
        {
            return info.rcWork;
        }
        return new RECT { Left = 0, Top = 0, Right = 1920, Bottom = 1040 };
    }

    private static bool TryGetVisualRect(IntPtr hWnd, out RECT rect)
    {
        if (DwmGetWindowAttribute(hWnd, DWMWA_EXTENDED_FRAME_BOUNDS, out rect, Marshal.SizeOf<RECT>()) == 0)
        {
            if (rect.Width > 0 && rect.Height > 0)
            {
                return true;
            }
        }
        return GetWindowRect(hWnd, out rect) && rect.Width > 0 && rect.Height > 0;
    }

    private static bool IsPointInAnyRect(int px, int py, List<RECT> rects)
    {
        foreach (var r in rects)
        {
            if (px >= r.Left && px <= r.Right && py >= r.Top && py <= r.Bottom)
            {
                return true;
            }
        }
        return false;
    }

    private static void EnsureOverlayBehindApps(IntPtr overlayHwnd, IntPtr desktopHost)
    {
        if (overlayHwnd == IntPtr.Zero || desktopHost == IntPtr.Zero) return;

        try
        {
            // 2027 gece yarısı kutlaması için kasıtlı olarak en öne (TOPMOST) alındıysa dokunma
            uint overlayEx = unchecked((uint)GetWindowLong(overlayHwnd, GWL_EXSTYLE));
            if ((overlayEx & WS_EX_TOPMOST) != 0) return;

            // Zaten masaüstünün (Progman/WorkerW) hemen üstündeyse (tüm açık uygulamaların arkasındaysa) hiçbir şey yapma
            IntPtr directPrev = GetWindow(desktopHost, GW_HWNDPREV);
            if (directPrev == overlayHwnd) return;

            // Masaüstünün üzerindeki en alt (normal, topmost olmayan) uygulama penceresini bul
            IntPtr targetAbove = IntPtr.Zero;
            IntPtr cur = directPrev;
            int guard = 0;
            while (cur != IntPtr.Zero && guard++ < 128)
            {
                if (cur != overlayHwnd)
                {
                    uint ex = unchecked((uint)GetWindowLong(cur, GWL_EXSTYLE));
                    if ((ex & WS_EX_TOPMOST) == 0)
                    {
                        targetAbove = cur;
                        break;
                    }
                }
                cur = GetWindow(cur, GW_HWNDPREV);
            }

            // Açık normal uygulama varsa hemen onun altına (tüm açık uygulamaların arkasına, masaüstünün üstüne) yerleştir.
            // Hiç normal uygulama yoksa (ör. Win+D Masaüstünü Göster) masaüstünün hemen üstüne (HWND_NOTOPMOST) yerleştir.
            IntPtr insertAfter = targetAbove != IntPtr.Zero ? targetAbove : HWND_NOTOPMOST;
            SetWindowPos(
                overlayHwnd,
                insertAfter,
                0, 0, 0, 0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE
            );
        }
        catch
        {
            // Pencere kapandıysa sessizce geç
        }
    }

    private static bool IsCursorOverDesktopOrOverlay(POINT cursor, IntPtr overlayHwnd, IntPtr desktopHost)
    {
        IntPtr hit = WindowFromPoint(cursor);
        if (hit == IntPtr.Zero) return true;
        IntPtr root = GetAncestor(hit, GA_ROOT);
        if (root == IntPtr.Zero) root = hit;

        if (overlayHwnd != IntPtr.Zero && root == overlayHwnd) return true;
        if (desktopHost != IntPtr.Zero && root == desktopHost) return true;

        var sb = new StringBuilder(64);
        GetClassName(root, sb, sb.Capacity);
        string cls = sb.ToString();
        return string.Equals(cls, "Progman", StringComparison.OrdinalIgnoreCase) ||
               string.Equals(cls, "WorkerW", StringComparison.OrdinalIgnoreCase);
    }

    private static FrameDto CaptureFrame(uint ignorePid, uint selfPid, IntPtr overlayHwnd, bool dumpDiag = false)
    {
        var work = GetPrimaryWorkArea();
        var (desktopHost, listView) = FindDesktopHandles();
        EnsureOverlayBehindApps(overlayHwnd, desktopHost);
        var occluders = new List<RECT>(32);
        var windows = new List<WindowDto>(24);
        var classBuf = new StringBuilder(128);
        var titleBuf = new StringBuilder(256);
        int zIndex = 0;
        bool hasFullscreenOrMaximized = false;

        EnumWindows((hWnd, _) =>
        {
            if (desktopHost != IntPtr.Zero && hWnd == desktopHost)
            {
                if (dumpDiag)
                {
                    Console.Error.WriteLine($"[STOP] Reached Desktop Host (hWnd={hWnd}) at Z={zIndex}");
                }
                return false;
            }

            if (!IsWindowVisible(hWnd) || IsIconic(hWnd))
            {
                return true;
            }

            GetWindowThreadProcessId(hWnd, out uint pid);
            if (pid == selfPid || (ignorePid != 0 && pid == ignorePid))
            {
                return true;
            }

            uint style = unchecked((uint)GetWindowLong(hWnd, GWL_STYLE));
            if ((style & WS_VISIBLE) == 0 || (style & WS_CHILD) != 0)
            {
                return true;
            }

            uint exStyle = unchecked((uint)GetWindowLong(hWnd, GWL_EXSTYLE));
            if ((exStyle & WS_EX_TOOLWINDOW) != 0)
            {
                return true;
            }

            if ((exStyle & WS_EX_TRANSPARENT) != 0)
            {
                return true;
            }

            if ((exStyle & WS_EX_LAYERED) != 0 &&
                GetLayeredWindowAttributes(hWnd, out uint _, out byte alpha, out uint flags) &&
                (flags & LWA_ALPHA) != 0 && alpha < 25)
            {
                return true;
            }

            if (DwmGetWindowAttribute(hWnd, DWMWA_CLOAKED, out int cloaked, sizeof(int)) == 0 && cloaked != 0)
            {
                return true;
            }

            classBuf.Clear();
            GetClassName(hWnd, classBuf, classBuf.Capacity);
            string className = classBuf.ToString();
            if (IgnoredClasses.Contains(className))
            {
                return true;
            }

            int titleLen = GetWindowTextLength(hWnd);
            if (titleLen <= 0)
            {
                return true;
            }

            if (!TryGetVisualRect(hWnd, out RECT rect))
            {
                return true;
            }

            if (rect.Width < 120 || rect.Height < 70)
            {
                return true;
            }

            if (rect.Right <= work.Left || rect.Left >= work.Right ||
                rect.Bottom <= work.Top || rect.Top >= work.Bottom)
            {
                return true;
            }

            double coverRatio =
                (double)(Math.Min(rect.Right, work.Right) - Math.Max(rect.Left, work.Left)) *
                (Math.Min(rect.Bottom, work.Bottom) - Math.Max(rect.Top, work.Top)) /
                Math.Max(1.0, (double)work.Width * work.Height);

            bool isMaximized = IsZoomed(hWnd) ||
                coverRatio >= 0.88 ||
                (rect.Left <= work.Left + 4 && rect.Top <= work.Top + 4 &&
                 rect.Right >= work.Right - 4 && rect.Bottom >= work.Bottom - 20);

            if (isMaximized)
            {
                hasFullscreenOrMaximized = true;
            }

            if (dumpDiag)
            {
                titleBuf.Clear();
                GetWindowText(hWnd, titleBuf, titleBuf.Capacity);
                Console.Error.WriteLine($"[Z={zIndex}] pid={pid} max={isMaximized} cover={coverRatio:F2} rect=({rect.Left},{rect.Top},{rect.Right},{rect.Bottom}) class={className} title={titleBuf}");
            }

            var visibleSegments = new List<SegmentDto>();
            if (!isMaximized && rect.Top >= work.Top + 6 && rect.Top <= work.Bottom - 20)
            {
                int clipL = Math.Max(rect.Left, work.Left);
                int clipR = Math.Min(rect.Right, work.Right);
                if (clipR - clipL >= 28)
                {
                    var intervals = new List<(int a, int b)> { (clipL, clipR) };

                    foreach (var occ in occluders)
                    {
                        if (occ.Top <= rect.Top + 4 && occ.Bottom >= rect.Top - 12)
                        {
                            intervals = SubtractInterval(intervals, occ.Left, occ.Right);
                            if (intervals.Count == 0)
                            {
                                break;
                            }
                        }
                    }

                    foreach (var (a, b) in intervals)
                    {
                        if (b - a >= 24)
                        {
                            visibleSegments.Add(new SegmentDto(a, b));
                        }
                    }
                }
            }

            occluders.Add(rect);

            if (visibleSegments.Count > 0)
            {
                titleBuf.Clear();
                GetWindowText(hWnd, titleBuf, titleBuf.Capacity);
                string title = titleBuf.ToString();
                if (title.Length > 48)
                {
                    title = title[..45] + "...";
                }

                windows.Add(new WindowDto(
                    Id: hWnd.ToInt64(),
                    Title: title,
                    X: rect.Left,
                    Y: rect.Top,
                    W: rect.Width,
                    H: rect.Height,
                    Z: zIndex,
                    Maximized: isMaximized,
                    Segments: visibleSegments
                ));
            }

            zIndex++;
            return true;
        }, IntPtr.Zero);

        bool desktopMode = !hasFullscreenOrMaximized;
        var visibleIcons = new List<DesktopIconDto>();
        IconDragDto? activeIconDrag = null;
        CursorDto? cursorDto = null;

        if (desktopMode)
        {
            long nowMs = Uptime.ElapsedMilliseconds;
            bool leftDown = (GetAsyncKeyState(VK_LBUTTON) & 0x8000) != 0;
            bool rightDown = (GetAsyncKeyState(VK_RBUTTON) & 0x8000) != 0;
            bool hasCursor = GetCursorPos(out POINT cursor);
            if (hasCursor)
            {
                bool overDesktop = IsCursorOverDesktopOrOverlay(cursor, overlayHwnd, desktopHost);
                cursorDto = new CursorDto(cursor.X, cursor.Y, leftDown, rightDown, overDesktop);
            }

            bool shouldRefreshIcons =
                (nowMs - _lastIconRefreshMs >= 1000 && !leftDown) ||
                (_pendingDropRefreshAtMs > 0 && nowMs >= _pendingDropRefreshAtMs) ||
                dumpDiag;

            if (shouldRefreshIcons)
            {
                _cachedIcons = ReadDesktopIcons(listView, work);
                _lastIconRefreshMs = nowMs;
                if (_pendingDropRefreshAtMs > 0 && nowMs >= _pendingDropRefreshAtMs)
                {
                    _pendingDropRefreshAtMs = -1;
                }
            }

            // Sürükleme / sallama başlangıcı ve devamı takibi
            if (hasCursor)
            {
                if (leftDown && !_wasLeftMouseDown)
                {
                    _draggedIconId = null;
                    if (!IsPointInAnyRect(cursor.X, cursor.Y, occluders))
                    {
                        foreach (var ic in _cachedIcons)
                        {
                            if (cursor.X >= ic.RawX && cursor.X <= ic.RawX + ic.RawW &&
                                cursor.Y >= ic.RawY && cursor.Y <= ic.RawY + ic.RawH)
                            {
                                _draggedIconId = ic.Id;
                                _dragStartCursor = cursor;
                                _lastDragCursor = cursor;
                                break;
                            }
                        }
                    }
                }
                else if (leftDown && _draggedIconId != null)
                {
                    int dx = cursor.X - _lastDragCursor.X;
                    int dy = cursor.Y - _lastDragCursor.Y;
                    int offsetX = cursor.X - _dragStartCursor.X;
                    int offsetY = cursor.Y - _dragStartCursor.Y;
                    _lastDragCursor = cursor;

                    // Fare en az birkaç piksel hareket ettiyse aktif simge sürükleme/sallama bildir
                    if (Math.Abs(offsetX) > 3 || Math.Abs(offsetY) > 3 || Math.Abs(dx) > 1 || Math.Abs(dy) > 1)
                    {
                        activeIconDrag = new IconDragDto(
                            Id: _draggedIconId,
                            Dx: dx,
                            Dy: dy,
                            OffsetX: offsetX,
                            OffsetY: offsetY
                        );
                    }
                }
                else if (!leftDown && _wasLeftMouseDown && _draggedIconId != null)
                {
                    // Simge bırakıldı -> yeni konumunu anında ve 140 ms sonra tazele
                    _draggedIconId = null;
                    _cachedIcons = ReadDesktopIcons(listView, work);
                    _lastIconRefreshMs = nowMs;
                    _pendingDropRefreshAtMs = nowMs + 140;
                }
            }

            _wasLeftMouseDown = leftDown;

            foreach (var icon in _cachedIcons)
            {
                int centerX = icon.X + icon.W / 2;
                int topY = icon.Y;
                bool occluded = false;

                foreach (var occ in occluders)
                {
                    if (centerX >= occ.Left && centerX <= occ.Right &&
                        topY >= occ.Top - 8 && topY <= occ.Bottom)
                    {
                        occluded = true;
                        break;
                    }
                }

                if (!occluded)
                {
                    visibleIcons.Add(new DesktopIconDto(
                        Id: icon.Id,
                        Name: icon.Name,
                        X: icon.X,
                        Y: icon.Y,
                        W: icon.W,
                        H: icon.H
                    ));
                }
            }
        }
        else
        {
            _draggedIconId = null;
            _wasLeftMouseDown = false;
        }

        if (dumpDiag)
        {
            Console.Error.WriteLine($"[SUMMARY] desktopMode={desktopMode} hasMax={hasFullscreenOrMaximized} windows={windows.Count} visibleIcons={visibleIcons.Count}");
        }

        // Otomatik gizlenen görev çubuğu (Shell_TrayWnd) şu an açık/görünür mü?
        TaskbarRectDto? taskbarDto = null;
        IntPtr trayWnd = FindWindow("Shell_TrayWnd", null);
        if (trayWnd != IntPtr.Zero && IsWindowVisible(trayWnd) && GetWindowRect(trayWnd, out RECT tbRect))
        {
            // Görev çubuğu gizliyken ekranın en altında 1-2px görünür; açıldığında yüksekliği büyür
            bool poppedUp = tbRect.Height >= 12 && tbRect.Top < work.Bottom - 6;
            if (poppedUp)
            {
                taskbarDto = new TaskbarRectDto(tbRect.Left, tbRect.Top, tbRect.Width, tbRect.Height);
            }
        }

        return new FrameDto(
            WorkArea: new WorkAreaDto(work.Left, work.Top, work.Width, work.Height),
            DesktopMode: desktopMode,
            HasFullscreenOrMaximized: hasFullscreenOrMaximized,
            Windows: windows,
            Icons: visibleIcons,
            IconDrag: activeIconDrag,
            Cursor: cursorDto,
            Taskbar: taskbarDto
        );
    }

    private static List<(int a, int b)> SubtractInterval(List<(int a, int b)> source, int cutL, int cutR)
    {
        var result = new List<(int a, int b)>(source.Count + 1);
        foreach (var (a, b) in source)
        {
            if (cutR <= a || cutL >= b)
            {
                result.Add((a, b));
            }
            else
            {
                if (cutL > a)
                {
                    result.Add((a, cutL));
                }
                if (cutR < b)
                {
                    result.Add((cutR, b));
                }
            }
        }
        return result;
    }
}
