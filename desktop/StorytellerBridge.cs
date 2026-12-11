using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Http;

internal sealed partial class StorytellerBridge
{
    internal const string Prefix = "/api/storyteller/";
    private readonly HttpClient http;
    private readonly IProviderCredentials credentials;
    private const int RequestMax = 128 * 1024, ReplyMax = 512 * 1024;

    internal StorytellerBridge(IProviderCredentials credentials, HttpClient? http = null)
    {
        this.credentials = credentials;
        this.http = http ?? new HttpClient(new HttpClientHandler
        {
            AllowAutoRedirect = false, UseCookies = false, UseProxy = false
        }) { Timeout = TimeSpan.FromSeconds(110), MaxResponseContentBufferSize = ReplyMax };
    }

    private static readonly Dictionary<string, string> Roots = new(StringComparer.Ordinal)
    {
        ["openai"] = "https://api.openai.com/v1/", ["anthropic"] = "https://api.anthropic.com/v1/"
    };

    [GeneratedRegex(@"^(?:gpt-4(?:o|\.1)(?:-mini|-nano)?(?:-\d{4}-\d{2}-\d{2})?|gpt-5(?:\.[0-9]+)?(?:-mini|-nano)?(?:-\d{4}-\d{2}-\d{2})?)$",
        RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex OpenAiChat();
    [GeneratedRegex(@"^claude-(?:(?:3|3-5|3-7)-(?:haiku|sonnet|opus)|(?:haiku|sonnet|opus)-4(?:-[0-9]+)?)(?:-\d{8}|-latest)?$",
        RegexOptions.CultureInvariant | RegexOptions.NonBacktracking)]
    private static partial Regex AnthropicChat();

    private static bool ValidModel(string provider, string? id) =>
        id is { Length: > 0 and <= 100 } && (provider == "openai" ? OpenAiChat() : AnthropicChat()).IsMatch(id);

    internal Task HandleAsync(HttpContext context, int port, string? pairedOrigin = null) => HandleCoreAsync(context, port, pairedOrigin);

    private async Task HandleCoreAsync(HttpContext context, int port, string? pairedOrigin = null)
    {
        var request = context.Request;
        var response = context.Response;
        response.Headers.CacheControl = "no-store";
        response.Headers["X-Content-Type-Options"] = "nosniff";
        response.Headers["Cross-Origin-Resource-Policy"] = "same-origin";
        var exactOrigin = pairedOrigin ?? $"http://127.0.0.1:{port}";
        var exactHost = new Uri(exactOrigin).Authority;
        var origin = request.Headers.Origin;
        if (request.Host.Value != exactHost || request.Headers["Sec-Fetch-Site"] != "same-origin" ||
            request.Headers["X-ChronicleDesk-Bridge"] != "1" ||
            (origin.Count > 0 && origin != exactOrigin))
        {
            await Fail(response, 403, "Use the ChronicleDesk desktop app to access this bridge.");
            return;
        }

        string path = request.Path.Value ?? "";
        if (path == Prefix + "research/web" || path == Prefix + "research/rules")
        {
            await ResearchAsync(context, exactOrigin, path.EndsWith("/web", StringComparison.Ordinal));
            return;
        }
        if (path == Prefix + "status")
        {
            if (!HttpMethods.IsGet(request.Method)) { await Fail(response, 405, "Method not allowed."); return; }
            if (request.QueryString.HasValue) { await Fail(response, 400, "Unexpected query."); return; }
            await response.WriteAsJsonAsync(new { openai = Has("openai"), anthropic = Has("anthropic") }, request.HttpContext.RequestAborted);
            return;
        }
        var segments = path.StartsWith(Prefix, StringComparison.Ordinal) ? path[Prefix.Length..].Split('/') : [];
        if (segments.Length < 2 || !Roots.ContainsKey(segments[0]))
        {
            await Fail(response, 404, "Unknown provider route.");
            return;
        }
        var provider = segments[0];
        var models = segments is [_, "models"];
        var chat = segments is [_, "chat", "completions"];
        if (!models && !chat) { await Fail(response, 404, "Unknown provider route."); return; }
        if (models ? !HttpMethods.IsGet(request.Method) : !HttpMethods.IsPost(request.Method))
        { await Fail(response, 405, "Method not allowed."); return; }
        if (models ? request.QueryString.Value != "?downloaded=true" : request.QueryString.HasValue)
        { await Fail(response, 400, "Unexpected query."); return; }
        if (chat)
        {
            if (origin != exactOrigin) { await Fail(response, 403, "The request origin must match ChronicleDesk."); return; }
            if (!MediaTypeHeaderValue.TryParse(request.ContentType, out var type) ||
                !string.Equals(type.MediaType, "application/json", StringComparison.OrdinalIgnoreCase))
            { await Fail(response, 415, "Expected application/json."); return; }
            if (request.ContentLength > RequestMax)
            { await Fail(response, 413, "Request too large."); return; }
        }
        CancellationToken cancel = context.RequestAborted;
        try
        {
            byte[]? body = null;
            if (chat)
            {
                using var input = await ReadJson(request.Body, RequestMax, cancel);
                body = NormalizePrompt(input.RootElement, provider);
            }
            var key = credentials.Get(provider);
            if (string.IsNullOrEmpty(key))
            { await Fail(response, 401, "Set the provider key in the ChronicleDesk desktop app first (Windows tray, or k in the macOS/Linux terminal window)."); return; }

            using var upstream = new HttpRequestMessage(models ? HttpMethod.Get : HttpMethod.Post,
                new Uri(Roots[provider] + (models ? "models" : provider == "openai" ? "chat/completions" : "messages")));
            upstream.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/json"));
            if (provider == "openai") upstream.Headers.Authorization = new AuthenticationHeaderValue("Bearer", key);
            else
            {
                upstream.Headers.Add("x-api-key", key);
                upstream.Headers.Add("anthropic-version", "2023-06-01");
            }
            if (body is not null)
            {
                upstream.Content = new ByteArrayContent(body);
                upstream.Content.Headers.ContentType = new MediaTypeHeaderValue("application/json");
            }
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancel);
            timeout.CancelAfter(TimeSpan.FromSeconds(110));
            using var result = await http.SendAsync(upstream, HttpCompletionOption.ResponseHeadersRead, timeout.Token);
            if (!result.IsSuccessStatusCode)
            {
                var code = (int)result.StatusCode;
                await Fail(response, code switch { 401 or 403 => 401, 429 => 429, _ => 502 }, code switch
                {
                    401 or 403 => "The provider rejected the stored key or its permissions.",
                    429 => "The provider is rate-limiting requests or the account has insufficient quota.",
                    _ => "The provider rejected the request. Check model access and profile."
                });
                return;
            }
            if (result.Content.Headers.ContentLength > ReplyMax)
            { await Fail(response, 502, "Provider response was too large."); return; }
            using var output = await ReadJson(await result.Content.ReadAsStreamAsync(timeout.Token), ReplyMax, timeout.Token, 502);
            object payload = models ? NormalizeModels(output.RootElement, provider) : NormalizeReply(output.RootElement, provider);
            await response.WriteAsJsonAsync(payload, cancel);
        }
        catch (BridgeError error) { await Fail(response, error.Status, error.Message); }
        catch (OperationCanceledException) when (cancel.IsCancellationRequested) { }
        catch (OperationCanceledException) { if (!response.HasStarted) await Fail(response, 504, "The provider did not respond in time."); }
        catch (Exception error) when (error is HttpRequestException or JsonException or IOException or ArgumentException or FormatException or InvalidOperationException or System.ComponentModel.Win32Exception)
        { if (!response.HasStarted) await Fail(response, 502, "The provider response or connection was not usable."); }
    }

    private bool Has(string provider)
    {
        try { return credentials.Has(provider); }
        catch (System.ComponentModel.Win32Exception) { return false; }
    }

    private static async Task<JsonDocument> ReadJson(Stream stream, int limit, CancellationToken cancel, int errorStatus = 413)
    {
        using var buffer = new MemoryStream();
        var chunk = new byte[8192];
        while (true)
        {
            int read = await stream.ReadAsync(chunk, cancel);
            if (read == 0) break;
            if (buffer.Length + read > limit) throw new BridgeError(errorStatus, errorStatus == 413 ? "Request too large." : "Provider response was too large.");
            buffer.Write(chunk, 0, read);
        }
        try { return JsonDocument.Parse(buffer.ToArray(), new JsonDocumentOptions { MaxDepth = 24 }); }
        catch (JsonException) { throw new BridgeError(errorStatus == 413 ? 400 : 502, "Invalid JSON."); }
    }

    private static byte[] NormalizePrompt(JsonElement root, string provider)
    {
        if (root.ValueKind != JsonValueKind.Object) throw new BridgeError(400, "Invalid chat request.");
        var keys = new HashSet<string>(StringComparer.Ordinal);
        foreach (var item in root.EnumerateObject())
        {
            if (!keys.Add(item.Name) || item.Name is not ("model" or "messages" or "max_tokens" or "stream" or "response_format"))
                throw new BridgeError(400, "Unsupported chat request field.");
        }
        var model = ReadString(root, "model", 100, 400);
        if (!ValidModel(provider, model)) throw new BridgeError(400, "Unsupported text model.");
        if (!root.TryGetProperty("max_tokens", out var tokensElement) || tokensElement.ValueKind != JsonValueKind.Number ||
            !tokensElement.TryGetInt32(out int tokens) || tokens is < 128 or > 4096)
            throw new BridgeError(400, "Invalid completion budget.");
        if (root.TryGetProperty("stream", out var stream) && stream.ValueKind != JsonValueKind.False)
            throw new BridgeError(400, "Streaming is not supported.");
        if (root.TryGetProperty("response_format", out var format) &&
            (format.ValueKind != JsonValueKind.Object || format.EnumerateObject().Count() != 1 ||
            ReadString(format, "type", 20, 400) != "json_object"))
            throw new BridgeError(400, "Unsupported response format.");
        if (!root.TryGetProperty("messages", out var messages) || messages.ValueKind != JsonValueKind.Array || messages.GetArrayLength() != 2)
            throw new BridgeError(400, "Expected one system message and one user message.");
        string system = TextMessage(messages[0], "system", 28_000);
        string user = TextMessage(messages[1], "user", 90_000);
        if (provider == "openai")
            return JsonSerializer.SerializeToUtf8Bytes(new { model, max_completion_tokens = tokens, stream = false, response_format = new { type = "json_object" },
                messages = new[] { new { role = "system", content = system }, new { role = "user", content = user } } });
        return JsonSerializer.SerializeToUtf8Bytes(new { model, max_tokens = tokens, system, stream = false,
            messages = new[] { new { role = "user", content = user } } });
    }

    private static string TextMessage(JsonElement message, string role, int max)
    {
        if (message.ValueKind != JsonValueKind.Object || message.EnumerateObject().Count() != 2 ||
            ReadString(message, "role", 10, 400) != role) throw new BridgeError(400, "Invalid chat message.");
        return ReadString(message, "content", max, 400);
    }

    private static string ReadString(JsonElement json, string key, int max, int errorStatus)
    {
        if (json.ValueKind != JsonValueKind.Object || !json.TryGetProperty(key, out var node) ||
            node.ValueKind != JsonValueKind.String || node.GetString() is not { Length: > 0 } value || value.Length > max)
            throw new BridgeError(errorStatus, errorStatus == 400 ? "Invalid chat request." : "Malformed provider reply.");
        return value;
    }

    private static object NormalizeModels(JsonElement root, string provider)
    {
        if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("data", out var data) || data.ValueKind != JsonValueKind.Array)
            throw new BridgeError(502, "Malformed provider model list.");
        var ids = data.EnumerateArray().Where(item => item.ValueKind == JsonValueKind.Object &&
            item.TryGetProperty("id", out var id) && id.ValueKind == JsonValueKind.String)
            .Select(item => item.GetProperty("id").GetString()).Where(id => ValidModel(provider, id)).Distinct()
            .Order(StringComparer.Ordinal).Take(100).Select(id => new { id, downloaded = true, recipe = "llamacpp" }).ToArray();
        return new { data = ids };
    }

    private static object NormalizeReply(JsonElement root, string provider)
    {
        string content = "", finish;
        if (provider == "openai")
        {
            if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("choices", out var all) || all.ValueKind != JsonValueKind.Array ||
                all.GetArrayLength() != 1 || all[0].ValueKind != JsonValueKind.Object || !all[0].TryGetProperty("message", out var message) ||
                message.ValueKind != JsonValueKind.Object)
                throw new BridgeError(502, "Malformed provider reply.");
            finish = ReadString(all[0], "finish_reason", 40, 502) switch
            { "stop" => "stop", "length" => "length", "content_filter" => "content_filter", "tool_calls" or "function_call" => "tool_calls", _ => "content_filter" };
            if (message.TryGetProperty("refusal", out var refusal) && refusal.ValueKind == JsonValueKind.String) finish = "content_filter";
            if ((message.TryGetProperty("tool_calls", out var tools) && tools.ValueKind != JsonValueKind.Null) ||
                (message.TryGetProperty("function_call", out var call) && call.ValueKind != JsonValueKind.Null)) finish = "tool_calls";
            if (finish == "stop") content = ReadString(message, "content", 32_000, 502);
        }
        else
        {
            finish = ReadString(root, "stop_reason", 40, 502) switch
            { "end_turn" or "stop_sequence" => "stop", "max_tokens" => "length", "tool_use" => "tool_calls", _ => "content_filter" };
            if (finish == "stop")
            {
                if (!root.TryGetProperty("content", out var blocks) || blocks.ValueKind != JsonValueKind.Array)
                    throw new BridgeError(502, "Malformed provider reply.");
                var output = new StringBuilder();
                foreach (var block in blocks.EnumerateArray())
                {
                    var type = ReadString(block, "type", 48, 502);
                    if (type is "thinking" or "redacted_thinking") continue;
                    if (type != "text") throw new BridgeError(502, "Provider returned an unsupported content block.");
                    output.Append(ReadString(block, "text", 32_000, 502));
                    if (output.Length > 32_000) throw new BridgeError(502, "Provider text was too large.");
                }
                if (output.Length == 0) throw new BridgeError(502, "Provider returned no text.");
                content = output.ToString();
            }
        }
        return new { choices = new[] { new { finish_reason = finish, message = new { role = "assistant", content } } } };
    }

    private static Task Fail(HttpResponse response, int status, string message)
    {
        response.StatusCode = status;
        return response.WriteAsJsonAsync(new { error = new { message } });
    }

    private sealed class BridgeError(int status, string message) : Exception(message)
    {
        internal int Status { get; } = status;
    }
}
