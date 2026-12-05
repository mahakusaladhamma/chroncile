using System.Diagnostics;
using System.Drawing.Drawing2D;
using System.Net;
using System.Net.NetworkInformation;
using System.Reflection;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Runtime.InteropServices;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;

internal static class Program
{
    internal const int Port = 4173;
    internal const int WifiPort = 4443;
    internal const string Url = "http://127.0.0.1:4173/";
    internal const string HealthPath = "/__chronicle_health";
    internal const string Identity = "ChronicleDesk/2";
    internal static readonly ProviderCredentials ApiKeys = new();
    private static readonly StorytellerBridge Bridge = new(ApiKeys);
    internal static readonly HttpClient Loopback = new(new HttpClientHandler
    {
        AllowAutoRedirect = false, UseProxy = false, UseCookies = false
    }) { Timeout = TimeSpan.FromSeconds(2), MaxResponseContentBufferSize = 128 * 1024 };

    [STAThread]
    private static int Main(string[] args)
    {
        if (args is ["--bridge-self-test"]) return BridgeSelfTest.Run().GetAwaiter().GetResult();
        if (args is ["--serve-only", var raw] && int.TryParse(raw, out var port) && port is >= 1024 and <= 65535)
        {
            using var testHost = CreateHost(port);
            testHost.Run();
            return 0;
        }
        if (args is ["--serve-lan-only", var portText, var ipText] && int.TryParse(portText, out var lanPort) && lanPort is >= 1024 and <= 65535)
        {
            var endpoint = LanEndpoint.Available().FirstOrDefault(candidate => candidate.Address.ToString() == ipText);
            if (endpoint is null) return 2;
            using var lanTestHost = CreateHost(lanPort, endpoint);
            lanTestHost.Run();
            return 0;
        }
        if (args is ["--serve-wifi-test", var testPort, var testIp, var backendPort, var outputDir] &&
            int.TryParse(testPort,out var securePort) && securePort is >= 1024 and <= 65535 &&
            int.TryParse(backendPort,out var testBackend) && testBackend is >= 1024 and <= 65535)
        {
            var endpoint = LanEndpoint.Available().FirstOrDefault(candidate => candidate.Address.ToString() == testIp);
            if (endpoint is null) return 2;
            var (certificate, root) = WifiCertificate.Create(endpoint.Address);
            using (certificate)
            {
                var wifi = new WifiAccess(testBackend,Path.Combine(outputDir,"sessions.json"));
                using var wifiTestHost = CreateHost(securePort,endpoint,certificate,wifi);
                wifiTestHost.StartAsync().GetAwaiter().GetResult();
                File.WriteAllBytes(Path.Combine(outputDir,"root.cer"),root);
                File.WriteAllBytes(Path.Combine(outputDir,"leaf.cer"),certificate.Export(X509ContentType.Cert));
                File.WriteAllText(Path.Combine(outputDir,"pair.txt"),wifi.NewCode());
                wifiTestHost.WaitForShutdown();
            }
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

    internal static IHost CreateHost(int port, LanEndpoint? lan = null, X509Certificate2? certificate = null, WifiAccess? wifi = null)
    {
        if ((wifi is null) != (certificate is null) || (wifi is not null && lan is null))
            throw new InvalidOperationException("Paired Wi-Fi requires a separate private HTTPS listener.");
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
        if (wifi is not null)
            assets["/index.html"] = Encoding.UTF8.GetBytes(Encoding.UTF8.GetString(assets["/index.html"]).Replace("<html lang=\"en\">", "<html lang=\"en\" data-paired-wifi>"));
        return new HostBuilder().ConfigureLogging(logging => logging.ClearProviders()).ConfigureWebHost(builder =>
        {
            builder.UseKestrel(server =>
            {
                server.Listen(lan?.Address ?? IPAddress.Loopback, port, listener => { if (certificate is not null) listener.UseHttps(certificate); });
                server.AddServerHeader = false;
            });
            builder.Configure(app => app.Run(async context =>
            {
                var response = context.Response;
                if (context.Request.Host.Host != (lan?.Address.ToString() ?? "127.0.0.1") || context.Request.Host.Port != port ||
                    (lan is not null && (!lan.Address.Equals(context.Connection.LocalIpAddress) || !lan.Accepts(context.Connection.RemoteIpAddress))))
                {
                    response.StatusCode = 403;
                    return;
                }
                var wifiOrigin = wifi is null ? null : $"https://{lan!.Address}:{port}";
                if (wifi is not null && !await wifi.AuthenticateAsync(context,wifiOrigin!)) return;
                if (wifi is not null && context.Request.Path.Value?.StartsWith(WifiAccess.Prefix, StringComparison.Ordinal) == true)
                {
                    await wifi.ModelAsync(context,wifiOrigin!);
                    return;
                }
                if (context.Request.Path.Value?.StartsWith(StorytellerBridge.Prefix, StringComparison.Ordinal) == true)
                {
                    if (lan is not null && wifi is null) { response.StatusCode = 404; return; }
                    if (wifi is not null) WifiAccess.LimitBody(context,128 * 1024);
                    await Bridge.HandleAsync(context, port, wifiOrigin);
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
                response.Headers["X-Frame-Options"] = "DENY";
                if (lan is null && context.Request.Path == HealthPath)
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
            return result.IsSuccessStatusCode &&
                result.Content.ReadAsStringAsync().GetAwaiter().GetResult() == Identity;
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
    private readonly ToolStripMenuItem lanMenu = new("Share on local network");
    private readonly ToolStripMenuItem wifiMenu = new("Full access on Wi-Fi");
    private IHost? wifiHost;
    private LanEndpoint? wifiEndpoint;
    private WifiAccess? wifiAccess;
    private X509Certificate2? wifiCertificate;
    private string? wifiRootPath;
    private int wifiLlamaPort = 9931;
    private IHost? lanHost;
    private LanEndpoint? lanEndpoint;
    private bool checking;
    private bool disposed;
    private const string LemonadeUrl = "http://127.0.0.1:13305/";

    internal ChronicleTray(bool openOnStart)
    {
        artwork = MakeIcon();
        menu.Items.Add("Open ChronicleDesk", null, (_, _) => Program.Open(Program.Url));
        menu.Items.Add(lanMenu);
        lanMenu.DropDownOpening += (_, _) => RenderLanMenu();
        RenderLanMenu();
        menu.Items.Add(wifiMenu);
        wifiMenu.DropDownOpening += (_, _) => RenderWifiMenu();
        RenderWifiMenu();
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(status);
        menu.Items.Add("Open Lemonade", null, (_, _) => Program.Open(LemonadeUrl));
        menu.Items.Add(ApiKeyMenu());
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

    private void RenderLanMenu()
    {
        foreach (ToolStripItem item in lanMenu.DropDownItems.Cast<ToolStripItem>().ToArray()) item.Dispose();
        if (lanEndpoint is { } active)
        {
            var url = active.Url(Program.Port);
            lanMenu.DropDownItems.Add(new ToolStripMenuItem(url) { Enabled = false });
            lanMenu.DropDownItems.Add("Copy LAN address", null, (_, _) =>
            {
                try { Clipboard.SetText(url); }
                catch (ExternalException) { MessageBox.Show("Copy this address: " + url, "ChronicleDesk"); }
            });
            lanMenu.DropDownItems.Add("Stop LAN sharing", null, (_, _) => StopLan());
            return;
        }
        try
        {
            foreach (var endpoint in LanEndpoint.Available())
                lanMenu.DropDownItems.Add($"Share on {endpoint.Name} ({endpoint.Address})", null, (_, _) => StartLan(endpoint));
        }
        catch (NetworkInformationException) { }
        if (lanMenu.DropDownItems.Count == 0)
            lanMenu.DropDownItems.Add(new ToolStripMenuItem("No private IPv4 address found") { Enabled = false });
    }

    private void StartLan(LanEndpoint endpoint)
    {
        if (lanHost is not null) return;
        var url = endpoint.Url(Program.Port);
        if (MessageBox.Show("Share the guest page at " + url + " until sharing stops or ChronicleDesk quits? " +
            "Enable only on a trusted private network. The page uses HTTP; no AI bridge or saved tables are served. " +
            "If Windows Firewall asks, allow Private networks only.", "Share ChronicleDesk on LAN",
            MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
        IHost? candidate = null;
        try
        {
            candidate = Program.CreateHost(Program.Port, endpoint);
            candidate.StartAsync().GetAwaiter().GetResult();
            lanEndpoint = endpoint;
            lanHost = candidate;
            lanMenu.Text = "LAN sharing on (" + endpoint.Address + ")";
        }
        catch (Exception ex) when (ex is IOException or System.Net.Sockets.SocketException)
        {
            candidate?.Dispose();
            MessageBox.Show("The LAN address or port is unavailable. Check your connection and try again. Local play is still available.",
                "ChronicleDesk", MessageBoxButtons.OK, MessageBoxIcon.Warning);
        }
    }

    private void StopLan()
    {
        if (lanHost is null) return;
        using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(2));
        try { lanHost.StopAsync(stop.Token).GetAwaiter().GetResult(); }
        catch (OperationCanceledException) { }
        finally
        {
            lanHost.Dispose();
            lanHost = null;
            lanEndpoint = null;
            lanMenu.Text = "Share on local network";
        }
    }

    private void RenderWifiMenu()
    {
        foreach (ToolStripItem item in wifiMenu.DropDownItems.Cast<ToolStripItem>().ToArray()) item.Dispose();
        if (wifiEndpoint is { } active && wifiAccess is { } access)
        {
            var url = $"https://{active.Address}:{Program.WifiPort}/";
            wifiMenu.DropDownItems.Add(new ToolStripMenuItem(url) { Enabled = false });
            wifiMenu.DropDownItems.Add("Copy HTTPS address", null, (_, _) => CopyWifiText(url));
            wifiMenu.DropDownItems.Add("Show public certificate file", null, (_, _) => {
                if (wifiRootPath is { } path)
                    Process.Start(new ProcessStartInfo("explorer.exe") { Arguments = "/select,\"" + path + "\"" });
            });
            wifiMenu.DropDownItems.Add("Copy one-time pairing code", null, (_, _) => CopyWifiText(access.NewCode()));
            wifiMenu.DropDownItems.Add("Forget all paired browsers", null, (_, _) => {
                if (MessageBox.Show("Sign every Wi-Fi browser out of ChronicleDesk?", "ChronicleDesk", MessageBoxButtons.YesNo) == DialogResult.Yes)
                {
                    try { access.Revoke(); }
                    catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                    { MessageBox.Show("The paired-browser list could not be saved. Stop Wi-Fi access and check Windows permissions before using it again.", "ChronicleDesk"); }
                }
            });
            wifiMenu.DropDownItems.Add("Stop full Wi-Fi access", null, (_, _) => StopWifi());
            return;
        }
        try
        {
            foreach (var endpoint in LanEndpoint.Available())
                wifiMenu.DropDownItems.Add($"Enable on {endpoint.Name} ({endpoint.Address})", null, (_, _) => StartWifi(endpoint));
        }
        catch (NetworkInformationException) { }
        if (wifiMenu.DropDownItems.Count == 0)
            wifiMenu.DropDownItems.Add(new ToolStripMenuItem("No private IPv4 address found") { Enabled = false });
    }

    private static void CopyWifiText(string value)
    {
        try { Clipboard.SetText(value); }
        catch (ExternalException) { MessageBox.Show("Copy this value: " + value, "ChronicleDesk"); }
    }

    private void StartWifi(LanEndpoint endpoint)
    {
        if (wifiHost is not null) return;
        using var form = new Form {
            Text = "Full access on Wi-Fi", StartPosition = FormStartPosition.CenterScreen, FormBorderStyle = FormBorderStyle.FixedDialog,
            ClientSize = new Size(460, 185), MaximizeBox = false, MinimizeBox = false, TopMost = true
        };
        var intro = new Label { Location = new Point(14,12), Size = new Size(430,80),
            Text = "Pair only your own devices or people you trust with this PC's model access. This shares the full app on a private HTTPS address. Transfer the public ChronicleDesk certificate to the device before pairing. If Windows Firewall asks, allow Private networks only." };
        var caption = new Label { Location = new Point(14,101), Text = "llama.cpp port", AutoSize = true };
        var llamaPort = new NumericUpDown { Location = new Point(130,98), Minimum = 1024, Maximum = 65535, Value = wifiLlamaPort, Width = 90 };
        var ok = new Button { Location = new Point(280,142), Text = "Enable", DialogResult = DialogResult.OK };
        var cancel = new Button { Location = new Point(366,142), Text = "Cancel", DialogResult = DialogResult.Cancel };
        form.Controls.AddRange([intro,caption,llamaPort,ok,cancel]);
        form.AcceptButton = ok;
        form.CancelButton = cancel;
        if (form.ShowDialog() != DialogResult.OK) return;
        IHost? candidate = null;
        X509Certificate2? certificate = null;
        try
        {
            var (leaf, rootPath) = WifiCertificate.LoadOrCreate(endpoint.Address);
            certificate = leaf;
            var access = new WifiAccess((int)llamaPort.Value,Path.ChangeExtension(rootPath,".sessions.json"));
            candidate = Program.CreateHost(Program.WifiPort,endpoint,certificate,access);
            candidate.StartAsync().GetAwaiter().GetResult();
            wifiEndpoint = endpoint;
            wifiHost = candidate;
            wifiCertificate = certificate;
            wifiAccess = access;
            wifiRootPath = rootPath;
            wifiLlamaPort = (int)llamaPort.Value;
            wifiMenu.Text = "Full Wi-Fi access on (" + endpoint.Address + ")";
            MessageBox.Show($"HTTPS address: https://{endpoint.Address}:{Program.WifiPort}/\n\nUse the tray menu to find the public certificate, copy the address, and generate a one-use code after your device trusts the certificate.", "ChronicleDesk");
        }
        catch (Exception ex) when (ex is IOException or System.Net.Sockets.SocketException or CryptographicException or UnauthorizedAccessException or InvalidOperationException)
        {
            candidate?.Dispose();
            certificate?.Dispose();
            MessageBox.Show("Could not start the private HTTPS listener. Check your Windows certificate store and that port " + Program.WifiPort + " is free. Local play is unaffected.", "ChronicleDesk");
        }
    }

    private void StopWifi()
    {
        if (wifiHost is null) return;
        using var stop = new CancellationTokenSource(TimeSpan.FromSeconds(2));
        try { wifiHost.StopAsync(stop.Token).GetAwaiter().GetResult(); }
        catch (OperationCanceledException) { }
        finally
        {
            wifiHost.Dispose();
            wifiCertificate?.Dispose();
            wifiHost = null;
            wifiCertificate = null;
            wifiAccess = null;
            wifiEndpoint = null;
            wifiRootPath = null;
            wifiMenu.Text = "Full access on Wi-Fi";
        }
    }

    private static ToolStripMenuItem ApiKeyMenu()
    {
        var keys = new ToolStripMenuItem("API keys");
        foreach (var (provider, label) in new[] { ("openai", "OpenAI"), ("anthropic", "Anthropic") })
        {
            var submenu = new ToolStripMenuItem(label);
            var set = new ToolStripMenuItem("Set or replace key...");
            var remove = new ToolStripMenuItem("Remove key...");
            set.Click += (_, _) => ShowKeyDialog(provider, label);
            remove.Click += (_, _) =>
            {
                if (MessageBox.Show("Remove the stored " + label + " API key from Windows Credential Manager?", "ChronicleDesk",
                    MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
                try { Program.ApiKeys.Remove(provider); }
                catch (System.ComponentModel.Win32Exception)
                { MessageBox.Show("Windows could not remove this key.", "ChronicleDesk", MessageBoxButtons.OK, MessageBoxIcon.Warning); }
            };
            submenu.DropDownOpening += (_, _) =>
            {
                try { remove.Enabled = !string.IsNullOrEmpty(Program.ApiKeys.Get(provider)); }
                catch (System.ComponentModel.Win32Exception) { remove.Enabled = false; }
            };
            submenu.DropDownItems.Add(set);
            submenu.DropDownItems.Add(remove);
            keys.DropDownItems.Add(submenu);
        }
        return keys;
    }

    private static void ShowKeyDialog(string provider, string label)
    {
        using var form = new Form
        {
            Text = label + " API key", StartPosition = FormStartPosition.CenterScreen, FormBorderStyle = FormBorderStyle.FixedDialog,
            ClientSize = new Size(420, 136), MinimizeBox = false, MaximizeBox = false, TopMost = true, ShowInTaskbar = true
        };
        var description = new Label {
            Text = "Paste the API key. It is stored in this Windows account and is never sent to the browser.",
            Location = new Point(14, 12), Size = new Size(390, 38)
        };
        var key = new TextBox { UseSystemPasswordChar = true, MaxLength = 1024, Location = new Point(14, 57), Width = 390 };
        var save = new Button { Text = "Save", Location = new Point(242, 95), Width = 76 };
        var cancel = new Button { Text = "Cancel", DialogResult = DialogResult.Cancel, Location = new Point(328, 95), Width = 76 };
        save.Click += (_, _) =>
        {
            var value = key.Text.Trim();
            if (!ProviderCredentials.IsValidKey(value))
            {
                MessageBox.Show(form, "The key format is not recognized. Paste only the API key.", "ChronicleDesk",
                    MessageBoxButtons.OK, MessageBoxIcon.Warning);
                key.Focus();
                return;
            }
            try { Program.ApiKeys.Set(provider, value); }
            catch (Exception error) when (error is ArgumentException or System.ComponentModel.Win32Exception)
            {
                MessageBox.Show(form, "Windows could not store this API key.", "ChronicleDesk", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            key.Clear();
            form.DialogResult = DialogResult.OK;
            form.Close();
        };
        form.CancelButton = cancel;
        form.AcceptButton = save;
        form.Controls.AddRange([description, key, save, cancel]);
        form.Shown += (_, _) => key.Focus();
        try { form.ShowDialog(); }
        finally { key.Clear(); }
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
        StopLan();
        StopWifi();
        icon.Visible = false;
        base.ExitThreadCore();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing && !disposed)
        {
            disposed = true;
            lifetime.Cancel();
            StopLan();
            StopWifi();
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
