// The student account's shell: a full-screen lock that asks for the booking number,
// then offers only the booked programs. Built with the C# compiler that ships with Windows.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms;

class CbgpuPc : Form
{
    const string Agent = "http://127.0.0.1:3200/api/pc/agent";
    readonly bool test;
    readonly FlowLayoutPanel column = new FlowLayoutPanel();
    readonly Label title = new Label(), status = new Label();
    readonly TextBox code = new TextBox();
    readonly Button enter = new Button();
    readonly FlowLayoutPanel apps = new FlowLayoutPanel();
    readonly Timer clock = new Timer();
    DateTime end;
    bool unlocked, warned;
    string workspace = "";

    [STAThread]
    static void Main(string[] args)
    {
        Application.EnableVisualStyles();
        CbgpuPc form = new CbgpuPc(Array.IndexOf(args, "--test") >= 0);
        // Test mode only: --code types the booking number, --shot saves a picture of the window.
        int typed = Array.IndexOf(args, "--code"), saved = Array.IndexOf(args, "--shot");
        if (form.test && typed >= 0) form.Shown += delegate { form.code.Text = args[typed + 1]; form.Unlock(); if (saved >= 0) form.Snapshot(args[saved + 1]); };
        Application.Run(form);
    }

    CbgpuPc(bool testMode)
    {
        test = testMode;
        Text = "CBGPU";
        BackColor = Color.FromArgb(17, 24, 39);
        ForeColor = Color.White;
        Font = new Font("Malgun Gothic", 14);
        AutoScaleMode = AutoScaleMode.Dpi;
        if (test) Size = new Size(900, 700);
        else { FormBorderStyle = FormBorderStyle.None; WindowState = FormWindowState.Maximized; TopMost = true; ShowInTaskbar = false; }

        column.FlowDirection = FlowDirection.TopDown;
        column.WrapContents = false;
        column.AutoSize = true;
        column.Anchor = AnchorStyles.None;
        title.AutoSize = true;
        title.Font = new Font("Malgun Gothic", 28, FontStyle.Bold);
        title.Text = "CBGPU GPU 컴퓨터";
        status.AutoSize = true;
        status.MaximumSize = new Size(640, 0);
        status.Margin = new Padding(3, 12, 3, 12);
        status.Text = "CBGPU에서 예약한 뒤, 예약 번호 6자리를 입력해 주세요.";
        code.Font = new Font("Consolas", 32);
        code.MaxLength = 6;
        code.Width = 260;
        enter.Text = "시작하기";
        enter.AutoSize = true;
        enter.ForeColor = Color.Black; enter.BackColor = Color.White;
        enter.Padding = new Padding(24, 8, 24, 8);
        enter.Click += delegate { Unlock(); };
        AcceptButton = enter;
        apps.AutoSize = true;
        apps.MaximumSize = new Size(700, 0);
        column.Controls.AddRange(new Control[] { title, status, code, enter, apps });

        TableLayoutPanel center = new TableLayoutPanel();
        center.Dock = DockStyle.Fill;
        center.Controls.Add(column);
        Controls.Add(center);

        clock.Interval = 1000;
        clock.Tick += delegate { Tick(); };
        // Alt+F4 must not remove the lock.
        FormClosing += delegate(object sender, FormClosingEventArgs e) { if (!test && e.CloseReason == CloseReason.UserClosing) e.Cancel = true; };
    }

    void Unlock()
    {
        try
        {
            using (WebClient web = new WebClient())
            {
                web.Proxy = null;
                web.Encoding = Encoding.UTF8;
                web.Headers[HttpRequestHeader.ContentType] = "application/json";
                Dictionary<string, object> answer = Json(web.UploadString(Agent, "{\"code\":\"" + Digits(code.Text) + "\"}"));
                end = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc).AddMilliseconds(Convert.ToDouble(answer["end"]));
                workspace = (string)answer["workspace"];
                Open((System.Collections.ArrayList)answer["apps"]);
            }
        }
        catch (WebException error)
        {
            string message = "예약 서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.";
            if (error.Response != null)
                using (StreamReader reader = new StreamReader(error.Response.GetResponseStream(), Encoding.UTF8))
                    try { message = (string)Json(reader.ReadToEnd())["message"]; } catch (Exception) { }
            status.Text = message;
        }
    }

    void Snapshot(string path)
    {
        PerformLayout();
        Application.DoEvents();
        using (Bitmap picture = new Bitmap(ClientSize.Width, ClientSize.Height))
        {
            DrawToBitmap(picture, new Rectangle(Point.Empty, ClientSize));
            picture.Save(path, System.Drawing.Imaging.ImageFormat.Png);
        }
    }

    static string Digits(string value)
    {
        StringBuilder digits = new StringBuilder();
        foreach (char c in value) if (c >= '0' && c <= '9') digits.Append(c);
        return digits.ToString();
    }

    static Dictionary<string, object> Json(string text) { return new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(text); }

    void Open(System.Collections.ArrayList booked)
    {
        Dictionary<string, object> known = Json(File.ReadAllText(Path.Combine(Application.StartupPath, "apps.json"), Encoding.UTF8));
        apps.Controls.Clear();
        foreach (string id in booked)
        {
            if (!known.ContainsKey(id)) continue;
            Dictionary<string, object> app = (Dictionary<string, object>)known[id];
            Button button = new Button();
            button.Text = (string)app["name"];
            button.AutoSize = true;
            button.ForeColor = Color.Black; button.BackColor = Color.White;
            button.Padding = new Padding(16, 12, 16, 12);
            System.Collections.ArrayList paths = (System.Collections.ArrayList)app["launch"];
            // The editor opens straight into the booking folder.
            string argument = id == "vscode" ? "\"" + workspace + "\"" : "";
            button.Click += delegate { Start(paths, argument); };
            apps.Controls.Add(button);
        }
        unlocked = true;
        code.Visible = enter.Visible = false;
        // From here the window is the desktop behind the programs.
        TopMost = false;
        clock.Start();
        Tick();
    }

    void Start(System.Collections.ArrayList candidates, string argument)
    {
        foreach (string candidate in candidates)
        {
            string path = Find(Environment.ExpandEnvironmentVariables(candidate));
            if (path == null) continue;
            try { Process.Start(new ProcessStartInfo(path, argument) { WorkingDirectory = Path.GetDirectoryName(path) }); return; }
            catch (Exception) { break; }
        }
        status.Text = "프로그램을 열지 못했어요. 관리자에게 설치 상태를 확인해 달라고 해 주세요.";
    }

    // Resolves one "*" folder in the path, newest version first.
    static string Find(string pattern)
    {
        int star = pattern.IndexOf('*');
        if (star < 0) return File.Exists(pattern) ? pattern : null;
        int before = pattern.LastIndexOf('\\', star), after = pattern.IndexOf('\\', star);
        string parent = pattern.Substring(0, before), name = pattern.Substring(before + 1, after - before - 1);
        if (!Directory.Exists(parent)) return null;
        string[] found = Directory.GetDirectories(parent, name);
        Array.Sort(found);
        Array.Reverse(found);
        foreach (string folder in found)
            if (File.Exists(folder + pattern.Substring(after))) return folder + pattern.Substring(after);
        return null;
    }

    void Tick()
    {
        if (!unlocked) return;
        TimeSpan left = end - DateTime.UtcNow;
        if (left <= TimeSpan.Zero)
        {
            clock.Stop();
            if (test) Close(); else Process.Start("shutdown.exe", "/l /f");
            return;
        }
        status.Text = string.Format("남은 시간 {0}:{1:00}:{2:00}. 시간이 끝나면 자동으로 로그아웃돼요. 작업 폴더({3})는 끝나면 지워져요.", (int)left.TotalHours, left.Minutes, left.Seconds, workspace);
        if (!warned && left < TimeSpan.FromMinutes(5))
        {
            warned = true;
            // A modal box would stall the automated test, whose bookings are shorter than this.
            if (!test) MessageBox.Show("5분 뒤에 로그아웃되고 작업 폴더가 지워져요. 남길 파일을 지금 옮겨 주세요.", "CBGPU", MessageBoxButtons.OK, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button1, MessageBoxOptions.ServiceNotification);
        }
    }
}
