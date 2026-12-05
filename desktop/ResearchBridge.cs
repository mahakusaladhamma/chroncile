using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Http;

internal sealed partial class StorytellerBridge
{
    private static readonly HttpClient ResearchHttp = new(new HttpClientHandler
    {
        AllowAutoRedirect = false, UseCookies = false, UseProxy = false
    }) { Timeout = TimeSpan.FromSeconds(12) };
    internal static string RuleFolder => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ChronicleDesk", "Rules");
    private record ResearchHit(string Title, string? Url, string Snippet);

    // Called only after the bridge's exact host and same-origin checks.
    private static async Task ResearchAsync(HttpContext ctx, string exactOrigin, bool web)
    {
        var q = ctx.Request;
        var r = ctx.Response;
        if (!HttpMethods.IsPost(q.Method)) { await Fail(r, 405, "Method not allowed."); return; }
        if (q.Headers.Origin != exactOrigin) { await Fail(r, 403, "Use the ChronicleDesk origin."); return; }
        if (q.QueryString.HasValue) { await Fail(r, 400, "Unexpected query string."); return; }
        if (!MediaTypeHeaderValue.TryParse(q.ContentType, out var type) ||
            !string.Equals(type.MediaType, "application/json", StringComparison.OrdinalIgnoreCase))
        { await Fail(r, 415, "Expected application/json."); return; }
        if (q.ContentLength > 1024) { await Fail(r, 413, "Query too large."); return; }
        TimeSpan limit = TimeSpan.FromSeconds(12);
        using var time = CancellationTokenSource.CreateLinkedTokenSource(ctx.RequestAborted);
        time.CancelAfter(limit);
        try
        {
            using var json = await ReadJson(q.Body, 1024, time.Token);
            var input = json.RootElement;
            if (input.ValueKind != JsonValueKind.Object || input.EnumerateObject().Count() != 1 ||
                !input.TryGetProperty("query", out var value) || value.ValueKind != JsonValueKind.String ||
                value.GetString() is not { Length: >= 3 and <= 160 } query || query != query.Trim() || query.Any(char.IsControl))
            { await Fail(r, 400, "Send one short, single-line search query."); return; }
            var hits = web ? await SearchWeb(query, time.Token) : await SearchRules(query, time.Token);
            await r.WriteAsJsonAsync(new { results = hits }, time.Token);
        }
        catch (BridgeError error) { if (!r.HasStarted) await Fail(r, error.Status, error.Message); }
        catch (OperationCanceledException) when (ctx.RequestAborted.IsCancellationRequested) { }
        catch (OperationCanceledException) { if (!r.HasStarted) await Fail(r, 504, "Research timed out."); }
        catch (Exception error) when (error is HttpRequestException or JsonException or IOException or UnauthorizedAccessException or System.Text.DecoderFallbackException)
        { if (!r.HasStarted) await Fail(r, 502, web ? "SearXNG is not reachable at 127.0.0.1:8888. Start the local search container first." : "The local rule sources could not be read."); }
    }

    private static async Task<List<ResearchHit>> SearchWeb(string query, CancellationToken token)
    {
        using var request = new HttpRequestMessage(HttpMethod.Post, "http://127.0.0.1:8888/search");
        request.Content = new FormUrlEncodedContent(new Dictionary<string, string> { ["q"] = query, ["format"] = "json", ["safesearch"] = "1" });
        using var upstream = await ResearchHttp.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, token);
        if (!upstream.IsSuccessStatusCode) throw new BridgeError(502, "SearXNG did not accept the search. Check its JSON search settings.");
        using var document = await ReadJson(await upstream.Content.ReadAsStreamAsync(token), 384 * 1024, token, 502);
        if (!document.RootElement.TryGetProperty("results", out var results) || results.ValueKind != JsonValueKind.Array)
            throw new BridgeError(502, "SearXNG returned no results array.");
        var hits = new List<ResearchHit>();
        foreach (var item in results.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) continue;
            var url = Field(item, "url", 600);
            if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || uri.Scheme is not ("http" or "https") || !string.IsNullOrEmpty(uri.UserInfo)) continue;
            var title = Field(item, "title", 140);
            var snippet = Field(item, "content", 420);
            if (title.Length == 0 || !hits.All(hit => hit.Url != uri.AbsoluteUri)) continue;
            hits.Add(new ResearchHit(title, uri.AbsoluteUri, snippet));
            if (hits.Count == 5) break;
        }
        return hits;
    }

    private static string Field(JsonElement item, string key, int limit) =>
        item.TryGetProperty(key, out var value) && value.ValueKind == JsonValueKind.String ? Clean(value.GetString() ?? "", limit) : "";

    private static string Clean(string text, int limit)
    {
        var plain = new string(text.Select(c => char.IsControl(c) ? ' ' : c).ToArray()).Trim();
        return plain.Length > limit ? plain[..limit] : plain;
    }

    private static async Task<List<ResearchHit>> SearchRules(string query, CancellationToken token)
    {
        var folder = RuleFolder;
        var indexed = await RuleCorpus.Search(folder, query, token);
        if (indexed is not null) return indexed.Select(hit => new ResearchHit(hit.Title, null, hit.Text)).ToList();
        var terms = Regex.Matches(query.ToLowerInvariant(), @"[\p{L}\d]{3,30}").Select(m => m.Value).Distinct().Take(8).ToArray();
        if (terms.Length == 0 || !Directory.Exists(folder)) return [];
        if (File.GetAttributes(folder).HasFlag(FileAttributes.ReparsePoint)) return [];
        var candidates = new List<(int Rank, ResearchHit Hit)>();
        foreach (var path in Directory.EnumerateFiles(folder, "*.txt", SearchOption.TopDirectoryOnly).Take(24))
        {
            token.ThrowIfCancellationRequested();
            var info = new FileInfo(path);
            if (info.Attributes.HasFlag(FileAttributes.ReparsePoint) || info.Length is 0 or > 3_000_000) continue;
            var pages = (await File.ReadAllTextAsync(path, token)).Split('\f');
            for (int p = 0; p < pages.Length; p++)
            {
                var page = pages[p];
                for (int index = 0; index < page.Length; index += 640)
                {
                    var pass = page.Substring(index, Math.Min(820, page.Length - index));
                    var score = terms.Count(t => pass.Contains(t, StringComparison.OrdinalIgnoreCase));
                    if (score == 0) continue;
                    if (candidates.Count == 60)
                    {
                        int weakest = candidates.IndexOf(candidates.MinBy(x => x.Rank));
                        if (candidates[weakest].Rank >= score) continue;
                        candidates.RemoveAt(weakest);
                    }
                    candidates.Add((score, new ResearchHit(info.Name + (pages.Length > 1 ? $", PDF page {p + 1}" : "") + $", passage {index / 640 + 1}", null, Clean(pass, 820))));
                }
            }
        }
        return candidates.OrderByDescending(c => c.Rank).Take(5).Select(c => c.Hit).ToList();
    }
}
