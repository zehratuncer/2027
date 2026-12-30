using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace WindowTracker;

internal static class Program
{
    private const int GWL_STYLE = -16;
    private const int GWL_EXSTYLE = -20;

    private const uint WS_CHILD = 0x40000000;
    private const uint WS_VISIBLE = 0x10000000;

    private const uint WS_EX_TOOLWINDOW = 0x00000080;
    private const uint WS_EX_TRANSPARENT = 0x00000020;
    private const uint WS_EX_NOACTIVATE = 0x08000000;
    private const uint WS_EX_LAYERED = 0x00080000;

    private const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
    private const int DWMWA_CLOAKED = 14;

    private const uint MONITOR_DEFAULTTOPRIMARY = 1;
    private const uint LWA_ALPHA = 0x00000002;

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

    [DllImport("user32.dll")]
    private static extern bool IsWindowVisible(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool IsIconic(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool IsZoomed(IntPtr hWnd);

    [DllImport("user32.dll")]
    private static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

    [DllImport("user32.dll", EntryPoint = "GetWindowLongW")]
    private static extern int GetWindowLong(IntPtr hWnd, int nIndex);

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

    private sealed record FrameDto(
        [property: JsonPropertyName("workArea")] WorkAreaDto WorkArea,
        [property: JsonPropertyName("windows")] List<WindowDto> Windows
    );

    private sealed record WorkAreaDto(
        [property: JsonPropertyName("x")] int X,
        [property: JsonPropertyName("y")] int Y,
        [property: JsonPropertyName("w")] int W,
        [property: JsonPropertyName("h")] int H
    );

    public static void Main(string[] args)
    {
        Console.OutputEncoding = Encoding.UTF8;

        // Per-Monitor V2 DPI farkındalığı: DWM koordinatlarının gerçek fiziksel piksel olmasını sağlar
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

            var frame = CaptureFrame(ignorePid, selfPid, dumpDiag);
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

    private static FrameDto CaptureFrame(uint ignorePid, uint selfPid, bool dumpDiag = false)
    {
        var work = GetPrimaryWorkArea();
        var occluders = new List<RECT>(32);
        var windows = new List<WindowDto>(24);
        var classBuf = new StringBuilder(128);
        var titleBuf = new StringBuilder(256);
        int zIndex = 0;

        EnumWindows((hWnd, _) =>
        {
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

            // Tıklama geçiren overlay veya görünmez (alpha=0) yardımcı katmanları atla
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

            // Gizlenmiş (cloaked) UWP / sanal masaüstü pencerelerini atla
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

            // Ana monitör çalışma alanıyla hiç kesişmeyen pencereleri atla
            if (rect.Right <= work.Left || rect.Left >= work.Right ||
                rect.Bottom <= work.Top || rect.Top >= work.Bottom)
            {
                return true;
            }

            bool isMaximized = IsZoomed(hWnd) ||
                (rect.Left <= work.Left + 2 && rect.Top <= work.Top + 2 && rect.Right >= work.Right - 2);

            if (dumpDiag)
            {
                titleBuf.Clear();
                GetWindowText(hWnd, titleBuf, titleBuf.Capacity);
                Console.Error.WriteLine($"[Z={zIndex}] pid={pid} max={isMaximized} rect=({rect.Left},{rect.Top},{rect.Right},{rect.Bottom}) class={className} title={titleBuf}");
            }

            // Üst kenar kar alabilir mi? (Ekranın en üst kenarına yapışık değilse ve alt sınırın üstündeyse)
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
                        // Ön plandaki pencere, bu pencerenin üst kenarını (ve kar şapkası alanını) örtüyor mu?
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

            // Bu pencereyi de arkasındaki pencereleri örtmesi için occluder listesine ekle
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

        return new FrameDto(
            WorkArea: new WorkAreaDto(work.Left, work.Top, work.Width, work.Height),
            Windows: windows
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
