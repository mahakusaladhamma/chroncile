using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

internal interface IProviderCredentials
{
    string? Get(string provider);
    bool Has(string provider) => Get(provider) is not null;
}

internal sealed class ProviderCredentials : IProviderCredentials
{
    private const uint Generic = 1, LocalMachine = 2;
    private const int NotFound = 1168;

    private static string Target(string provider) => provider switch
    {
        "openai" => "ChronicleDesk/Storyteller/OpenAI",
        "anthropic" => "ChronicleDesk/Storyteller/Anthropic",
        _ => throw new ArgumentOutOfRangeException(nameof(provider))
    };

    internal static bool IsValidKey(string key) =>
        key.Length is >= 12 and <= 1024 &&
        key.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_' or '.');

    public bool Has(string provider)
    {
        if (!CredRead(Target(provider), Generic, 0, out var pointer))
        {
            int code = Marshal.GetLastWin32Error();
            if (code == NotFound) return false;
            throw new Win32Exception(code);
        }
        try
        {
            var credential = Marshal.PtrToStructure<Credential>(pointer);
            return credential.CredentialBlobSize is >= 24 and <= 2048 &&
                credential.CredentialBlobSize % 2 == 0 && credential.CredentialBlob != IntPtr.Zero;
        }
        finally { CredFree(pointer); }
    }

    public string? Get(string provider)
    {
        if (!CredRead(Target(provider), Generic, 0, out var pointer))
        {
            int code = Marshal.GetLastWin32Error();
            if (code == NotFound) return null;
            throw new Win32Exception(code);
        }
        try
        {
            var credential = Marshal.PtrToStructure<Credential>(pointer);
            if (credential.CredentialBlobSize is 0 or > 2048 || credential.CredentialBlobSize % 2 != 0 ||
                credential.CredentialBlob == IntPtr.Zero) return null;
            var key = Marshal.PtrToStringUni(credential.CredentialBlob, (int)credential.CredentialBlobSize / 2);
            return key is not null && IsValidKey(key) ? key : null;
        }
        finally { CredFree(pointer); }
    }

    internal void Set(string provider, string key)
    {
        if (!IsValidKey(key)) throw new ArgumentException("Enter a valid API key.");
        var pointer = Marshal.StringToCoTaskMemUni(key);
        try
        {
            var credential = new Credential
            {
                Type = Generic, TargetName = Target(provider), CredentialBlobSize = (uint)Encoding.Unicode.GetByteCount(key),
                CredentialBlob = pointer, Persist = LocalMachine, UserName = "ChronicleDesk"
            };
            if (!CredWrite(ref credential, 0)) throw new Win32Exception(Marshal.GetLastWin32Error());
        }
        finally { Marshal.ZeroFreeCoTaskMemUnicode(pointer); }
    }

    internal void Remove(string provider)
    {
        if (CredDelete(Target(provider), Generic, 0)) return;
        int code = Marshal.GetLastWin32Error();
        if (code != NotFound) throw new Win32Exception(code);
    }

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct Credential
    {
        public uint Flags, Type;
        public string TargetName;
        public IntPtr Comment;
        public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
        public uint CredentialBlobSize;
        public IntPtr CredentialBlob;
        public uint Persist, AttributeCount;
        public IntPtr Attributes, TargetAlias;
        public string UserName;
    }

    [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CredRead(string target, uint type, uint flags, out IntPtr credential);

    [DllImport("advapi32.dll", EntryPoint = "CredWriteW", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CredWrite(ref Credential credential, uint flags);

    [DllImport("advapi32.dll", EntryPoint = "CredDeleteW", CharSet = CharSet.Unicode, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CredDelete(string target, uint type, uint flags);

    [DllImport("advapi32.dll")]
    private static extern void CredFree(IntPtr buffer);
}
