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

internal interface IProviderCredentials
{
    string? Get(string provider);
    bool Has(string provider) => Get(provider) is not null;
}

// Platform-neutral part of the desktop app: the loopback web server, the bridge and the test modes.
// Program.cs (Windows tray) and unix/UnixProgram.cs (macOS and Linux) add Main, ApiKeys and Open.
internal static partial class Program
{
    internal const int Port = 4173;
    internal const int WifiPort = 4443;
    internal const string Url = "http://127.0.0.1:4173/";
    internal const string HealthPath = "/__chronicle_health";
    internal const string Identity = "ChronicleDesk/2";
    internal static readonly HttpClient Loopback = new(new HttpClientHandler
    {
        AllowAutoRedirect = false, UseProxy = false, UseCookies = false
    }) { Timeout = TimeSpan.FromSeconds(2), MaxResponseContentBufferSize = 128 * 1024 };
    private static StorytellerBridge? bridge;
    private static StorytellerBridge Bridge => bridge ??= new(ApiKeys);

    /// <summary>Runs the headless modes the smoke tests use. Returns null for a normal start.</summary>
    internal static int? RunTestMode(string[] args)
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
        return null;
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
                var devPlayer = (context.Request.Path == "/" || context.Request.Path == "/index.html") &&
                    context.Request.Query["dev-player"] == "1";
                response.Headers["X-Frame-Options"] = devPlayer ? "SAMEORIGIN" : "DENY";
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
}
