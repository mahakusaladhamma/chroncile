using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;

internal sealed class WifiAccess(int llamaPort, string? sessionFile = null)
{
    internal const string Prefix = "/api/wifi-model/";
    private const string Cookie = "__Host-ChronicleDesk-Wifi";
    private const string PairPath = "/__wifi_pair";
    private const int RequestMax = 192 * 1024, ReplyMax = 4 * 1024 * 1024;
    private readonly object gate = new();
    private readonly Dictionary<string,DateTimeOffset> sessions = LoadSessions(sessionFile);
    private string? pairCode;
    private DateTimeOffset expires;
    private readonly SemaphoreSlim modelSlot = new(1);
    private static readonly HttpClient Models = new(new HttpClientHandler
    {
        AllowAutoRedirect = false, UseProxy = false, UseCookies = false
    }) { Timeout = Timeout.InfiniteTimeSpan };
    private static readonly HashSet<string> RequestFields = new(StringComparer.Ordinal)
    {
        "model","messages","stream","max_tokens","temperature","top_p","top_k","min_p","seed",
        "frequency_penalty","presence_penalty","repeat_penalty","enable_thinking","chat_template_kwargs","response_format"
    };

    private static string TokenHash(string token) =>
        Convert.ToHexString(SHA256.HashData(System.Text.Encoding.ASCII.GetBytes(token)));

    private static Dictionary<string,DateTimeOffset> LoadSessions(string? file)
    {
        if (file is null || !File.Exists(file) || new FileInfo(file).Length > 4096) return new(StringComparer.Ordinal);
        try
        {
            var now = DateTimeOffset.UtcNow;
            return (JsonSerializer.Deserialize<Dictionary<string,DateTimeOffset>>(File.ReadAllText(file)) ?? [])
                .Where(e => e.Key.Length == 64 && e.Key.All(Uri.IsHexDigit) && e.Value > now && e.Value <= now.AddDays(7))
                .OrderByDescending(e => e.Value).Take(8).ToDictionary(e => e.Key,e => e.Value,StringComparer.Ordinal);
        }
        catch (JsonException) { return new(StringComparer.Ordinal); }
    }

    private void SaveSessions()
    {
        if (sessionFile is null) return;
        var temp = sessionFile + ".new";
        File.WriteAllText(temp,JsonSerializer.Serialize(sessions));
        File.Move(temp,sessionFile,true);
    }

    internal void Revoke() { lock (gate) { sessions.Clear(); pairCode = null; SaveSessions(); } }

    internal string NewCode()
    {
        lock (gate)
        {
            pairCode = Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
            expires = DateTimeOffset.UtcNow.AddMinutes(10);
            return pairCode;
        }
    }

    internal static void LimitBody(HttpContext context, long size)
    {
        var feature = context.Features.Get<IHttpMaxRequestBodySizeFeature>();
        if (feature is { IsReadOnly: false }) feature.MaxRequestBodySize = size;
    }

    internal async Task<bool> AuthenticateAsync(HttpContext context, string origin)
    {
        var request = context.Request;
        var response = context.Response;
        response.Headers.CacheControl = "no-store";
        response.Headers["Referrer-Policy"] = "no-referrer";
        response.Headers["X-Content-Type-Options"] = "nosniff";
        response.Headers["X-Frame-Options"] = "DENY";
        response.Headers["Cross-Origin-Resource-Policy"] = "same-origin";
        if (request.Path == PairPath && HttpMethods.IsPost(request.Method))
        {
            if (!SameOrigin(request,origin,true) || request.QueryString.HasValue ||
                request.ContentLength is not (>= 1 and <= 256) ||
                request.ContentType != "application/x-www-form-urlencoded")
            { response.StatusCode = 403; return false; }
            LimitBody(context,256);
            var fields = await request.ReadFormAsync(context.RequestAborted);
            var supplied = fields["code"].ToString().Trim().ToUpperInvariant();
            string? session = null;
            lock (gate)
            {
                if (pairCode is { } current && DateTimeOffset.UtcNow <= expires && supplied.Length == current.Length &&
                    CryptographicOperations.FixedTimeEquals(System.Text.Encoding.ASCII.GetBytes(current),System.Text.Encoding.ASCII.GetBytes(supplied)))
                {
                    pairCode = null;
                    if (sessions.Count >= 8) sessions.Remove(sessions.MinBy(e => e.Value).Key);
                    session = Convert.ToHexString(RandomNumberGenerator.GetBytes(32));
                    var hash = TokenHash(session);
                    sessions.Add(hash,DateTimeOffset.UtcNow.AddDays(7));
                    try { SaveSessions(); }
                    catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                    { sessions.Remove(hash); response.StatusCode = 503; return false; }
                }
            }
            if (session is not null)
            {
                response.Cookies.Append(Cookie,session,new CookieOptions { Secure = true, HttpOnly = true, SameSite = SameSiteMode.Strict, Path = "/", MaxAge = TimeSpan.FromDays(7) });
                response.StatusCode = 303;
                response.Headers.Location = "/";
                return false;
            }
            await PairingPage(response,true);
            return false;
        }
        var authorized = false;
        if (request.Cookies.TryGetValue(Cookie,out var token) && token.Length == 64 && token.All(Uri.IsHexDigit))
            lock (gate) authorized = sessions.TryGetValue(TokenHash(token),out var deadline) && deadline > DateTimeOffset.UtcNow;
        if (authorized) return true;
        if (request.Path == "/" && HttpMethods.IsGet(request.Method)) await PairingPage(response,false);
        else response.StatusCode = 401;
        return false;
    }

    internal static bool SameOrigin(HttpRequest request, string origin, bool requireOrigin) =>
        request.Headers["Sec-Fetch-Site"] == "same-origin" &&
        (requireOrigin ? request.Headers.Origin == origin : request.Headers.Origin.Count == 0 || request.Headers.Origin == origin);

    private static async Task PairingPage(HttpResponse response, bool failed)
    {
        response.ContentType = "text/html; charset=utf-8";
        // A no-referrer form navigation can replace Origin with null. Keep origin for the same-site form only.
        response.Headers["Referrer-Policy"] = "same-origin";
        response.Headers["Content-Security-Policy"] = "default-src 'none'; form-action 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'";
        var error = failed ? "<p role=\"alert\">That code is invalid or expired. Generate a new one in the Windows tray.</p>" : "";
        await response.WriteAsync("""
          <!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
          <title>Pair ChronicleDesk</title><style>:root{color-scheme:light dark}body{font:1.1rem system-ui;max-width:28rem;margin:10vh auto;padding:1rem}input,button{box-sizing:border-box;font:inherit;padding:.6rem;margin:.5rem 0;width:100%}</style>
          <h1>Pair this browser</h1><p>In the ChronicleDesk Windows tray, choose <b>Full access on Wi-Fi → Copy one-time pairing code</b>.</p>
          """ + error + """
          <form method="post" action="/__wifi_pair"><label for="code">Pairing code</label>
          <input id="code" name="code" type="password" maxlength="32" minlength="32" required autocomplete="off">
          <button>Pair this browser</button></form></html>
          """);
    }

    internal async Task ModelAsync(HttpContext context, string origin)
    {
        var request = context.Request;
        var response = context.Response;
        var parts = request.Path.Value![Prefix.Length..].Split('/');
        if (parts.Length < 3 || parts[0] is not ("local" or "llamacpp") || parts[1] != "v1")
        { response.StatusCode = 404; return; }
        var models = parts is [_, _, "models"];
        var chat = parts is [_, _, "chat", "completions"];
        if (!models && !chat) { response.StatusCode = 404; return; }
        if (!SameOrigin(request,origin,chat) || request.Headers["X-ChronicleDesk-Bridge"] != "1")
        { response.StatusCode = 403; return; }
        if (models ? !HttpMethods.IsGet(request.Method) : !HttpMethods.IsPost(request.Method))
        { response.StatusCode = 405; return; }
        var lemonade = parts[0] == "local";
        if (request.QueryString.Value != (models && lemonade ? "?downloaded=true" : "") &&
            (request.QueryString.HasValue || (models && lemonade)))
        { response.StatusCode = 400; return; }
        if (chat && (request.ContentLength > RequestMax ||
            !MediaTypeHeaderValue.TryParse(request.ContentType,out var type) || type.MediaType != "application/json"))
        { response.StatusCode = 400; return; }
        if (chat && !modelSlot.Wait(0)) { response.StatusCode = 429; return; }
        using var cancel = CancellationTokenSource.CreateLinkedTokenSource(context.RequestAborted);
        cancel.CancelAfter(TimeSpan.FromSeconds(175));
        try
        {
            var path = models ? "models" + (lemonade ? "?downloaded=true" : "") : "chat/completions";
            using var upstream = new HttpRequestMessage(models ? HttpMethod.Get : HttpMethod.Post,
                $"http://127.0.0.1:{(lemonade ? 13305 : llamaPort)}/v1/{path}");
            if (chat)
            {
                LimitBody(context,RequestMax);
                using var input = await JsonDocument.ParseAsync(request.Body,new JsonDocumentOptions { MaxDepth = 12 },cancel.Token);
                var root = input.RootElement;
                if (root.ValueKind != JsonValueKind.Object || root.EnumerateObject().Any(p => !RequestFields.Contains(p.Name)) ||
                    !root.TryGetProperty("model",out var model) || model.ValueKind != JsonValueKind.String || model.GetString()?.Length is not (>= 1 and <= 160) ||
                    !root.TryGetProperty("max_tokens",out var tokens) || tokens.ValueKind != JsonValueKind.Number || !tokens.TryGetInt32(out var count) || count is < 1 or > 16384 ||
                    !root.TryGetProperty("messages",out var messages) || messages.ValueKind != JsonValueKind.Array || messages.GetArrayLength() is < 1 or > 2 ||
                    messages.EnumerateArray().Any(m => m.ValueKind != JsonValueKind.Object || m.EnumerateObject().Count() != 2 ||
                        !m.TryGetProperty("role",out var role) || role.ValueKind != JsonValueKind.String || role.GetString() is not ("user" or "system") ||
                        !m.TryGetProperty("content",out var content) || content.ValueKind != JsonValueKind.String))
                { response.StatusCode = 400; return; }
                upstream.Content = new StringContent(root.GetRawText(),System.Text.Encoding.UTF8,"application/json");
            }
            using var result = await Models.SendAsync(upstream,HttpCompletionOption.ResponseHeadersRead,cancel.Token);
            if (!result.IsSuccessStatusCode)
            {
                response.StatusCode = (int)result.StatusCode is 401 or 403 or 404 or 429 or 503 ? (int)result.StatusCode : 502;
                return;
            }
            var media = result.Content.Headers.ContentType?.MediaType;
            if (media != "application/json" && (!chat || media != "text/event-stream"))
            { response.StatusCode = 502; return; }
            response.ContentType = media + "; charset=utf-8";
            using var inStream = await result.Content.ReadAsStreamAsync(cancel.Token);
            var buffer = new byte[8192];
            int total = 0, read;
            while ((read = await inStream.ReadAsync(buffer,cancel.Token)) > 0)
            {
                total += read;
                if (total > ReplyMax) { if (response.HasStarted) context.Abort(); else response.StatusCode = 502; return; }
                await response.Body.WriteAsync(buffer.AsMemory(0,read),cancel.Token);
                if (media == "text/event-stream") await response.Body.FlushAsync(cancel.Token);
            }
        }
        catch (Exception ex) when (ex is HttpRequestException or IOException or OperationCanceledException or JsonException or BadHttpRequestException)
        {
            if (response.HasStarted) context.Abort();
            else response.StatusCode = ex is JsonException ? 400 : ex is BadHttpRequestException bad ? bad.StatusCode : 503;
        }
        finally { if (chat) modelSlot.Release(); }
    }
}
