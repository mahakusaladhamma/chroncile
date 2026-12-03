using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Http;

internal static class BridgeSelfTest
{
    internal static async Task<int> Run()
    {
        try
        {
            using var provider = new MockProvider();
            using var client = new HttpClient(provider);
            var bridge = new StorytellerBridge(new MockCredentials(), client);
            var status = await Send(bridge, "/api/storyteller/status");
            Require(status.Code == 200 && JsonDocument.Parse(status.Body).RootElement.GetProperty("openai").GetBoolean());
            Require(provider.Count == 0 && !status.Body.Contains(MockCredentials.FakeKey));
            var badSite = await Send(bridge, "/api/storyteller/status", site: "cross-site");
            Require(badSite.Code == 403 && provider.Count == 0);
            var missingHeader = await Send(bridge, "/api/storyteller/status", header: false);
            Require(missingHeader.Code == 403 && provider.Count == 0);

            var models = await Send(bridge, "/api/storyteller/openai/models?downloaded=true");
            Require(models.Code == 200 && models.Body.Contains("gpt-4.1-mini") && !models.Body.Contains("whisper-1") && provider.Count == 1);
            models = await Send(bridge, "/api/storyteller/anthropic/models?downloaded=true");
            Require(models.Code == 200 && models.Body.Contains("claude-sonnet-4-5") && !models.Body.Contains("unknown") && provider.Count == 2);

            const string system = "Output JSON only.";
            var prompt = JsonSerializer.Serialize(new
            {
                model = "gpt-4.1-mini", max_tokens = 4096, stream = false, response_format = new { type = "json_object" },
                messages = new[] { new { role = "system", content = system }, new { role = "user", content = "I wait." } }
            });
            var noOrigin = await Send(bridge, "/api/storyteller/openai/chat/completions", prompt, origin: null);
            Require(noOrigin.Code == 403 && provider.Count == 2);
            var badMedia = await Send(bridge, "/api/storyteller/openai/chat/completions", prompt, contentType: "text/plain");
            Require(badMedia.Code == 415 && provider.Count == 2);
            var badInput = await Send(bridge, "/api/storyteller/openai/chat/completions", prompt[..^1] + ",\"tools\":[]}");
            Require(badInput.Code == 400 && provider.Count == 2);
            var oversized = await Send(bridge, "/api/storyteller/openai/chat/completions", new string('x', 129 * 1024));
            Require(oversized.Code == 413 && provider.Count == 2);
            var output = await Send(bridge, "/api/storyteller/openai/chat/completions", prompt);
            Require(output.Code == 200 && output.Body.Contains("Waits.") && provider.Count == 3);
            // Cloud upstream response normalization never echoes headers or raw error bodies.
            output = await Send(bridge, "/api/storyteller/anthropic/chat/completions", prompt.Replace("gpt-4.1-mini", "claude-sonnet-4-5"));
            Require(output.Code == 200 && output.Body.Contains("Waits.") && !output.Body.Contains("private thinking") && provider.Count == 4);
            provider.Reject = true;
            output = await Send(bridge, "/api/storyteller/openai/chat/completions", prompt);
            Require(output.Code == 401 && !output.Body.Contains(MockCredentials.FakeKey) && provider.Count == 5);
            return 0;
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error);
            return 1;
        }
    }

    private static void Require(bool ok, [System.Runtime.CompilerServices.CallerArgumentExpression(nameof(ok))] string? expression = null)
    {
        if (!ok) throw new InvalidOperationException("Failed bridge self-test: " + expression);
    }

    private static async Task<(int Code, string Body)> Send(StorytellerBridge bridge, string route, string? json = null,
        string? origin = "http://127.0.0.1:4173", string site = "same-origin", bool header = true, string contentType = "application/json")
    {
        var ctx = new DefaultHttpContext();
        var request = ctx.Request;
        request.Host = new HostString("127.0.0.1", 4173);
        request.Headers["Sec-Fetch-Site"] = site;
        if (header) request.Headers["X-ChronicleDesk-Bridge"] = "1";
        if (origin is not null) request.Headers.Origin = origin;
        request.Method = json is null ? "GET" : "POST";
        var parts = route.Split('?');
        request.Path = parts[0];
        if (parts.Length > 1) request.QueryString = new QueryString("?" + parts[1]);
        if (json is not null)
        {
            var bytes = Encoding.UTF8.GetBytes(json);
            request.Body = new MemoryStream(bytes);
            request.ContentLength = bytes.Length;
            request.ContentType = contentType;
        }
        using var response = new MemoryStream();
        ctx.Response.Body = response;
        await bridge.HandleAsync(ctx, 4173);
        return (ctx.Response.StatusCode, Encoding.UTF8.GetString(response.ToArray()));
    }

    private sealed class MockCredentials : IProviderCredentials
    {
        internal const string FakeKey = "mock-placeholder-key";
        public string? Get(string provider) => FakeKey;
    }

    private sealed class MockProvider : HttpMessageHandler
    {
        internal int Count;
        internal bool Reject;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken token)
        {
            Count++;
            var uri = request.RequestUri!;
            bool openai = uri.Host == "api.openai.com";
            Require(uri.Scheme == "https" && (openai || uri.Host == "api.anthropic.com"));
            if (openai) Require(request.Headers.Authorization?.Parameter == MockCredentials.FakeKey);
            else Require(request.Headers.GetValues("x-api-key").Single() == MockCredentials.FakeKey &&
                request.Headers.GetValues("anthropic-version").Single() == "2023-06-01");
            if (Reject) return Response("{\"private\":\"" + MockCredentials.FakeKey + "\"}", HttpStatusCode.Unauthorized);
            if (request.Method == HttpMethod.Get)
            {
                Require(uri.PathAndQuery == "/v1/models");
                return Response(openai ? """{"data":[{"id":"gpt-4.1-mini"},{"id":"whisper-1"}]}""" :
                    """{"data":[{"id":"claude-sonnet-4-5"},{"id":"unknown"}]}""");
            }
            Require(request.Method == HttpMethod.Post && uri.PathAndQuery == (openai ? "/v1/chat/completions" : "/v1/messages"));
            using var payload = JsonDocument.Parse(await request.Content!.ReadAsStringAsync(token));
            var body = payload.RootElement;
            Require(body.GetProperty(openai ? "max_completion_tokens" : "max_tokens").GetInt32() == 4096 && !body.TryGetProperty("tools", out _));
            Require(body.GetProperty("messages").GetArrayLength() == (openai ? 2 : 1));
            if (!openai) Require(body.GetProperty("system").GetString() == "Output JSON only." && !body.TryGetProperty("response_format", out _));
            return Response(openai ? """{"choices":[{"finish_reason":"stop","message":{"content":"Waits."}}]}""" :
                """{"stop_reason":"end_turn","content":[{"type":"thinking","thinking":"private thinking"},{"type":"text","text":"Waits."}]}""");
        }
        private static HttpResponseMessage Response(string text, HttpStatusCode status = HttpStatusCode.OK) => new(status)
        { Content = new StringContent(text, Encoding.UTF8, "application/json") };
    }
}
