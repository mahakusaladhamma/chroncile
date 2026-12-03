using System.Diagnostics;
using System.Drawing.Drawing2D;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

internal static class Program
{
    internal const int Port = 4173;
    internal const string Url = "http://127.0.0.1:4173/";
    internal const string HealthPath = "/__chronicle_health";
    internal const string Identity = "ChronicleDesk/1";
    internal static readonly HttpClient Loopback = new(new HttpClientHandler
    {
        AllowAutoRedirect = false, UseProxy = false, UseCookies = false
    }) { Timeout = TimeSpan.FromSeconds(2), MaxResponseContentBufferSize = 128 * 1024 };

    [STAThread]
    private static int Main(string[] args)
    {
        if (args is ["--serve-only", var raw] && int.TryParse(raw, out var port) && port is >= 1024 and <= 65535)
        {
            using var testHost = CreateHost(port);
            testHost.Run();
            return 0;
        }
        if (args.Length != 0 && args is not ["--no-browser"]) return 2;

        ApplicationConfiguration.Initialize();
        using var mutex = new Mutex(false, @"Local\ChronicleDesk.Tray.v1");
        bool owner;
        try { owner = mutex.WaitOne(0); }
        catch (AbandonedMutexException) { owner = true; }
        if (!owner)
        {
            for (var attempt = 0; attempt < 12; attempt++)
            {
                if (IsChronicleDesk()) { if (args.Length == 0) Open(Url); return 0; }
                Thread.Sleep(125);
            }
            MessageBox.Show("ChronicleDesk is starting or is not responding. Try its tray menu in a moment.", "ChronicleDesk");
            return 1;
        }

        IHost? host = null;
        try
        {
            if (!IsChronicleDesk())
            {
                host = CreateHost(Port);
                host.StartAsync().GetAwaiter().GetResult();
            }
            using var tray = new ChronicleTray(args.Length == 0);
            Application.Run(tray);
            return 0;
        }
        catch (Exception ex) when (ex is IOException or System.Net.Sockets.SocketException)
        {
            MessageBox.Show("Port 4173 is already in use or unavailable. Close the other app using it and reopen ChronicleDesk. Your saves have not changed.",
                "ChronicleDesk", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 1;
        }
        finally
        {
            if (host is not null)
            {
                using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(2));
                try { host.StopAsync(stop.Token).GetAwaiter().GetResult(); }
                catch (OperationCanceledException) { }
                host.Dispose();
            }
            mutex.ReleaseMutex();
        }
    }

    private static IHost CreateHost(int port)
    {
        var assembly = Assembly.GetExecutingAssembly();
        var assets = assembly.GetManifestResourceNames()
            .Where(name => name.StartsWith("web/", StringComparison.Ordinal))
            .ToDictionary(name => name[3..], name =>
            {
                using var stream = assembly.GetManifestResourceStream(name)!;
                using var buffer = new MemoryStream();
                stream.CopyTo(buffer);
                return buffer.ToArray();
            }, StringComparer.Ordinal);
        return new HostBuilder().ConfigureLogging(logging => logging.ClearProviders()).ConfigureWebHost(builder =>
        {
            builder.UseKestrel(server =>
            {
                server.Listen(IPAddress.Loopback, port);
                server.AddServerHeader = false;
            });
            builder.Configure(app => app.Run(async context =>
            {
                var response = context.Response;
                if (context.Request.Host.Host != "127.0.0.1" || context.Request.Host.Port != port)
                {
                    response.StatusCode = 403;
                    return;
                }
                var head = HttpMethods.IsHead(context.Request.Method);
                if (!head && !HttpMethods.IsGet(context.Request.Method))
                {
                    response.StatusCode = 405;
                    response.Headers.Allow = "GET, HEAD";
                    return;
                }
                response.Headers.CacheControl = "no-store";
                response.Headers["X-Content-Type-Options"] = "nosniff";
                response.Headers["Cross-Origin-Resource-Policy"] = "same-origin";
                if (context.Request.Path == HealthPath)
                {
                    response.ContentType = "text/plain; charset=utf-8";
                    if (!head) await response.WriteAsync(Identity);
                    return;
                }
                var path = context.Request.Path.Value;
                if (path == "/") path = "/index.html";
                if (path is null || !assets.TryGetValue(path, out var bytes))
                {
                    response.StatusCode = 404;
                    return;
                }
                response.ContentType = Path.GetExtension(path) switch
                {
                    ".html" => "text/html; charset=utf-8",
                    ".css" => "text/css; charset=utf-8",
                    ".json" => "application/json; charset=utf-8",
                    _ => "text/javascript; charset=utf-8"
                };
                response.ContentLength = bytes.Length;
                if (!head) await response.Body.WriteAsync(bytes, context.RequestAborted);
            }));
        }).Build();
    }

    private static bool IsChronicleDesk()
    {
        try
        {
            using var result = Loopback.GetAsync(Url.TrimEnd('/') + HealthPath).GetAwaiter().GetResult();
            if (result.IsSuccessStatusCode &&
                result.Content.ReadAsStringAsync().GetAwaiter().GetResult() == Identity) return true;
            if (result.StatusCode != HttpStatusCode.NotFound) return false;
            // Keep an already running developer copy intact. Serve no second site on a new origin.
            using var page = Loopback.GetAsync(Url).GetAwaiter().GetResult();
            if (!page.IsSuccessStatusCode) return false;
            var html = page.Content.ReadAsStringAsync().GetAwaiter().GetResult();
            return html.Contains("<title>ChronicleDesk</title>", StringComparison.Ordinal)
                && html.Contains("./src/storyteller-provider.js", StringComparison.Ordinal)
                && html.Contains("quick-playtest", StringComparison.Ordinal);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException) { return false; }
    }

    internal static void Open(string address)
    {
        try { Process.Start(new ProcessStartInfo(address) { UseShellExecute = true }); }
        catch (System.ComponentModel.Win32Exception)
        {
            MessageBox.Show("Open this address in your browser: " + address, "ChronicleDesk");
        }
    }
}

internal sealed class ChronicleTray : ApplicationContext
{
    private readonly ContextMenuStrip menu = new();
    private readonly ToolStripMenuItem status = new("Lemonade: checking...") { Enabled = false };
    private readonly NotifyIcon icon;
    private readonly Icon artwork;
    private readonly System.Windows.Forms.Timer startup = new() { Interval = 200 };
    private readonly System.Windows.Forms.Timer monitor = new() { Interval = 15000 };
    private readonly CancellationTokenSource lifetime = new();
    private bool checking;
    private bool disposed;
    private const string LemonadeUrl = "http://127.0.0.1:13305/";

    internal ChronicleTray(bool openOnStart)
    {
        artwork = MakeIcon();
        menu.Items.Add("Open ChronicleDesk", null, (_, _) => Program.Open(Program.Url));
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(status);
        menu.Items.Add("Open Lemonade", null, (_, _) => Program.Open(LemonadeUrl));
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Quit ChronicleDesk", null, (_, _) => ExitThread());
        icon = new NotifyIcon { Text = "ChronicleDesk", Icon = artwork, ContextMenuStrip = menu, Visible = true };
        icon.DoubleClick += (_, _) => Program.Open(Program.Url);
        menu.Opening += async (_, _) => await RefreshLemonade();
        monitor.Tick += async (_, _) => await RefreshLemonade();
        startup.Tick += async (_, _) =>
        {
            startup.Stop();
            if (openOnStart) Program.Open(Program.Url);
            await RefreshLemonade();
        };
        startup.Start();
        monitor.Start();
    }

    private async Task RefreshLemonade()
    {
        if (checking || lifetime.IsCancellationRequested) return;
        checking = true;
        try
        {
            using var reply = await Program.Loopback.GetAsync(LemonadeUrl + "v1/health", lifetime.Token);
            if (!lifetime.IsCancellationRequested)
                status.Text = reply.IsSuccessStatusCode ? "Lemonade: online" :
                    reply.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden ?
                    "Lemonade: access restricted" : "Lemonade: unavailable";
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException)
        {
            if (!lifetime.IsCancellationRequested) status.Text = "Lemonade: not reachable";
        }
        finally { checking = false; }
    }

    protected override void ExitThreadCore()
    {
        lifetime.Cancel();
        icon.Visible = false;
        base.ExitThreadCore();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing && !disposed)
        {
            disposed = true;
            lifetime.Cancel();
            startup.Dispose();
            monitor.Dispose();
            icon.Dispose();
            artwork.Dispose();
            menu.Dispose();
            lifetime.Dispose();
        }
        base.Dispose(disposing);
    }

    private static Icon MakeIcon()
    {
        using var bitmap = new Bitmap(32, 32);
        using var g = Graphics.FromImage(bitmap);
        using var wine = new SolidBrush(Color.FromArgb(110, 30, 43));
        using var pen = new Pen(Color.FromArgb(246, 227, 181), 2.4f) { StartCap = LineCap.Round, EndCap = LineCap.Round };
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.FillEllipse(wine, 1, 1, 30, 30);
        g.DrawArc(pen, 8, 8, 16, 16, 42, 276);
        g.DrawLine(pen, 15, 16, 21, 16);
        var handle = bitmap.GetHicon();
        try { using var borrowed = Icon.FromHandle(handle); return (Icon)borrowed.Clone(); }
        finally { DestroyIcon(handle); }
    }

    [DllImport("user32.dll")]
    private static extern bool DestroyIcon(IntPtr icon);
}
