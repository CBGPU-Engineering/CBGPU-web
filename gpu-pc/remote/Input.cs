// Replays a remote viewer's mouse and keys, only into the one window it was started for.
// Lines on stdin: "m x y" (0..1 of the window), "d button", "u button", "w delta", "kd vk", "ku vk".
using System;
using System.Collections.Generic;
using System.Globalization;
using System.Runtime.InteropServices;

class Input
{
    [StructLayout(LayoutKind.Sequential)] struct Rect { public int Left, Top, Right, Bottom; }
    [StructLayout(LayoutKind.Sequential)] struct Mouse { public int dx, dy, data; public uint flags, time; public IntPtr extra; }
    [StructLayout(LayoutKind.Sequential)] struct Key { public ushort vk, scan; public uint flags, time; public IntPtr extra; }
    [StructLayout(LayoutKind.Explicit)] struct Union { [FieldOffset(0)] public Mouse mouse; [FieldOffset(0)] public Key key; }
    [StructLayout(LayoutKind.Sequential)] struct Event { public uint type; public Union u; }

    [DllImport("user32.dll")] static extern uint SendInput(uint count, Event[] events, int size);
    [DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr window);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
    [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out Rect rect, int size);

    static readonly HashSet<int> held = new HashSet<int>();

    static void Main(string[] args)
    {
        SetProcessDPIAware();
        IntPtr target = new IntPtr(long.Parse(args[0]));
        uint owner; GetWindowThreadProcessId(target, out owner);
        string line;
        while ((line = Console.ReadLine()) != null)
        {
            string[] part = line.Split(' ');
            if (part[0] == "release") { Release(); continue; }
            // Never type into anything but the target program (dialogs and menus included).
            uint front; GetWindowThreadProcessId(GetForegroundWindow(), out front);
            if (front != owner)
            {
                if (part[0] != "d") continue;
                SetForegroundWindow(target);
                GetWindowThreadProcessId(GetForegroundWindow(), out front);
                if (front != owner) { Console.WriteLine("blocked"); continue; }
            }
            if (part[0] == "m")
            {
                Rect r;
                if (DwmGetWindowAttribute(target, 9, out r, Marshal.SizeOf(typeof(Rect))) != 0) continue;
                double x = Clamp(part[1]), y = Clamp(part[2]);
                SetCursorPos(r.Left + (int)(x * (r.Right - r.Left - 1)), r.Top + (int)(y * (r.Bottom - r.Top - 1)));
            }
            else if (part[0] == "d" || part[0] == "u")
            {
                int button = int.Parse(part[1]);
                uint flag = button == 0 ? 0x0002u : button == 1 ? 0x0020u : 0x0008u;
                if (part[0] == "u") flag <<= 1;
                Send(new Mouse { flags = flag });
            }
            else if (part[0] == "w") Send(new Mouse { flags = 0x0800, data = Math.Max(-600, Math.Min(600, int.Parse(part[1]))) });
            else if (part[0] == "kd" || part[0] == "ku")
            {
                int vk = int.Parse(part[1]);
                // No Windows key, and no Alt+Tab, Alt+Esc or Ctrl+Esc that would leave the program.
                if (vk == 0x5B || vk == 0x5C || vk < 8 || vk > 254) continue;
                if ((vk == 9 || vk == 27) && (held.Contains(18) || held.Contains(17))) continue;
                bool down = part[0] == "kd";
                if (down) held.Add(vk); else held.Remove(vk);
                SendKey(vk, down);
            }
        }
        Release();
    }

    static double Clamp(string value) { return Math.Max(0, Math.Min(1, double.Parse(value, CultureInfo.InvariantCulture))); }
    static void Release() { foreach (int vk in held) SendKey(vk, false); held.Clear(); }
    static void Send(Mouse mouse) { Event e = new Event(); e.type = 0; e.u.mouse = mouse; SendInput(1, new Event[] { e }, Marshal.SizeOf(typeof(Event))); }
    static void SendKey(int vk, bool down)
    {
        Event e = new Event(); e.type = 1; e.u.key = new Key { vk = (ushort)vk, flags = down ? 0u : 2u };
        SendInput(1, new Event[] { e }, Marshal.SizeOf(typeof(Event)));
    }
}
