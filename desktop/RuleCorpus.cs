using System.Globalization;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;

internal static class RuleCorpus
{
    internal const string FileName = "VTM20_LLM.chunks.jsonl";
    internal const int MaxBytes = 4_000_000;
    internal record Passage(string Title, string Text, double Score, string Document, int Page, int Position);
    private record Chunk(string Id, string Topic, string Document, int Page, string Text);
    private const int SnippetLimit = 820;
    private static readonly HashSet<string> Stop = new(("v20 what how does do when can should is are the for and this that from with about into please " +
        "look search rule rules vampire masquerade mein meine mir kann muss wie was wann welche welcher welchen der die das den dem und oder aus bei im mit von zum zur auf ein eine").Split(' '));
    private static readonly (string From, string To)[] Aliases = [
        ("gedachtnis verandern", "forgetful mind"), ("vergesslicher geist", "forgetful mind"), ("vergessen machen", "forgetful mind"),
        ("beherrschung", "dominate"), ("verdunkelung", "obfuscate"), ("unsichtbare prasenz", "unseen presence"),
        ("auspex", "auspex"), ("seelenstarke", "fortitude"), ("geschwindigkeit", "celerity"), ("starke", "potence"),
        ("prasenz", "presence"), ("ehrfurcht", "awe"), ("patzer", "botch"), ("wundabzuge", "wound penalties"),
        ("willenskraft", "willpower"), ("blutpunkte", "blood points"), ("blutvorrat", "blood pool"),
        ("blutsband", "blood bond"), ("raserei", "frenzy"), ("mut", "courage"), ("selbstbeherrschung", "self control"),
        ("menschlichkeit", "humanity"), ("gewissen", "conscience"), ("charaktererschaffung", "character creation"),
        ("spezialisierung", "specialties"), ("mehrfachaktionen", "multiple actions"),
        ("ungeubt", "untrained"), ("heilen", "healing"), ("schlagschaden", "bashing"),
        ("todlicher schaden", "lethal damage"), ("schwerer schaden", "aggravated damage"),
        ("achte generation", "8th generation"), ("pro runde", "per turn"), ("rotschreck", "rotschreck red fear")
    ];
    private static readonly Regex Breaks = new(@"<!--\s*Seite\s+(-?\d+)\s*\(PDF\s+\d+\)\s*-->\s*|\[S\.\s*(-?\d+)\]", RegexOptions.CultureInvariant);
    private static readonly Regex GenerationTable = new(@"Blood Points/Turn[\s\S]{0,800}?Eighth\s+5\s+15\s+3",RegexOptions.CultureInvariant | RegexOptions.IgnoreCase);
    private static readonly Regex RankHint = new(@"\b(?:difficulty|successes|dice pool|blood points|health levels)\b",RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    private static readonly Regex Terms = new(@"[\p{L}\d]{2,30}", RegexOptions.CultureInvariant);

    internal static async Task<IReadOnlyList<Passage>?> Search(string folder, string query, CancellationToken token)
    {
        if (!Directory.Exists(folder) || File.GetAttributes(folder).HasFlag(FileAttributes.ReparsePoint)) return null;
        var source = new FileInfo(Path.Combine(folder, FileName));
        if (!source.Exists) return null;
        if (source.Length is 0 or > MaxBytes || source.Attributes.HasFlag(FileAttributes.ReparsePoint))
            throw new IOException("Invalid structured rule corpus.");
        var chunks = new List<Chunk>();
        using (var file = new StreamReader(source.FullName, new UTF8Encoding(false, true)))
        {
            while (await file.ReadLineAsync(token) is {} line)
            {
                if (line.Length == 0) continue;
                if (line.Length > 90_000 || chunks.Count >= 1500) throw new IOException("Invalid rule entry size.");
                using var json = JsonDocument.Parse(line, new JsonDocumentOptions { MaxDepth = 5 });
                var x = json.RootElement;
                if (!TryString(x,"id",100,out var id) || !TryString(x,"abschnitt",360,out var topic) ||
                    !TryString(x,"datei",300,out var path) || !path.StartsWith("kapitel/", StringComparison.Ordinal) ||
                    !x.TryGetProperty("seite_buch",out var number) || !number.TryGetInt32(out int page) || page is < -7 or > 520 ||
                    !TryString(x,"text",70000,out var text)) throw new IOException("Malformed structured rule entry.");
                chunks.Add(new Chunk(id,topic.Replace('\a','•'),Path.GetFileNameWithoutExtension(path),page,text));
            }
        }
        if (chunks.Count == 0) throw new IOException("Structured rule corpus is empty.");
        return Rank(chunks,query,token);
    }

    private static bool TryString(JsonElement item,string key,int max,out string value)
    {
        value = "";
        if (item.ValueKind != JsonValueKind.Object || !item.TryGetProperty(key,out var prop) || prop.ValueKind != JsonValueKind.String ||
            prop.GetString() is not { Length: > 0 } text || text.Length > max) return false;
        value=text; return true;
    }

    private static string Normalize(string s) => string.Join(' ', Terms.Matches(string.Concat(s.ToLowerInvariant().Normalize(NormalizationForm.FormD)
        .Where(c=>CharUnicodeInfo.GetUnicodeCategory(c)!=UnicodeCategory.NonSpacingMark))).Select(m=>m.Value));
    private static string Stem(string word) => word.Length > 5 && word.EndsWith("ies") ? word[..^3] + "y" :
        word.Length > 5 && (word.EndsWith("ches") || word.EndsWith("shes") || word.EndsWith("sses") || word.EndsWith("xes") || word.EndsWith("zes")) ? word[..^2] :
        word.Length > 4 && word.EndsWith('s') && !word.EndsWith("ss") ? word[..^1] : word;
    private static int Chapter(string document) => document.Length > 3 && int.TryParse(document[..3], out var n) ? n : -1;
    // Traits (039–049), Rules and Systems (068–086) and Morality (087–090) hold the general mechanics.
    private static bool CoreRules(string document) => Chapter(document) is (>= 39 and <= 49) or (>= 68 and <= 90);
    // Clan Disciplines (050–067) and the bloodline Disciplines at the end of the book.
    private static bool PowerChapter(string document) => Chapter(document) is (>= 50 and <= 67) or (>= 150 and <= 160);
    private static HashSet<string> Words(string text) => Normalize(text).Split(' ',StringSplitOptions.RemoveEmptyEntries).Select(Stem).ToHashSet();
    private static bool ContainsPhrase(string text, string phrase) => (" " + text + " ").Contains(" " + phrase + " ", StringComparison.Ordinal);
    private static IReadOnlyList<Passage> Rank(List<Chunk> chunks, string query, CancellationToken token)
    {
        var normalized = Normalize(query);
        foreach (var (from,to) in Aliases)
            normalized = (" " + normalized + " ").Replace(" " + from + " "," " + to + " ",StringComparison.Ordinal).Trim();
        var queryWords = normalized.Split(' ',StringSplitOptions.RemoveEmptyEntries).Where(word=>!Stop.Contains(word)).Select(Stem).Distinct().Take(14).ToArray();
        if (queryWords.Length == 0) return [];
        var wanted = queryWords.ToHashSet();
        var staged = new List<(Chunk Chunk, string Heading, HashSet<string> Scope, HashSet<string> Body, Dictionary<string,int> Counts)>();
        foreach (var chunk in chunks)
        {
            token.ThrowIfCancellationRequested();
            var heading = Normalize(chunk.Topic);
            var scope = Words(chunk.Topic + " " + chunk.Document);
            var counts = new Dictionary<string,int>();
            foreach (var word in Normalize(chunk.Text).Split(' ',StringSplitOptions.RemoveEmptyEntries).Select(Stem))
                if (wanted.Contains(word)) counts[word] = counts.GetValueOrDefault(word) + 1;
            var body = Words(chunk.Text);
            staged.Add((chunk,heading,scope,body,counts));
        }
        // A query that names a Discipline or one of its powers keeps the power chapters; otherwise prefer the core rules,
        // so "frenzy" or "botch" finds the rule rather than a power that mentions it.
        bool powerQuery = staged.Any(x => PowerChapter(x.Chunk.Document) &&
            (wanted.Contains(Stem(Normalize(x.Chunk.Document.Length > 4 ? x.Chunk.Document[4..] : "").Replace(' ','-'))) ||
             Words(x.Chunk.Topic).Where(w => w.Length >= 4 && !Stop.Contains(w)).ToArray() is { Length: > 0 } named && named.All(wanted.Contains)));
        var weights = queryWords.ToDictionary(w=>w,w=>1.0+Math.Log(1.0+chunks.Count/(1.0+staged.Count(x=>x.Scope.Contains(w)||x.Body.Contains(w)))));
        bool generationQuery = queryWords.Contains("generation") &&
            (queryWords.Contains("blood") || queryWords.Contains("trait") || queryWords.Any(w=>w is "eighth" or "8th"));
        bool bloodBondQuery = ContainsPhrase(normalized,"blood bond");
        bool basePotence = queryWords.Contains("potence") && !queryWords.Any(w=>w is "earthshock" or "imprint" or "6" or "7");
        var chunkRanks = staged.Select(x=>{
            var head = queryWords.Where(x.Scope.Contains).Sum(w=>weights[w]);
            var body = queryWords.Where(x.Body.Contains).Sum(w=>weights[w]);
            var phrase = ContainsPhrase(x.Heading,normalized) ? 18 : 0;
            double focus=0;
            if (generationQuery && x.Chunk.Document.StartsWith("081_Using-Blood-Pool",StringComparison.Ordinal) && GenerationTable.IsMatch(x.Chunk.Text)) focus+=55;
            if (bloodBondQuery && x.Chunk.Document.StartsWith("085_States-of-Being",StringComparison.Ordinal)) focus+=15;
            if (basePotence && x.Heading=="potence") focus+=17;
            if (!powerQuery && CoreRules(x.Chunk.Document) && head+body > 0) focus+=14;
            var density = queryWords.Sum(w => weights[w] * 1.5 * Math.Log(1 + x.Counts.GetValueOrDefault(w)));
            return (Entry:x.Chunk, Rank:5*head+1.3*body+phrase+focus+density);
        }).Where(x=>x.Rank>0).OrderByDescending(x=>x.Rank).Take(22);
        var hits = new List<Passage>();
        foreach (var (chunk,rank) in chunkRanks)
        {
            token.ThrowIfCancellationRequested();
            int page = chunk.Page, begin = 0, pos = 0;
            // The column layout in this extraction is flattened, and #324 inherits
            // an earlier page in the supplied index. Verify this exact chart before
            // labeling or reformatting it. In the V20 Core PDF it is on 278 / book 270.
            if (generationQuery && chunk.Document.StartsWith("081_Using-Blood-Pool",StringComparison.Ordinal) &&
                GenerationTable.IsMatch(chunk.Text))
            {
                var names = "Fourth Fifth Sixth Seventh Eighth Ninth Tenth Eleventh Twelfth Thirteenth".Split(' ');
                var rows = new List<string>();
                foreach (var name in names)
                {
                    var row = Regex.Match(chunk.Text,@"\b"+name+@"\s*\+?\s+(\d+)\s+(\d+)\s+(\d+)\b",RegexOptions.CultureInvariant);
                    if(row.Success) rows.Add(name+(name=="Thirteenth"?"+":"")+": "+row.Groups[1].Value+" / "+row.Groups[2].Value+" / "+row.Groups[3].Value);
                }
                if(rows.Count==names.Length)
                    hits.Add(new Passage("V20 Core · Generation table · book p. 270 (PDF page 278)",
                        "Generation: permanent trait maximum / blood pool maximum / blood points per turn. Third: 10 / unknown / unknown. "+string.Join(". ",rows)+".",rank+65,chunk.Document,270,-1));
                page=270;
            }
            foreach (Match marker in Breaks.Matches(chunk.Text))
            {
                AddPage(chunk.Text[begin..marker.Index],page);
                var digits=marker.Groups[1].Success?marker.Groups[1].Value:marker.Groups[2].Value;
                if (int.TryParse(digits,out var next) && next is >= -7 and <= 520) page=next;
                begin=marker.Index+marker.Length;
            }
            AddPage(chunk.Text[begin..],page);

            void AddPage(string slice,int printed)
            {
                var body=Regex.Replace(slice,@"\s+"," ").Trim();
                if (body.Length<25) return;
                var starts=new SortedSet<int>();
                for(int at=0;at<body.Length;at+=655) starts.Add(at);
                foreach(Match systemAt in Regex.Matches(body,@"\bSystem:\s",RegexOptions.CultureInvariant))
                    starts.Add(systemAt.Index);
                foreach(Match tableAt in Regex.Matches(body,@"\bSuccesses\s+1\s+success\b",RegexOptions.IgnoreCase))
                    starts.Add(tableAt.Index);
                var heading=Normalize(chunk.Topic);
                bool named=ContainsPhrase(heading,normalized) ||
                    (queryWords.Length>=2 && queryWords.Count(Words(chunk.Topic).Contains)>=2);
                foreach (int i in starts)
                {
                    int take=Math.Min(SnippetLimit,body.Length-i);
                    if (i+take<body.Length && body.LastIndexOf(' ', i+take-1, take) is var edge && edge > i+560) take=edge-i;
                    string passage=body.Substring(i,take).Trim();
                    var terms=Words(passage);
                    var spanScore=queryWords.Where(terms.Contains).Sum(w=>weights[w]);
                    bool rules=RankHint.IsMatch(passage);
                    bool system=passage.Contains("System:",StringComparison.Ordinal);
                    bool thresholds= Regex.IsMatch(passage,@"\b[1-5]\s+success(?:es)?\b.*\b[2-5]\s+success(?:es)?\b",RegexOptions.IgnoreCase);
                    // Power write-ups all carry "System:" and success tables; that only signals relevance when a power was asked for.
                    double score=rank+spanScore*3+(rules?4:0)+(system?(named?48:powerQuery?18:4):0)+(thresholds?(named?54:powerQuery?15:4):0)+
                        (!powerQuery && CoreRules(chunk.Document)?16:0)+
                        (ContainsPhrase(Normalize(passage),normalized)?6:0)-pos*0.06;
                    if (spanScore>0 || rules || pos==0)
                    {
                        var section=Regex.Replace(chunk.Topic,@"[\u0000-\u001f•]+"," ").Trim();
                        var title="V20 Core · "+ (section.Length==0?chunk.Document:section) +
                            (printed>0?$" · book p. {printed} (PDF page {printed+8})":$" · PDF page {printed+8}");
                        hits.Add(new Passage(title,passage,score,chunk.Document,printed,pos));
                    }
                    pos++;

                }
            }
        }
        return hits.OrderByDescending(x=>x.Score).DistinctBy(x=>x.Text)
            .GroupBy(x=>(x.Document,x.Page)).SelectMany(g=>g.Take(2))
            .OrderByDescending(x=>x.Score).Take(5).ToArray();
    }
}
