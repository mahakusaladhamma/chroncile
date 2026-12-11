using System.Text.Json;

// API keys for macOS and Linux: a JSON file in the user's config folder that only the owner can read
// (~/.config/ChronicleDesk on Linux, ~/Library/Application Support/ChronicleDesk on macOS).
// OPENAI_API_KEY and ANTHROPIC_API_KEY are a fallback when no key is stored.
internal sealed class FileProviderCredentials : IProviderCredentials
{
    private static readonly object Gate = new();
    private const UnixFileMode OwnerOnlyFile = UnixFileMode.UserRead | UnixFileMode.UserWrite;
    private const UnixFileMode OwnerOnlyFolder = UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute;

    internal static string Folder => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData, Environment.SpecialFolderOption.Create), "ChronicleDesk");
    internal static string FilePath => Path.Combine(Folder, "provider-keys.json");

    internal static bool IsProvider(string provider) => provider is "openai" or "anthropic";

    internal static bool IsValidKey(string key) =>
        key.Length is >= 12 and <= 1024 &&
        key.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_' or '.');

    public string? Get(string provider)
    {
        if (!IsProvider(provider)) throw new ArgumentOutOfRangeException(nameof(provider));
        string? key;
        lock (Gate) key = Load().GetValueOrDefault(provider);
        key ??= Environment.GetEnvironmentVariable(provider == "openai" ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY")?.Trim();
        return key is not null && IsValidKey(key) ? key : null;
    }

    public bool Has(string provider) => Get(provider) is not null;

    internal void Set(string provider, string key)
    {
        if (!IsProvider(provider)) throw new ArgumentOutOfRangeException(nameof(provider));
        if (!IsValidKey(key)) throw new ArgumentException("Enter a valid API key.");
        lock (Gate)
        {
            var keys = Load();
            keys[provider] = key;
            Save(keys);
        }
    }

    internal void Remove(string provider)
    {
        if (!IsProvider(provider)) throw new ArgumentOutOfRangeException(nameof(provider));
        lock (Gate)
        {
            var keys = Load();
            if (keys.Remove(provider)) Save(keys);
        }
    }

    private static Dictionary<string, string> Load()
    {
        try
        {
            var info = new FileInfo(FilePath);
            if (!info.Exists || info.Length > 16 * 1024) return new(StringComparer.Ordinal);
            var parsed = JsonSerializer.Deserialize<Dictionary<string, string>>(File.ReadAllText(FilePath));
            return parsed is null ? new(StringComparer.Ordinal) : new(parsed.Where(pair => IsProvider(pair.Key)), StringComparer.Ordinal);
        }
        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException) { return new(StringComparer.Ordinal); }
    }

    private static void Save(Dictionary<string, string> keys)
    {
        Directory.CreateDirectory(Folder, OwnerOnlyFolder);
        var temp = FilePath + ".tmp";
        File.Delete(temp);
        using (var stream = new FileStream(temp, new FileStreamOptions
               { Mode = FileMode.CreateNew, Access = FileAccess.Write, UnixCreateMode = OwnerOnlyFile }))
            JsonSerializer.Serialize(stream, keys);
        File.Move(temp, FilePath, overwrite: true);
    }
}
